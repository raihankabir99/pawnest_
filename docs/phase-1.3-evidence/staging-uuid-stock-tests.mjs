// Phase 1.3 database integration evidence runner.
// Runs against disposable PostgreSQL 17.12 + Supabase-compatible stub, NOT the
// full Supabase stack (no Docker/Podman/PostgREST/Auth/Storage API/Edge Runtime).
// Uses the real Phase 1.3 pure identity adapter and the real migration SQL.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const ROOT = process.cwd();
const EVIDENCE = path.join(ROOT, 'docs/phase-1.3-evidence');
const PRIOR = path.join(ROOT, 'docs/phase-1.2-evidence');
fs.mkdirSync(EVIDENCE, { recursive: true });

const { ensureDatabaseId, recordDatabaseId, isUuid } = await import(
  pathToFileURL(path.join(ROOT, 'src/lib/orderIdentity.mjs')).href
);

const MIGRATIONS = fs
  .readdirSync(path.join(ROOT, 'supabase/migrations'))
  .filter((name) => name.endsWith('.sql'))
  .sort();

const STAFF_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLAIMS = {
  anon: JSON.stringify({ role: 'anon' }),
  staff: JSON.stringify({
    role: 'authenticated',
    sub: STAFF_ID,
    email: 'staff@pawnest.test',
    app_metadata: { role: 'staff' },
  }),
};

const lines = [
  '# Phase 1.3 database integration tests — disposable PostgreSQL 17.12 + Supabase-compatible stub',
  '# NOT the full Supabase stack (Docker/Podman absent; Auth/PostgREST/Storage API/Edge Runtime not running).',
  '# Integration tests cover real migration SQL, RLS roles/JWT claims, UUID columns and stock triggers.',
];
let failures = 0;

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  lines.push(line);
  console.log(line);
}

function check(label, condition, detail = '') {
  if (!condition) {
    failures += 1;
    log(`FAIL ${label}${detail ? `: ${detail}` : ''}`);
    throw new Error(`Assertion failed: ${label}${detail ? `: ${detail}` : ''}`);
  }
  log(`PASS ${label}${detail ? `: ${detail}` : ''}`);
}

let root;
let pg;

async function scalar(sql, params = []) {
  const result = await root.query(sql, params);
  return result.rows[0] ? Object.values(result.rows[0])[0] : undefined;
}

async function row(sql, params = []) {
  const result = await root.query(sql, params);
  return result.rows[0];
}

async function act(role, claims) {
  await root.query('begin');
  await root.query(`set local role ${role}`);
  await root.query("select set_config('request.jwt.claims', $1, true)", [claims]);
}

async function commit() {
  await root.query('commit');
  await root.query('reset role');
  await root.query("select set_config('request.jwt.claims', '', true)");
}

async function rollback() {
  await root.query('rollback').catch(() => {});
  await root.query('reset role');
  await root.query("select set_config('request.jwt.claims', '', true)");
}

async function expectError(label, sql, params, pattern) {
  await root.query('begin');
  try {
    await root.query(sql, params);
    await root.query('rollback');
    check(`negative: ${label}`, false, 'query succeeded but should fail');
  } catch (error) {
    await root.query('rollback').catch(() => {});
    check(`negative: ${label}`, pattern.test(error.message), error.message);
  }
}

async function insertAsAnon(table, payload) {
  const cols = Object.keys(payload);
  const params = [];
  const placeholders = cols.map((col, index) => {
    let value = payload[col];
    if (typeof value === 'object' && value !== null) value = JSON.stringify(value);
    params.push(value);
    let cast = '';
    if (col === 'id') cast = '::uuid';
    else if (col === 'items_json' || col === 'price_snapshot') cast = '::jsonb';
    else if (col === 'pickup_date') cast = '::date';
    return `$${index + 1}${cast}`;
  });
  const sql = `insert into public.${table} (${cols.join(', ')}) values (${placeholders.join(', ')})`;
  await act('anon', CLAIMS.anon);
  try {
    await root.query(sql, params);
    await commit();
  } catch (error) {
    await rollback();
    throw error;
  }
}

function guestOrderPayload(order) {
  const id = recordDatabaseId(order);
  return {
    id,
    reference_code: order.reference,
    customer_name: order.customer.fullName,
    customer_phone: '+966551234567',
    delivery_zone: order.zoneName.en,
    items_json: {
      lines: order.lines.map((line) => ({
        product_id: line.productId,
        key: line.productId,
        quantity: line.quantity,
        options: {},
      })),
      bundleLines: [],
      deliveryFee: order.deliveryFee,
      total: order.total,
      zoneId: order.zoneId,
      zoneName: order.zoneName,
    },
    subtotal: order.subtotal,
    notes: 'Synthetic Phase 1.3 order',
    fulfilment_method: 'delivery',
    delivery_city: 'Al Hofuf',
    delivery_area: 'Al Mazrouyah',
    delivery_address: 'Synthetic address 1',
    pickup_showroom: null,
    pickup_date: null,
    pickup_time: null,
    delivery_fee: order.deliveryFee,
    discount_amount: 0,
    promo_code: null,
    promo_percent: 0,
    eligible_subtotal: 0,
    price_snapshot: [],
    total: order.total,
    status: 'sent_whatsapp',
    payment_status: 'unpaid',
    source_page: '/cart',
  };
}

function followUpPayload(record) {
  return {
    id: recordDatabaseId(record),
    name: record.name,
    phone: record.phone,
    channel: record.channel,
    consent: record.consent,
    reference_code: record.reference ?? null,
  };
}

async function main() {
  const dataDir = path.join(ROOT, '.staging-data-1.3');
  fs.rmSync(dataDir, { recursive: true, force: true });
  pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: 55435,
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  try {
    root = pg.getPgClient();
    await root.connect();
    log(`PostgreSQL version=${await scalar('select version()')}`);

    await root.query(fs.readFileSync(path.join(PRIOR, 'bootstrap_supabase_stub.sql'), 'utf8'));
    for (const name of MIGRATIONS) {
      await root.query(fs.readFileSync(path.join(ROOT, 'supabase/migrations', name), 'utf8'));
    }
    log(`Applied ${MIGRATIONS.length} migrations on disposable PostgreSQL stub.`);
    log('NOT EXECUTED: full Supabase Auth/PostgREST/Storage API/Edge Runtime/schema cache reload.');

    await root.query(`
      insert into public.categories (id, slug, name_en, visible)
      values ('cat-1', 'cat-1', 'Category 1', true);
      insert into public.products (id, slug, sku, name_en, regular_price, status, inventory_tracking_mode)
      values ('product-a', 'product-a', 'PROD-A', 'Product A', 100, 'active', 'product');
      insert into public.product_categories (product_id, category_id, is_primary)
      values ('product-a', 'cat-1', true);
      insert into public.inventory (product_id, variant_id, quantity, low_stock_threshold)
      values ('product-a', null, 20, 2);
      insert into public.stock_movements
        (product_id, variant_id, previous_quantity, change_amount, new_quantity, reason, movement_type, actor_label)
      values ('product-a', null, 0, 20, 20, 'Synthetic opening stock', 'opening', 'seed');
      insert into public.storefront_config (id, config_json) values
        ('global', jsonb_build_object('royalBundle', jsonb_build_object(
          'id', 'royal-starter-bundle', 'enabled', true, 'price', 120,
          'title', jsonb_build_object('en', 'Royal Starter Bundle', 'ar', 'حزمة'),
          'productIds', jsonb_build_array('product-a')
        )))
      on conflict (id) do update set config_json = excluded.config_json;
    `);
    log('Seeded synthetic catalogue product, inventory and minimal storefront bundle config.');

    // ---------------- Guest order UUID ----------------
    log('--- Guest order UUID and retry ---');
    const legacyOrder = {
      id: 'order-1799999999000',
      reference: 'PN-26-7001',
      customer: { fullName: 'Synthetic Guest', phone: '0551234567', city: 'Al Hofuf' },
      lines: [{ productId: 'product-a', quantity: 2 }],
      subtotal: 200,
      deliveryFee: 25,
      total: 225,
      zoneId: 'al-ahsa',
      zoneName: { en: 'Al Ahsa' },
      status: 'sent_whatsapp',
    };
    let generatedCount = 0;
    const generator = () => {
      generatedCount += 1;
      return '90000000-0000-4000-8000-000000000001';
    };
    const adapted = ensureDatabaseId(legacyOrder, generator);
    check('legacy local order receives a valid UUID databaseId once',
      adapted.created && isUuid(adapted.id) && adapted.record.id === legacyOrder.id && generatedCount === 1,
      `databaseId=${adapted.id} localId=${adapted.record.id}`);
    check('customer reference stays separate and stable',
      adapted.record.reference === 'PN-26-7001' && adapted.record.reference !== adapted.id);
    const retried = ensureDatabaseId(adapted.record, generator);
    check('retry keeps the same database UUID and does not generate another',
      retried.id === adapted.id && !retried.created && generatedCount === 1);

    const orderPayload = guestOrderPayload(adapted.record);
    check('guest order payload uses valid UUID and reference_code', isUuid(orderPayload.id) && orderPayload.reference_code === 'PN-26-7001');
    await insertAsAnon('order_drafts', orderPayload);
    const stored = await row('select id::text, reference_code, status, subtotal, total from public.order_drafts where id=$1::uuid', [adapted.id]);
    check('anon insert stored the row under databaseId as UUID with stable reference',
      stored && stored.id === adapted.id && stored.reference_code === 'PN-26-7001' && stored.status === 'sent_whatsapp',
      JSON.stringify(stored));

    // Retry the exact same guest insert: duplicate primary key; client treats non-reference 23505 as already saved.
    let retryError;
    try {
      await insertAsAnon('order_drafts', orderPayload);
    } catch (error) {
      retryError = error;
    }
    check('retry with same UUID/reference fails as duplicate without inserting a second row',
      retryError?.code === '23505' && (await scalar("select count(*)::int from public.order_drafts where reference_code='PN-26-7001'")) === 1,
      retryError?.message);
    check('duplicate-key error is on the UUID primary key, not reference_code',
      !/reference_code/i.test(retryError?.message ?? ''), retryError?.message);

    // Negative: old local order id must still be rejected by the uuid column.
    const badOrderPayload = {
      ...guestOrderPayload(adapted.record),
      id: 'order-1799999999000',
      reference_code: 'PN-26-7099',
    };
    await expectError('anon insert with legacy order-* ID rejected by uuid column',
      `insert into public.order_drafts (id, reference_code, customer_name, customer_phone, items_json, subtotal, total, status, payment_status)
       values ($1, $2, $3, $4, $5::jsonb, 0, 0, 'sent_whatsapp', 'unpaid')`,
      [badOrderPayload.id, badOrderPayload.reference_code, 'Synthetic Guest', '+966551234567', JSON.stringify(badOrderPayload.items_json)],
      /invalid input syntax for type uuid|22P02/i);

    // Negative: different UUID with same reference still rejected on reference_code.
    const collisionPayload = { ...orderPayload, id: '90000000-0000-4000-8000-000000000099' };
    let collisionError;
    try {
      await insertAsAnon('order_drafts', collisionPayload);
    } catch (error) {
      collisionError = error;
    }
    check('different UUID with duplicate reference is refused with reference_code 23505',
      collisionError?.code === '23505' && /reference_code/i.test(collisionError?.message ?? ''),
      collisionError?.message);
    check('reference collision did not create a second row',
      (await scalar("select count(*)::int from public.order_drafts where reference_code='PN-26-7001'")) === 1);

    // Legacy BL reference remains accepted and readable by reference.
    const legacyBlOrder = {
      ...legacyOrder,
      id: 'order-legacy-bl',
      reference: 'BL-26-0007',
    };
    const adaptedBl = ensureDatabaseId(legacyBlOrder, () => '90000000-0000-4000-8000-000000000002');
    await insertAsAnon('order_drafts', guestOrderPayload(adaptedBl.record));
    const lookup = await row("select id::text, reference_code from public.order_drafts where reference_code='BL-26-0007'");
    check('legacy BL order reference is accepted and lookup returns its UUID row id',
      lookup && lookup.id === adaptedBl.id && lookup.reference_code === 'BL-26-0007');

    const staffRead = await (async () => {
      await act('authenticated', CLAIMS.staff);
      const res = await root.query('select id::text, reference_code, status from public.order_drafts where reference_code=$1', ['PN-26-7001']);
      await commit();
      return res.rows[0];
    })();
    check('Order Desk staff readback retrieves guest order by UUID/reference',
      staffRead && staffRead.id === adapted.id && staffRead.reference_code === 'PN-26-7001');

    // ---------------- Follow-up UUID ----------------
    log('--- Follow-up request UUID and retry ---');
    const legacyFollowUp = {
      id: 'follow-1799999999000',
      name: 'Synthetic Guest',
      phone: '0551234567',
      consent: true,
      channel: 'whatsapp',
      reference: 'PN-26-7001',
    };
    let followGenerated = 0;
    const followGen = () => {
      followGenerated += 1;
      return '91000000-0000-4000-8000-000000000001';
    };
    const adaptedFollow = ensureDatabaseId(legacyFollowUp, followGen);
    check('legacy follow-up receives a valid UUID databaseId once and keeps fields',
      adaptedFollow.created && isUuid(adaptedFollow.id) && adaptedFollow.record.id === legacyFollowUp.id &&
        adaptedFollow.record.name === legacyFollowUp.name && adaptedFollow.record.phone === legacyFollowUp.phone &&
        adaptedFollow.record.channel === 'whatsapp' && adaptedFollow.record.reference === 'PN-26-7001' && followGenerated === 1);
    const followRetryIdentity = ensureDatabaseId(adaptedFollow.record, followGen);
    check('follow-up retry keeps the same UUID', followRetryIdentity.id === adaptedFollow.id && !followRetryIdentity.created && followGenerated === 1);

    const followPayload = followUpPayload(adaptedFollow.record);
    await insertAsAnon('follow_up_requests', followPayload);
    const storedFollow = await row('select id::text, name, phone, channel, consent, reference_code from public.follow_up_requests where id=$1::uuid', [adaptedFollow.id]);
    check('anon follow-up insert stored all fields under valid UUID',
      storedFollow && storedFollow.id === adaptedFollow.id && storedFollow.name === 'Synthetic Guest' &&
        storedFollow.phone === '0551234567' && storedFollow.channel === 'whatsapp' && storedFollow.consent === true &&
        storedFollow.reference_code === 'PN-26-7001',
      JSON.stringify(storedFollow));

    let followRetryError;
    try {
      await insertAsAnon('follow_up_requests', followPayload);
    } catch (error) {
      followRetryError = error;
    }
    check('follow-up retry with same UUID does not create a duplicate row',
      followRetryError?.code === '23505' &&
        (await scalar("select count(*)::int from public.follow_up_requests where reference_code='PN-26-7001'")) === 1,
      followRetryError?.message);

    await expectError('anon follow-up insert with legacy follow-* ID rejected by uuid column',
      "insert into public.follow_up_requests (id, name, phone, channel, consent, reference_code) values ('follow-1799999999000', 'Synthetic Guest', '+966551234567', 'whatsapp', true, 'PN-26-7999')",
      [],
      /invalid input syntax for type uuid|22P02/i);

    // ---------------- Stock lifecycle ----------------
    log('--- Stock deduction owned by database trigger ---');
    const beforeStock = Number(await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null"));
    check('stock starts at 20 before confirmation', beforeStock === 20, `stock=${beforeStock}`);
    check('no allocation exists before confirmation',
      (await scalar('select count(*)::int from public.order_stock_allocations where order_id=$1::uuid', [adapted.id])) === 0);

    await act('authenticated', CLAIMS.staff);
    await root.query("update public.order_drafts set status='confirmed' where id=$1::uuid", [adapted.id]);
    await commit();
    const afterConfirm = Number(await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null"));
    const allocAfterConfirm = await row('select allocation_state, quantity, restocked_quantity from public.order_stock_allocations where order_id=$1::uuid', [adapted.id]);
    const moveConfirmCount = Number(await scalar("select count(*)::int from public.stock_movements where order_id=$1::uuid and movement_type='order_confirmed'", [adapted.id]));
    check('staff confirmation deducts stock once (20 -> 18)',
      afterConfirm === 18 && allocAfterConfirm?.allocation_state === 'deducted' && allocAfterConfirm.quantity === 2 && allocAfterConfirm.restocked_quantity === 0,
      `stock=${afterConfirm} allocation=${JSON.stringify(allocAfterConfirm)}`);
    check('one order_confirmed movement and one allocation exist', moveConfirmCount === 1 && (await scalar('select count(*)::int from public.order_stock_allocations where order_id=$1::uuid', [adapted.id])) === 1);

    // Repeat confirmation (direct update + direct internal function call) must not deduct again.
    await act('authenticated', CLAIMS.staff);
    await root.query("update public.order_drafts set status='confirmed' where id=$1::uuid", [adapted.id]);
    await commit();
    await root.query('select public.fulfill_order_stock($1::uuid)', [adapted.id]);
    const afterRepeat = Number(await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null"));
    const moveRepeatCount = Number(await scalar("select count(*)::int from public.stock_movements where order_id=$1::uuid and movement_type='order_confirmed'", [adapted.id]));
    check('repeated confirmation/fulfill does not deduct stock twice',
      afterRepeat === 18 && moveRepeatCount === 1 &&
        (await scalar('select count(*)::int from public.order_stock_allocations where order_id=$1::uuid', [adapted.id])) === 1,
      `stock=${afterRepeat} movements=${moveRepeatCount}`);

    // Cancel restores once.
    await act('authenticated', CLAIMS.staff);
    await root.query("update public.order_drafts set status='cancelled' where id=$1::uuid", [adapted.id]);
    await commit();
    const afterCancel = Number(await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null"));
    const allocAfterCancel = await row('select allocation_state from public.order_stock_allocations where order_id=$1::uuid', [adapted.id]);
    const moveCancelCount = Number(await scalar("select count(*)::int from public.stock_movements where order_id=$1::uuid and movement_type='order_cancelled'", [adapted.id]));
    check('cancellation restores stock once (18 -> 20) and releases allocation',
      afterCancel === 20 && allocAfterCancel?.allocation_state === 'released' && moveCancelCount === 1,
      `stock=${afterCancel} allocation=${allocAfterCancel?.allocation_state} movements=${moveCancelCount}`);

    await act('authenticated', CLAIMS.staff);
    await root.query("update public.order_drafts set status='cancelled' where id=$1::uuid", [adapted.id]);
    await commit();
    const afterRepeatCancel = Number(await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null"));
    const moveRepeatCancelCount = Number(await scalar("select count(*)::int from public.stock_movements where order_id=$1::uuid and movement_type='order_cancelled'", [adapted.id]));
    check('repeated cancellation does not restore or add movement again',
      afterRepeatCancel === 20 && moveRepeatCancelCount === 1);

    // Trigger still exists and client stock sync references are gone in source (checked by unit tests too).
    const triggerCount = Number(await scalar("select count(*)::int from pg_trigger where tgrelid='public.order_drafts'::regclass and tgname='order_drafts_stock_lifecycle'"));
    check('order_drafts_stock_lifecycle trigger remains installed', triggerCount === 1);

    log(`TOTAL_FAILURES=${failures}`);
  } finally {
    await root?.end?.().catch?.(() => {});
    await pg.stop().catch(() => {});
    fs.rmSync(path.join(ROOT, '.staging-data-1.3'), { recursive: true, force: true });
  }
}

try {
  await main();
} catch (error) {
  failures += 1;
  log(`FATAL ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  log(`TOTAL_FAILURES=${failures}`);
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(EVIDENCE, 'database-integration-tests.log'), lines.join('\n') + '\n');
}
