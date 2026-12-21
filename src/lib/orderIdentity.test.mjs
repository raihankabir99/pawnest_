import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ensureDatabaseId,
  findMatchingFollowUp,
  followUpIdentityKey,
  isUuid,
  recordDatabaseId,
} from './orderIdentity.mjs';
import { mergeOrderRecords, orderRecordFromRow } from './orderReadback.mjs';
import { buildOrderMessage } from './orderWorkflow.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

const legacyOrder = {
  id: 'order-1799999999999',
  reference: 'PN-26-0042',
  lines: [{ productId: 'food-1', quantity: 2 }],
  customer: { fullName: 'Noura', phone: '0551234567', city: 'Al Hofuf' },
  subtotal: 100,
  deliveryFee: 25,
  total: 125,
  zoneId: 'al-ahsa',
  zoneName: { en: 'Al Ahsa', ar: 'الأحساء' },
  status: 'sent_whatsapp',
};

test('UUID check accepts PostgreSQL UUIDs and rejects legacy/local ids and malformed values', () => {
  assert.equal(isUuid(UUID_A), true);
  assert.equal(isUuid(UUID_A.toUpperCase()), true);
  assert.equal(isUuid('order-1799999999999'), false);
  assert.equal(isUuid('follow-1799999999999'), false);
  assert.equal(isUuid('11111111-1111-4111-8111-11111111111'), false);
  assert.equal(isUuid('11111111-1111-4111-8111-11111111111z'), false);
  assert.equal(isUuid(''), false);
  assert.equal(isUuid(null), false);
  assert.equal(isUuid(42), false);
});

test('recordDatabaseId prefers databaseId, then remoteId, then a UUID id', () => {
  assert.equal(recordDatabaseId({ id: 'order-1', databaseId: UUID_A }), UUID_A);
  assert.equal(recordDatabaseId({ id: 'order-1', databaseId: 'bad', remoteId: UUID_B }), UUID_B);
  assert.equal(recordDatabaseId({ id: UUID_A }), UUID_A);
  assert.equal(recordDatabaseId({ id: 'order-1' }), null);
  assert.equal(recordDatabaseId(null), null);
});

test('a legacy local order gets one UUID, keeps its local id, reference, lines and customer', () => {
  let generated = 0;
  const makeId = () => {
    generated += 1;
    return UUID_A;
  };

  const first = ensureDatabaseId(legacyOrder, makeId);
  assert.equal(first.created, true);
  assert.equal(first.id, UUID_A);
  assert.equal(generated, 1);
  assert.equal(first.record.databaseId, UUID_A);
  assert.equal(first.record.id, legacyOrder.id);
  assert.equal(first.record.reference, legacyOrder.reference);
  assert.deepEqual(first.record.lines, legacyOrder.lines);
  assert.deepEqual(first.record.customer, legacyOrder.customer);

  const retry = ensureDatabaseId(first.record, makeId);
  assert.equal(retry.created, false);
  assert.equal(retry.id, UUID_A);
  assert.equal(generated, 1, 'retry must not generate a new database identity');
  assert.equal(retry.record, first.record);
});

test('ensureDatabaseId normalises a remote-row id into databaseId without generating again', () => {
  const remote = { ...legacyOrder, id: UUID_B, remoteId: UUID_B };
  const result = ensureDatabaseId(remote, () => {
    throw new Error('must not generate');
  });
  assert.equal(result.id, UUID_B);
  assert.equal(result.created, false);
  assert.equal(result.record.databaseId, UUID_B);
});

test('negative: a generator that does not return a valid UUID is refused', () => {
  assert.throws(() => ensureDatabaseId(legacyOrder, () => 'order-123'), /valid UUID/);
  assert.throws(() => ensureDatabaseId(legacyOrder, () => ''), /valid UUID/);
  assert.throws(() => ensureDatabaseId(null, () => UUID_A), /object/);
});

test('reference stays separate from database identity for WhatsApp, invoice and legacy BL lookup', () => {
  const { record } = ensureDatabaseId(legacyOrder, () => UUID_A);
  assert.equal(record.reference, 'PN-26-0042');
  assert.notEqual(record.reference, record.databaseId);

  const message = buildOrderMessage(
    {
      reference: record.reference,
      customer: { name: record.customer.fullName, phone: record.customer.phone },
      fulfilment: 'delivery',
      delivery: { city: 'Al Hofuf', area: 'Al Mazrouyah', address: 'Synthetic address' },
      lines: [{ name: 'Food', quantity: 2, unitPrice: 50 }],
      subtotal: 100,
      deliveryFee: 25,
      total: 125,
    },
    'en',
    (value) => `${value} SAR`,
  );
  assert.match(message, /PN-26-0042/);
  assert.doesNotMatch(message, new RegExp(UUID_A));

  const legacyBl = { ...legacyOrder, id: 'order-legacy', reference: 'BL-26-0007' };
  const adapted = ensureDatabaseId(legacyBl, () => UUID_A).record;
  assert.equal(adapted.reference, 'BL-26-0007');
  assert.equal(adapted.databaseId, UUID_A);
});

test('desk readback and merge keep a legacy local order readable and adopt remote UUID by reference', () => {
  const remote = orderRecordFromRow({
    id: UUID_B,
    reference_code: 'PN-26-0042',
    customer_name: 'Noura',
    customer_phone: '+966551234567',
    delivery_zone: 'Al Ahsa',
    items_json: { lines: [{ product_id: 'food-1', quantity: 2, options: {} }] },
    subtotal: 100,
    delivery_fee: 25,
    total: 125,
    status: 'confirmed',
    payment_status: 'unpaid',
    fulfilment_method: 'delivery',
    created_at: '2026-12-16T08:00:00.000Z',
  });
  assert.equal(remote.id, UUID_B);
  assert.equal(remote.remoteId, UUID_B);
  assert.equal(remote.databaseId, UUID_B);

  const merged = mergeOrderRecords(
    [{ ...legacyOrder, databaseId: UUID_A, lines: [{ productId: 'food-1', quantity: 2, key: 'food-1' }] }],
    [remote],
  );
  assert.equal(merged.length, 1, 'the remote row must not duplicate the local draft');
  assert.equal(merged[0].reference, 'PN-26-0042');
  assert.equal(merged[0].remoteId, UUID_B);
  assert.equal(merged[0].databaseId, UUID_B);
  assert.equal(merged[0].status, 'confirmed');
});

test('follow-up identity dedupes repeated requests by reference and phone', () => {
  const first = { id: 'follow-1', phone: '0551234567', reference: 'PN-26-0042' };
  const same = { id: 'follow-2', phone: '+966 55 123 4567', reference: 'pn-26-0042' };
  const other = { id: 'follow-3', phone: '0551234568', reference: 'PN-26-0042' };
  assert.equal(followUpIdentityKey(first), followUpIdentityKey(same));
  assert.equal(followUpIdentityKey(first) === followUpIdentityKey(other), false);
  assert.equal(followUpIdentityKey({ phone: '0551234567' }), '');
  assert.equal(findMatchingFollowUp([first], same), first);
  assert.equal(findMatchingFollowUp([first], other), null);
  assert.equal(findMatchingFollowUp([first], { ...same, reference: '' }), null);
});

test('guest order and follow-up source use stable UUID database ids and no stock sync hook', () => {
  const orders = read('src/lib/orders.ts');
  const submissions = read('src/lib/submissions.ts');
  const commerce = read('src/lib/commerce.ts');
  const cloud = read('src/lib/cloud.ts');

  assert.match(orders, /databaseId:\s*uuid\(\)/);
  assert.match(orders, /ensureDatabaseId\(order,\s*uuid\)/);
  assert.match(orders, /updateOrder\(order\.id,\s*\{\s*databaseId:\s*ensured\.id\s*\}\)/);
  assert.doesNotMatch(orders, /requestStockSync/);
  assert.match(orders, /confirmOrder[\s\S]*?track\('order_confirmed'[\s\S]*?return order;/);

  assert.match(submissions, /id:\s*recordDatabaseId\(order\)/);
  assert.match(submissions, /id:\s*recordDatabaseId\(followUp\)/);
  assert.doesNotMatch(submissions, /order\.id \?\? uuid\(\)/);
  assert.doesNotMatch(submissions, /followUp\.id \?\? uuid\(\)/);
  assert.doesNotMatch(submissions, /submitStockSync|stock_sync|paw-nest-intake|SUPABASE_URL/);
  assert.match(submissions, /Order databaseId must be a valid UUID/);
  assert.match(submissions, /Follow-up databaseId must be a valid UUID/);

  assert.match(commerce, /databaseId:\s*uuid\(\)/);
  assert.match(commerce, /ensureDatabaseId\(followUp,\s*uuid\)/);
  assert.match(commerce, /findMatchingFollowUp\(readFollowUps\(\),\s*input\)/);
  assert.doesNotMatch(commerce, /requestStockSync|submitStockSync|submitStockSync|StoredOrder/);

  assert.match(cloud, /ensureDatabaseId\(order,\s*uuid\)/);
  assert.match(cloud, /insert\(\{\s*id:\s*remoteId,/);
});

test('invoice, CSV export, legacy lookup and desk keys keep local id/reference compatibility', () => {
  const invoice = read('src/components/admin/InvoiceDialog.tsx');
  assert.match(invoice, /order\.reference/);
  const admin = read('src/pages/Admin.tsx');
  const exportStart = admin.indexOf('const exportOrders');
  const exportEnd = admin.indexOf('return (', exportStart);
  const exportBlock = admin.slice(exportStart, exportEnd);
  assert.match(exportBlock, /reference:\s*order\.reference/);
  assert.match(admin, /key=\{order\.id\}/);
  const orders = read('src/lib/orders.ts');
  assert.match(orders, /driver\.read<StoredOrder\[\]>\(STORAGE_KEYS\.orders, \[\]\)/);
  assert.match(orders, /findOrderByReference[\s\S]*?order\.reference\.toUpperCase\(\)/);
  assert.doesNotMatch(orders, /filter\([^)]*\^order-/);
});

test('existing stock architecture still lets the database trigger own deduction', () => {
  const migration2 = read('supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql');
  assert.match(migration2, /create trigger order_drafts_stock_lifecycle[\s\S]*?after insert or update of status on public\.order_drafts/);
  assert.match(migration2, /if exists \(select 1 from public\.order_stock_allocations where order_id = p_order_id\) then\s+return;/);
  assert.match(migration2, /allocation_state = 'deducted'/);
  const admin = read('src/pages/Admin.tsx');
  assert.match(
    admin,
    /const confirmDraft = async \(order: StoredOrder\): Promise<StaffOrderResult> => \{[\s\S]*?previewConfirmOrder\(order, actor\)[\s\S]*?sync: \(candidate: StoredOrder\) => syncOrderRecord\(candidate\)[\s\S]*?apply: \(\) => confirmOrder\(order\.id, actor\)/,
  );
  assert.doesNotMatch(admin, /void syncOrderRecord/);
  assert.doesNotMatch(admin, /requestStockSync|stock_sync/);
});
