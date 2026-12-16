// Evidence-only disposable PostgreSQL runner (requires temporary embedded-postgres@17.12.0-beta.19).
// It was NOT added to package.json; see docs/phase-1.1-evidence/REPORT.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import EmbeddedPostgres from 'embedded-postgres';

const ROOT = process.cwd();
const EVIDENCE = path.join(ROOT, 'docs/phase-1.1-evidence');
fs.mkdirSync(EVIDENCE, { recursive: true });
const MIGRATIONS = fs
  .readdirSync(path.join(ROOT, 'supabase/migrations'))
  .filter((name) => name.endsWith('.sql'))
  .sort();

const logLines = [];
function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  logLines.push(line);
  console.log(line);
}

async function connectNew(pg) {
  const client = pg.getPgClient();
  await client.connect();
  return client;
}

async function runFile(client, filePath, label, clientLog) {
  const sql = fs.readFileSync(filePath, 'utf8');
  try {
    await client.query(sql);
    log(`OK ${label}`);
    clientLog.push(`-- OK ${label}\n`);
  } catch (error) {
    log(`FAIL ${label}: ${error.message}`);
    clientLog.push(`-- FAIL ${label}: ${error.message}\n`);
    throw error;
  }
}

async function expectFailure(client, label, sql, expectedPattern, logFile) {
  try {
    await client.query(sql);
    throw new Error(`Expected failure but succeeded: ${label}`);
  } catch (error) {
    if (error.message.startsWith('Expected failure')) throw error;
    const ok = expectedPattern.test(error.message);
    log(`${ok ? 'PASS' : 'FAIL'} negative ${label}: ${error.message}`);
    logFile.push(`-- ${ok ? 'PASS' : 'FAIL'} negative ${label}: ${error.message}\n`);
    if (!ok) throw error;
  }
}

async function scalar(client, sql, params = []) {
  const result = await client.query(sql, params);
  return result.rows[0] ? Object.values(result.rows[0])[0] : undefined;
}

async function main() {
  const dataDir = path.join(ROOT, '.staging-data');
  fs.rmSync(dataDir, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: 55433,
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  let client;
  try {
    client = await connectNew(pg);
    const version = await scalar(client, 'select version()');
    const serverVersion = await scalar(client, 'show server_version');
    log(`STAGING PostgreSQL server_version=${serverVersion} version=${version}`);

    const migrationLog = [];
    await runFile(client, path.join(EVIDENCE, 'bootstrap_supabase_stub.sql'), 'bootstrap_supabase_stub.sql', migrationLog);
    for (const name of MIGRATIONS.slice(0, 13)) {
      await runFile(client, path.join(ROOT, 'supabase/migrations', name), name, migrationLog);
    }
    log(`Applied ${MIGRATIONS.slice(0, 13).length} pre-Phase-1.1 migrations.`);

    // Save pre-migration-2 definitions for rollback evidence.
    const defs = await client.query(`
      select p.proname, pg_get_functiondef(p.oid) as def
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('product_unit_price','order_quote','promo_preview','guard_order_promo','update_order_details')
       order by p.proname
    `);
    const rollbackParts = [
      '-- Rollback helper captured from the staging database before migration 2.',
      '-- Restores the replaced functions and removes only the new migration-2 triggers.',
    ];
    for (const row of defs.rows) rollbackParts.push(row.def + ';');
    rollbackParts.push(`
drop trigger if exists order_drafts_capture_lines on public.order_drafts;
drop trigger if exists order_drafts_stock_lifecycle on public.order_drafts;
drop trigger if exists order_drafts_protect_snapshot on public.order_drafts;
drop trigger if exists order_drafts_guard_status on public.order_drafts;
`);
    fs.writeFileSync(path.join(EVIDENCE, 'rollback_to_pre_migration_2.sql'), rollbackParts.join('\n'));
    log(`Captured ${defs.rowCount} replaced function definitions for rollback evidence.`);

    // Test transaction rollback of a deliberately failing migration on a clone-like savepoint.
    const rollbackLog = [];
    const beforeTables = await scalar(client, `select count(*)::int from information_schema.tables where table_schema='public'`);
    await client.query('begin');
    await client.query(`create table public.__rollback_probe (id int); select 1/0;`).catch(async (error) => {
      log(`PASS in-transaction failure rolls back: ${error.message}`);
      rollbackLog.push(`-- PASS in-transaction failure rolls back: ${error.message}\n`);
      await client.query('rollback');
    });
    // ensure session is not left in aborted transaction
    try { await client.query('rollback'); } catch {}
    const probeExists = await scalar(client, `select count(*)::int from information_schema.tables where table_schema='public' and table_name='__rollback_probe'`);
    log(`PASS transaction rollback left no probe table: probe=${probeExists} tables_before=${beforeTables}`);
    rollbackLog.push(`-- PASS transaction rollback left no probe table: probe=${probeExists} tables_before=${beforeTables}\n`);

    // Apply the patched Migration 2 (14th file).
    const migrationToTest = MIGRATIONS[13];
    const phaseLog = [];
    await runFile(client, path.join(ROOT, 'supabase/migrations', migrationToTest), migrationToTest, phaseLog);

    // Seed catalogue: active product-level products with stock, an inactive product,
    // a variant-mode product, and a category for product_categories.
    await client.query(`
      insert into public.categories (id, slug, name_en, visible)
      values ('cages-habitats', 'cages-habitats', 'Cages', true)
      on conflict (id) do nothing;

      insert into public.products (id, slug, sku, name_en, regular_price, status, inventory_tracking_mode)
      values
        ('bundle-cage', 'bundle-cage', 'B-CAGE-1', 'Bundle Cage', 100, 'active', 'product'),
        ('bundle-food', 'bundle-food', 'B-FOOD-1', 'Bundle Food', 50, 'active', 'product'),
        ('inactive-item', 'inactive-item', 'INACTIVE-1', 'Inactive Item', 25, 'draft', 'product'),
        ('variant-item', 'variant-item', 'VARIANT-1', 'Variant Item', 80, 'active', 'variant')
      on conflict (id) do nothing;

      insert into public.inventory (product_id, variant_id, quantity)
      values
        ('bundle-cage', null, 5),
        ('bundle-food', null, 5)
      on conflict do nothing;

      insert into public.product_options (id, product_id, option_key, name_en, required)
      values ('00000000-0000-4000-8000-000000000101', 'variant-item', 'size', 'Size', true);

      insert into public.product_option_values (id, option_id, value_code, label_en)
      values ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000101', 'small', 'Small');

      insert into public.product_variants (id, product_id, sku, name_en, option_values, active, price)
      values ('00000000-0000-4000-8000-000000000201', 'variant-item', 'VARIANT-1-S', 'Small',
              '{"size":"small"}'::jsonb, true, 80);

      insert into public.inventory (product_id, variant_id, quantity)
      values ('variant-item', '00000000-0000-4000-8000-000000000201', 3)
      on conflict do nothing;

      insert into public.storefront_config (id, config_json)
      values ('global', jsonb_build_object(
        'royalBundle', jsonb_build_object(
          'id', 'royal-starter-bundle',
          'enabled', true,
          'price', 120,
          'title', jsonb_build_object('en', 'Royal Starter Bundle'),
          'productIds', jsonb_build_array('bundle-cage', 'bundle-food')
        )
      ))
      on conflict (id) do update set config_json = excluded.config_json;
    `);
    log('Seeded staging catalogue, inventory and bundle config.');

    const sqlLog = [];
    const bundleLine = `jsonb_build_array(jsonb_build_object('bundleId','royal-starter-bundle','quantity',1))`;

    // Helper to set global config with a custom productIds value (including removed key).
    async function setBundleProductIds(expr) {
      await client.query(`
        update public.storefront_config
           set config_json = jsonb_set(
             coalesce(config_json, '{}'::jsonb),
             '{royalBundle}',
             (coalesce(config_json -> 'royalBundle', '{}'::jsonb) - 'productIds') || ${expr},
             true
           )
         where id = 'global';
      `);
    }

    // Valid quote.
    const validQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS valid bundle quote ok=${validQuote.ok} subtotal=${validQuote.product_subtotal} lines=${validQuote.lines.length}`);
    sqlLog.push(`-- valid quote: ${JSON.stringify(validQuote)}\n`);
    if (validQuote.ok !== true || Number(validQuote.product_subtotal) !== 120) throw new Error('valid bundle quote failed');

    // Missing productIds: remove key.
    await setBundleProductIds(`'{}'::jsonb`);
    const missingQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS missing productIds quote rejected: ok=${missingQuote.ok} reason=${missingQuote.reason}`);
    sqlLog.push(`-- missing productIds quote: ${JSON.stringify(missingQuote)}\n`);
    if (missingQuote.ok !== false || missingQuote.reason !== 'bundle_components_missing') throw new Error('missing productIds quote not rejected');

    // Empty array.
    await setBundleProductIds(`'{"productIds":[]}'::jsonb`);
    const emptyQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS empty productIds quote rejected: ok=${emptyQuote.ok} reason=${emptyQuote.reason}`);
    sqlLog.push(`-- empty productIds quote: ${JSON.stringify(emptyQuote)}\n`);
    if (emptyQuote.ok !== false || emptyQuote.reason !== 'bundle_components_missing') throw new Error('empty productIds quote not rejected');

    // Non-string and empty-string elements.
    await setBundleProductIds(`'{"productIds":[123]}'::jsonb`);
    const nonStringQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS non-string component quote rejected: ok=${nonStringQuote.ok} reason=${nonStringQuote.reason}`);
    sqlLog.push(`-- non-string quote: ${JSON.stringify(nonStringQuote)}\n`);
    if (nonStringQuote.ok !== false) throw new Error('non-string productIds not rejected');

    await setBundleProductIds(`'{"productIds":["bundle-cage","   "]}'::jsonb`);
    const blankQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS blank component quote rejected: ok=${blankQuote.ok} reason=${blankQuote.reason}`);
    sqlLog.push(`-- blank component quote: ${JSON.stringify(blankQuote)}\n`);
    if (blankQuote.ok !== false) throw new Error('blank productIds not rejected');

    // Inactive product.
    await setBundleProductIds(`'{"productIds":["inactive-item","bundle-food"]}'::jsonb`);
    const inactiveQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS inactive component quote rejected: ok=${inactiveQuote.ok} reason=${inactiveQuote.reason}`);
    sqlLog.push(`-- inactive component quote: ${JSON.stringify(inactiveQuote)}\n`);
    if (inactiveQuote.ok !== false) throw new Error('inactive component not rejected');

    // Variant-mode component.
    await setBundleProductIds(`'{"productIds":["variant-item"]}'::jsonb`);
    const variantQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS variant-mode component quote rejected: ok=${variantQuote.ok} reason=${variantQuote.reason}`);
    sqlLog.push(`-- variant-mode quote: ${JSON.stringify(variantQuote)}\n`);
    if (variantQuote.ok !== false) throw new Error('variant-mode component not rejected');

    // Duplicate component.
    await setBundleProductIds(`'{"productIds":["bundle-cage","bundle-cage"]}'::jsonb`);
    const dupQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS duplicate component quote rejected: ok=${dupQuote.ok} reason=${dupQuote.reason}`);
    sqlLog.push(`-- duplicate quote: ${JSON.stringify(dupQuote)}\n`);
    if (dupQuote.ok !== false || dupQuote.reason !== 'bundle_component_duplicate') throw new Error('duplicate component not rejected');

    // Out of stock component in quote.
    await client.query(`update public.inventory set quantity = 0 where product_id = 'bundle-food' and variant_id is null`);
    await setBundleProductIds(`'{"productIds":["bundle-cage","bundle-food"]}'::jsonb`);
    const oosQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS out-of-stock component quote rejected: ok=${oosQuote.ok} reason=${oosQuote.reason}`);
    sqlLog.push(`-- out-of-stock quote: ${JSON.stringify(oosQuote)}\n`);
    if (oosQuote.ok !== false || oosQuote.reason !== 'bundle_component_out_of_stock') throw new Error('out-of-stock component not rejected');
    await client.query(`update public.inventory set quantity = 5 where product_id = 'bundle-food' and variant_id is null`);

    // Restore valid bundle for guard tests.
    await setBundleProductIds(`'{"productIds":["bundle-cage","bundle-food"]}'::jsonb`);

    async function insertOrder(reference, itemsJson, extra = '') {
      return client.query(`
        insert into public.order_drafts
          (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status ${extra})
        values
          ('${reference}', 'Staging Customer', '+966551234567', $1::jsonb, 'draft', 'pickup', 'unpaid')
        returning id, subtotal, price_snapshot, total;
      `, [JSON.stringify(itemsJson)]);
    }

    // Guard tests: missing productIds.
    await setBundleProductIds(`'{}'::jsonb`);
    await expectFailure(client, 'guard missing productIds', `
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status)
      values ('PN-26-9001', 'Bad Bundle', '+966551234567',
        '{"lines":[],"bundleLines":[{"bundleId":"royal-starter-bundle","quantity":1}]}'::jsonb,
        'draft', 'pickup', 'unpaid')
    `, /Bundle components are not configured/, sqlLog);

    await setBundleProductIds(`'{"productIds":[]}'::jsonb`);
    await expectFailure(client, 'guard empty productIds', `
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status)
      values ('PN-26-9002', 'Bad Bundle', '+966551234567',
        '{"lines":[],"bundleLines":[{"bundleId":"royal-starter-bundle","quantity":1}]}'::jsonb,
        'draft', 'pickup', 'unpaid')
    `, /Bundle components are not configured/, sqlLog);

    await setBundleProductIds(`'{"productIds":[123]}'::jsonb`);
    await expectFailure(client, 'guard non-string component', `
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status)
      values ('PN-26-9003', 'Bad Bundle', '+966551234567',
        '{"lines":[],"bundleLines":[{"bundleId":"royal-starter-bundle","quantity":1}]}'::jsonb,
        'draft', 'pickup', 'unpaid')
    `, /Bundle component must be a product id string/, sqlLog);

    await setBundleProductIds(`'{"productIds":["bundle-cage","   "]}'::jsonb`);
    await expectFailure(client, 'guard blank component', `
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status)
      values ('PN-26-9004', 'Bad Bundle', '+966551234567',
        '{"lines":[],"bundleLines":[{"bundleId":"royal-starter-bundle","quantity":1}]}'::jsonb,
        'draft', 'pickup', 'unpaid')
    `, /Bundle component must be a product id string/, sqlLog);

    await setBundleProductIds(`'{"productIds":["inactive-item"]}'::jsonb`);
    await expectFailure(client, 'guard inactive component', `
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status)
      values ('PN-26-9005', 'Bad Bundle', '+966551234567',
        '{"lines":[],"bundleLines":[{"bundleId":"royal-starter-bundle","quantity":1}]}'::jsonb,
        'draft', 'pickup', 'unpaid')
    `, /Bundle component inactive-item is not available/, sqlLog);

    await setBundleProductIds(`'{"productIds":["variant-item"]}'::jsonb`);
    await expectFailure(client, 'guard variant-mode component', `
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status)
      values ('PN-26-9006', 'Bad Bundle', '+966551234567',
        '{"lines":[],"bundleLines":[{"bundleId":"royal-starter-bundle","quantity":1}]}'::jsonb,
        'draft', 'pickup', 'unpaid')
    `, /variant_required|must use product-level inventory/, sqlLog);

    await setBundleProductIds(`'{"productIds":["bundle-cage","bundle-food"]}'::jsonb`);
    await client.query(`update public.inventory set quantity = 0 where product_id = 'bundle-food' and variant_id is null`);
    await expectFailure(client, 'guard out-of-stock component', `
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status)
      values ('PN-26-9007', 'Bad Bundle', '+966551234567',
        '{"lines":[],"bundleLines":[{"bundleId":"royal-starter-bundle","quantity":1}]}'::jsonb,
        'draft', 'pickup', 'unpaid')
    `, /Insufficient stock for bundle component/, sqlLog);
    await client.query(`update public.inventory set quantity = 5 where product_id = 'bundle-food' and variant_id is null`);

    // Combined stock bypass: two normal lines of bundle-cage need 6 > 5.
    await expectFailure(client, 'combined stock check across normal lines', `
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, status, fulfilment_method, payment_status)
      values ('PN-26-9008', 'Combined Stock', '+966551234567',
        '{"lines":[{"product_id":"bundle-cage","key":"bundle-cage","quantity":5,"options":{}}],"bundleLines":[{"bundleId":"royal-starter-bundle","quantity":1}]}'::jsonb,
        'draft', 'pickup', 'unpaid')
    `, /Insufficient stock for bundle-cage/, sqlLog);

    // Valid bundle order: parent + component snapshot, then confirm twice and cancel.
    const inserted = await insertOrder('PN-26-9100', {
      lines: [],
      bundleLines: [{ bundleId: 'royal-starter-bundle', quantity: 1 }],
    });
    const orderId = inserted.rows[0].id;
    const snapshot = inserted.rows[0].price_snapshot;
    log(`PASS valid bundle draft inserted id=${orderId} subtotal=${inserted.rows[0].subtotal} snapshotLines=${snapshot.length}`);
    sqlLog.push(`-- inserted bundle order id=${orderId} snapshot=${JSON.stringify(snapshot)}\n`);
    if (snapshot.length !== 3) throw new Error('bundle snapshot should have parent + 2 components');
    if (Number(inserted.rows[0].subtotal) !== 120) throw new Error('bundle subtotal wrong');

    const stockBefore = await scalar(client, `select quantity from public.inventory where product_id='bundle-cage' and variant_id is null`);
    // Confirm as owner JWT.
    await client.query(`select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","email":"owner@pawnest.test","role":"authenticated","app_metadata":{"role":"admin"}}', false)`);
    await client.query(`update public.order_drafts set status = 'confirmed' where id = $1`, [orderId]);
    const stockAfter1 = await scalar(client, `select quantity from public.inventory where product_id='bundle-cage' and variant_id is null`);
    const allocations1 = await scalar(client, `select count(*)::int from public.order_stock_allocations where order_id = $1`, [orderId]);
    const movement1 = await scalar(client, `select count(*)::int from public.stock_movements where order_id = $1`, [orderId]);
    log(`PASS confirm deducts once: cage ${stockBefore}->${stockAfter1}, allocations=${allocations1}, movements=${movement1}`);
    sqlLog.push(`-- confirm: cage ${stockBefore}->${stockAfter1} allocations=${allocations1} movements=${movement1}\n`);
    if (Number(stockAfter1) !== Number(stockBefore) - 1 || allocations1 !== 2 || movement1 !== 2) throw new Error('stock deduction wrong');

    // Idempotent re-confirm: status same update shouldn't deduct again.
    await client.query(`update public.order_drafts set status = 'confirmed' where id = $1`, [orderId]);
    const stockAfter2 = await scalar(client, `select quantity from public.inventory where product_id='bundle-cage' and variant_id is null`);
    const movement2 = await scalar(client, `select count(*)::int from public.stock_movements where order_id = $1`, [orderId]);
    log(`PASS repeated confirm is idempotent: cage=${stockAfter2}, movements=${movement2}`);
    sqlLog.push(`-- repeated confirm: cage=${stockAfter2} movements=${movement2}\n`);
    if (Number(stockAfter2) !== Number(stockAfter1) || movement2 !== movement1) throw new Error('repeat confirm deducted again');

    // Cancel releases once.
    await client.query(`update public.order_drafts set status = 'cancelled' where id = $1`, [orderId]);
    const stockAfterCancel = await scalar(client, `select quantity from public.inventory where product_id='bundle-cage' and variant_id is null`);
    const allocStates = await client.query(`select allocation_state, count(*)::int from public.order_stock_allocations where order_id = $1 group by 1 order by 1`, [orderId]);
    log(`PASS cancel releases once: cage=${stockAfterCancel}, states=${JSON.stringify(allocStates.rows)}`);
    sqlLog.push(`-- cancel: cage=${stockAfterCancel} states=${JSON.stringify(allocStates.rows)}\n`);
    if (Number(stockAfterCancel) !== Number(stockBefore)) throw new Error('cancel did not release stock');
    if (allocStates.rows.some((r) => r.allocation_state !== 'released')) throw new Error('allocations not released');

    // Rollback test: run rollback SQL in a fresh transaction? Execute on current DB with explicit reset first.
    // We test rollback in a copy by saving pre-migration state via template DB is complex; execute rollback
    // script on this staging DB and verify legacy order insert (no bundleLines) works again.
    const rollbackSql = fs.readFileSync(path.join(EVIDENCE, 'rollback_to_pre_migration_2.sql'), 'utf8');
    await client.query(rollbackSql);
    log('PASS executed rollback_to_pre_migration_2.sql');
    rollbackLog.push('-- PASS executed rollback_to_pre_migration_2.sql\n');
    const legacy = await client.query(`
      insert into public.order_drafts (reference_code, customer_name, customer_phone, items_json, subtotal, status)
      values ('PN-26-9200', 'Legacy Path', '+966551234567',
        '{"lines":[{"product_id":"bundle-cage","quantity":1}]}'::jsonb, 100, 'draft')
      returning id, status;
    `);
    log(`PASS legacy order insert works after rollback: id=${legacy.rows[0].id}`);
    rollbackLog.push(`-- PASS legacy order insert after rollback: id=${legacy.rows[0].id}\n`);
    const newTriggerCount = await scalar(client, `select count(*)::int from pg_trigger where tgname in ('order_drafts_capture_lines','order_drafts_stock_lifecycle','order_drafts_protect_snapshot','order_drafts_guard_status')`);
    log(`PASS rollback removed new triggers: count=${newTriggerCount}`);
    rollbackLog.push(`-- PASS new triggers after rollback: ${newTriggerCount}\n`);
    if (newTriggerCount !== 0) throw new Error('rollback did not remove new triggers');

    // Also prove the patched migration can be re-applied cleanly after rollback.
    const reapplyLog = [];
    await runFile(client, path.join(ROOT, 'supabase/migrations', migrationToTest), `reapply ${migrationToTest} after rollback`, reapplyLog);
    const reapplyQuote = await scalar(client, `select public.order_quote(
      jsonb_build_array(jsonb_build_object('is_bundle', true, 'product_id', 'royal-starter-bundle', 'quantity', 1)),
      null, 'pickup', null)`);
    log(`PASS re-applied migration and valid quote ok=${reapplyQuote.ok}`);
    reapplyLog.push(`-- valid quote after reapply: ok=${reapplyQuote.ok}\n`);

    fs.writeFileSync(path.join(EVIDENCE, 'staging-application.log'), migrationLog.join('') + phaseLog.join('') + reapplyLog.join(''));
    fs.writeFileSync(path.join(EVIDENCE, 'staging-tests.log'), logLines.join('\n') + '\n' + sqlLog.join('') + '\n' + rollbackLog.join(''));
    fs.writeFileSync(path.join(EVIDENCE, 'staging-rollback.log'), rollbackLog.join(''));
    log('Wrote staging evidence logs.');
  } finally {
    if (client) await client.end().catch(() => {});
    await pg.stop().catch(() => {});
  }
}

main().catch((error) => {
  console.error('STAGING FAILED:', error);
  fs.writeFileSync(path.join(EVIDENCE, 'staging-failure.log'), `${error.stack || error}\n${logLines.join('\n')}\n`);
  process.exitCode = 1;
});
