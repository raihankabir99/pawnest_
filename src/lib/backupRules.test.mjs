import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BACKUP_KIND,
  BACKUP_VERSION,
  buildBackup,
  customersFromOrders,
  inventoryFromProducts,
  mergeRestore,
  previewRestore,
  recordKey,
  validateBackup,
} from './backupRules.mjs';

const order = {
  reference: 'PN-26-0001',
  createdAt: '2026-12-10T10:00:00.000Z',
  customer: { fullName: 'Sara', phone: '0551234567', city: 'Al Hofuf' },
};
const product = { id: 'p1', sku: 'SKU-1', name: { en: 'Cage' }, stock: 3 };

test('a built backup is valid and carries every collection', () => {
  const backup = buildBackup({ orders: [order], products: [product] }, new Date('2026-12-12T00:00:00.000Z'));
  assert.equal(backup.kind, BACKUP_KIND);
  assert.equal(backup.version, BACKUP_VERSION);
  assert.equal(backup.createdAt, '2026-12-12T00:00:00.000Z');
  const result = validateBackup(backup);
  assert.equal(result.ok, true);
  assert.equal(result.counts.orders, 1);
  assert.equal(result.counts.products, 1);
  assert.equal(result.counts.inquiries, 0);
});

test('validation rejects foreign files, bad versions and broken collections', () => {
  assert.equal(validateBackup(null).ok, false);
  assert.equal(validateBackup({ kind: 'other', version: 1, collections: {} }).ok, false);
  assert.equal(validateBackup({ kind: BACKUP_KIND, version: 99, collections: {} }).ok, false);
  const broken = validateBackup({ kind: BACKUP_KIND, version: 1, collections: { orders: 'no' } });
  assert.equal(broken.ok, false);
  assert.ok(broken.errors.some((error) => error.includes('orders')));

  const empty = validateBackup({ kind: BACKUP_KIND, version: 1, collections: {} });
  assert.equal(empty.ok, true);
  assert.ok(empty.warnings.length > 0);
});

test('identity per collection is stable and never empty for a blank row', () => {
  assert.equal(recordKey('orders', order), 'PN-26-0001');
  assert.equal(recordKey('customers', { phone: '055' }), '055');
  assert.equal(recordKey('inventory', { productId: 'p1' }), 'p1');
  assert.equal(recordKey('articles', { slug: 's' }), 's');
  assert.equal(recordKey('faqs', {}), '');
});

test('preview counts adds, duplicates and conflicts without changing data', () => {
  const backup = buildBackup({ orders: [order, { ...order, reference: 'PN-26-0002' }] });
  const current = { orders: [order] };
  const preview = previewRestore(backup, current);
  assert.equal(preview.adds, 1);
  assert.equal(preview.duplicates, 1);
  assert.equal(preview.conflicts, 0);

  const changed = previewRestore(backup, { orders: [{ ...order, status: 'delivered' }] });
  assert.equal(changed.conflicts, 1);
  assert.deepEqual(changed.collections.orders.conflictKeys, ['PN-26-0001']);
  assert.equal(current.orders.length, 1);
  assert.equal(current.orders[0].status, undefined);
});

test('default restore is additive and never deletes local rows', () => {
  const localOnly = { reference: 'PN-26-0009', createdAt: '2026-12-11T00:00:00.000Z' };
  const backup = buildBackup({ orders: [order, { ...order, reference: 'PN-26-0002' }] });
  const merged = mergeRestore(backup, { orders: [order, localOnly] });
  assert.equal(merged.orders.length, 3);
  assert.ok(merged.orders.some((row) => row.reference === 'PN-26-0009'));
  assert.ok(merged.orders.some((row) => row.reference === 'PN-26-0002'));
  assert.equal(merged.orders.filter((row) => row.reference === 'PN-26-0001').length, 1);
});

test('prefer-backup keeps the local record and fills its missing fields', () => {
  const backup = buildBackup({ orders: [{ ...order, status: 'delivered' }] });
  const merged = mergeRestore(backup, { orders: [{ ...order, staffNote: 'local note' }] }, 'prefer-backup');
  assert.equal(merged.orders.length, 1);
  assert.equal(merged.orders[0].status, 'delivered');
  assert.equal(merged.orders[0].staffNote, 'local note');
});

test('customers and inventory are derived, not invented', () => {
  const customers = customersFromOrders([
    order,
    { ...order, reference: 'PN-26-0002', customer: { ...order.customer, fullName: 'Sara A' } },
    { reference: 'PN-26-0003', customer: { phone: '' } },
  ]);
  assert.equal(customers.length, 1);
  assert.equal(customers[0].orders, 2);
  assert.equal(customers[0].name, 'Sara A');

  const inventory = inventoryFromProducts([product]);
  assert.deepEqual(inventory[0], {
    id: 'stock-p1',
    productId: 'p1',
    sku: 'SKU-1',
    name: { en: 'Cage' },
    stock: 3,
    updatedAt: inventory[0].updatedAt,
  });
});
