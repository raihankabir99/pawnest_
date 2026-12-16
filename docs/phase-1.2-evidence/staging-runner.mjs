// Phase 1.2 evidence-only disposable PostgreSQL 17 staging runner.
// Requires temporary embedded-postgres@17.12.0-beta.19 (not added to package.json).
// This is NOT the full Supabase stack: PostgREST/Auth/Storage API/Edge Runtime/schema cache
// are NOT running. It simulates roles, JWT claims and storage tables only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const ROOT = process.cwd();
const EVIDENCE = path.join(ROOT, 'docs/phase-1.2-evidence');
fs.mkdirSync(EVIDENCE, { recursive: true });

const MIGRATIONS = fs
  .readdirSync(path.join(ROOT, 'supabase/migrations'))
  .filter((name) => name.endsWith('.sql'))
  .sort();

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STAFF_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NO_ROLE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const CLAIMS = {
  anon: JSON.stringify({ role: 'anon' }),
  noRole: JSON.stringify({ role: 'authenticated', sub: NO_ROLE_ID, email: 'user@pawnest.test', app_metadata: {} }),
  staff: JSON.stringify({ role: 'authenticated', sub: STAFF_ID, email: 'staff@pawnest.test', app_metadata: { role: 'staff' } }),
  admin: JSON.stringify({ role: 'authenticated', sub: ADMIN_ID, email: 'owner@pawnest.test', app_metadata: { role: 'admin' } }),
  service: JSON.stringify({ role: 'service_role' }),
};

const NEW_TABLES = [
  'categories', 'products', 'product_categories', 'product_images',
  'product_options', 'product_option_values', 'product_variants',
  'inventory', 'stock_movements', 'order_draft_lines', 'order_stock_allocations',
];

const logs = {
  migration: [
    '# Phase 1.2 migration results — disposable PostgreSQL 17.12 + Supabase-compatible stub',
    '# Full Supabase CLI stack was NOT started (Docker/Podman unavailable). See environment.md.',
  ],
  security: ['# Phase 1.2 RLS and database security tests — simulated Supabase JWT claims via SET LOCAL ROLE'],
  storage: ['# Phase 1.2 storage policy tests — storage.objects/buckets stub with RLS; no Storage API'],
  catalog: ['# Phase 1.2 catalog and hybrid inventory tests'],
  order: ['# Phase 1.2 order and bundle integration tests'],
  rollback: ['# Phase 1.2 disposable staging rollback/reapply evidence'],
};
const knownFailures = [];

function log(section, message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  logs[section].push(line);
  console.log(line);
}

function check(section, label, condition, detail = '') {
  if (!condition) {
    log(section, `FAIL ${label}${detail ? `: ${detail}` : ''}`);
    throw new Error(`Assertion failed: ${label}${detail ? `: ${detail}` : ''}`);
  }
  log(section, `PASS ${label}${detail ? `: ${detail}` : ''}`);
}

function writeLogs() {
  const map = {
    migration: 'migration-results.log',
    security: 'rls-security-tests.log',
    storage: 'storage-policy-tests.log',
    catalog: 'catalog-inventory-tests.log',
    order: 'order-integration-tests.log',
    rollback: 'rollback-results.log',
  };
  for (const [key, file] of Object.entries(map)) {
    fs.writeFileSync(path.join(EVIDENCE, file), logs[key].join('\n') + '\n');
  }
}

let root;

async function scalar(sql, params = []) {
  const result = await root.query(sql, params);
  return result.rows[0] ? Object.values(result.rows[0])[0] : undefined;
}

async function row(sql, params = []) {
  const result = await root.query(sql, params);
  return result.rows[0];
}

async function act(role, claims) {
  await root.query(`set local role ${role}`);
  await root.query("select set_config('request.jwt.claims', $1, true)", [claims ?? '{}']);
}

async function resetActor() {
  await root.query('reset role');
  await root.query("select set_config('request.jwt.claims', '', true)");
}

async function withTx(fn) {
  await root.query('begin');
  try {
    const result = await fn();
    await root.query('rollback');
    return result;
  } catch (error) {
    await root.query('rollback').catch(() => {});
    throw error;
  }
}

async function expectErrorInTx(section, label, sql, params, pattern) {
  await root.query('savepoint expect_sp');
  try {
    await root.query(sql, params);
    await root.query('rollback to savepoint expect_sp');
    log(section, `FAIL negative ${label}: expected error but query succeeded`);
    throw new Error(`Expected error but succeeded: ${label}`);
  } catch (error) {
    if (error.message.startsWith('Expected error')) throw error;
    await root.query('rollback to savepoint expect_sp').catch(() => {});
    const ok = pattern.test(error.message);
    log(section, `${ok ? 'PASS' : 'FAIL'} negative ${label}: ${error.message}`);
    if (!ok) throw new Error(`Unexpected error for ${label}: ${error.message} (pattern ${pattern})`);
    return error;
  }
}

async function runFile(client, filePath, label, section) {
  const sql = fs.readFileSync(filePath, 'utf8');
  const started = Date.now();
  try {
    await client.query(sql);
    log(section, `OK ${label} (${Date.now() - started} ms)`);
  } catch (error) {
    log(section, `FAIL ${label}: ${error.message}`);
    throw error;
  }
}

async function roleQuery(section, label, role, claims, sql, params = [], expectRows) {
  return withTx(async () => {
    await act(role, claims);
    const result = await root.query(sql, params);
    const count = result.rowCount ?? 0;
    if (expectRows !== undefined && count !== expectRows) {
      log(section, `FAIL ${label}: expected ${expectRows} row(s), got ${count}`);
      throw new Error(`Row count mismatch for ${label}`);
    }
    log(section, `PASS ${label}: affected=${count}${result.rows[0] ? ` first=${JSON.stringify(result.rows[0])}` : ''}`);
    return result;
  });
}

async function roleError(section, label, role, claims, sql, params, pattern) {
  return withTx(async () => {
    await act(role, claims);
    return expectErrorInTx(section, label, sql, params, pattern);
  });
}

async function roleScalar(section, label, role, claims, sql, params = []) {
  return withTx(async () => {
    await act(role, claims);
    const value = await scalar(sql, params);
    log(section, `PASS ${label}: ${typeof value === 'object' ? JSON.stringify(value) : value}`);
    return value;
  });
}

function guestOrderRow(overrides = {}) {
  const id = overrides.id ?? crypto.randomUUID();
  const reference = overrides.reference_code ?? 'PN-26-9001';
  const lines = overrides.lines ?? [
    { product_id: 'product-a', key: 'product-a||{}', quantity: 2, options: {} },
  ];
  const bundleLines = overrides.bundleLines ?? [];
  const fulfilment = overrides.fulfilment_method ?? 'delivery';
  const row = {
    id,
    reference_code: reference,
    customer_name: 'Synthetic Guest',
    customer_phone: '+966551234567',
    delivery_zone: 'Al Ahsa',
    items_json: {
      lines,
      bundleLines,
      deliveryFee: fulfilment === 'pickup' ? 0 : 25,
      total: 0,
      zoneId: fulfilment === 'pickup' ? 'pickup' : 'al-ahsa',
      zoneName: { en: fulfilment === 'pickup' ? 'Pickup' : 'Al Ahsa' },
    },
    subtotal: 0,
    notes: 'Synthetic staging order',
    fulfilment_method: fulfilment,
    delivery_city: fulfilment === 'delivery' ? 'Al Hofuf' : null,
    delivery_area: fulfilment === 'delivery' ? 'Al Ahsa' : null,
    delivery_address: fulfilment === 'delivery' ? 'Synthetic address 1' : null,
    pickup_showroom: fulfilment === 'pickup' ? 'PawNest Showroom' : null,
    pickup_date: fulfilment === 'pickup' ? '2026-12-20' : null,
    pickup_time: fulfilment === 'pickup' ? '17:00' : null,
    delivery_fee: 0,
    discount_amount: 0,
    promo_code: null,
    promo_percent: 0,
    eligible_subtotal: 0,
    price_snapshot: [],
    total: 0,
    status: 'sent_whatsapp',
    payment_status: 'unpaid',
    source_page: '/cart',
    ...overrides,
  };
  delete row.lines;
  delete row.bundleLines;
  delete row.fulfilment_method;
  row.fulfilment_method = fulfilment;
  return row;
}

const ORDER_COLUMNS = [
  'id', 'reference_code', 'customer_name', 'customer_phone', 'delivery_zone',
  'items_json', 'subtotal', 'notes', 'fulfilment_method', 'delivery_city',
  'delivery_area', 'delivery_address', 'pickup_showroom', 'pickup_date',
  'pickup_time', 'delivery_fee', 'discount_amount', 'promo_code', 'promo_percent',
  'eligible_subtotal', 'price_snapshot', 'total', 'status', 'payment_status', 'source_page',
];

function buildGuestOrderInsert(row) {
  const cols = ORDER_COLUMNS.filter((col) => Object.prototype.hasOwnProperty.call(row, col));
  const params = [];
  const ph = cols.map((col, index) => {
    let value = row[col];
    if (col === 'items_json' || col === 'price_snapshot') value = JSON.stringify(value ?? (col === 'price_snapshot' ? [] : {}));
    params.push(value);
    let cast = '';
    if (col === 'id') cast = '::uuid';
    else if (col === 'pickup_date') cast = '::date';
    else if (col === 'items_json' || col === 'price_snapshot') cast = '::jsonb';
    return `$${index + 1}${cast}`;
  });
  return {
    sql: `insert into public.order_drafts (${cols.join(', ')}) values (${ph.join(', ')})`,
    params,
  };
}

async function insertGuestOrder(row) {
  const { sql, params } = buildGuestOrderInsert(row);
  return root.query(sql, params);
}

function parseMaybe(value) {
  return typeof value === 'string' ? JSON.parse(value) : value;
}

async function main() {
  const dataDir = path.join(ROOT, '.staging-data-1.2');
  fs.rmSync(dataDir, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: 55434,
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

    const serverVersion = await scalar('show server_version');
    const version = await scalar('select version()');
    log('migration', `PostgreSQL server_version=${serverVersion}`);
    log('migration', `PostgreSQL version=${version}`);

    // ------------------------------------------------------------------
    // Phase B: disposable PostgreSQL migration apply (stub, not full Supabase)
    // ------------------------------------------------------------------
    await runFile(root, path.join(EVIDENCE, 'bootstrap_supabase_stub.sql'), 'bootstrap_supabase_stub.sql', 'migration');
    log('migration', `Migration count discovered=${MIGRATIONS.length}`);
    let applied = 0;
    for (const name of MIGRATIONS) {
      if (name === '20261215091000_catalog_server_pricing_and_orders.sql') {
        // Capture replaced pre-migration-2 function definitions for rollback evidence.
        const defs = await root.query(`
          select p.proname, pg_get_functiondef(p.oid) as def
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.proname in ('product_unit_price','order_quote','promo_preview','guard_order_promo','update_order_details')
           order by p.proname
        `);
        const rollbackParts = [
          '-- Rollback helper captured from disposable staging before Migration 2.',
          '-- Restores replaced functions and removes only Migration 2 triggers.',
        ];
        for (const r of defs.rows) rollbackParts.push(r.def + ';');
        rollbackParts.push(`
drop trigger if exists order_drafts_capture_lines on public.order_drafts;
drop trigger if exists order_drafts_stock_lifecycle on public.order_drafts;
drop trigger if exists order_drafts_protect_snapshot on public.order_drafts;
drop trigger if exists order_drafts_guard_status on public.order_drafts;
`);
        fs.writeFileSync(path.join(EVIDENCE, 'rollback_to_pre_migration_2.sql'), rollbackParts.join('\n'));
        fs.writeFileSync(
          path.join(EVIDENCE, 'replaced_functions_pre_migration_2.json'),
          JSON.stringify(defs.rows, null, 2) + '\n',
        );
        log('migration', `Captured ${defs.rowCount} pre-Migration-2 replaced function definitions.`);
      }
      await runFile(root, path.join(ROOT, 'supabase/migrations', name), name, 'migration');
      applied += 1;
    }
    log('migration', `Applied ${applied}/${MIGRATIONS.length} migrations in sorted order on PostgreSQL stub.`);
    log('migration', 'NOT EXECUTED: Supabase schema cache reload (no PostgREST/API layer).');
    log('migration', 'NOT EXECUTED: real Supabase Auth user provisioning/GoTrue, PostgREST, Storage API, Edge Runtime.');
    log('migration', 'WARNING: storage/API behavior is simulated by SQL roles and stub auth/storage objects only.');

    // Save post-migration-2 function definitions for comparison.
    const postDefs = await root.query(`
      select p.proname, pg_get_functiondef(p.oid) as def
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('product_unit_price','order_quote','promo_preview','guard_order_promo','update_order_details')
       order by p.proname
    `);
    fs.writeFileSync(path.join(EVIDENCE, 'replaced_functions_post_migration_2.json'), JSON.stringify(postDefs.rows, null, 2) + '\n');

    const rlsTables = await root.query(`
      select c.relname
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
       order by c.relname
    `);
    const rlsSet = new Set(rlsTables.rows.map((r) => r.relname));
    check('migration', 'all 11 new catalog/inventory tables have RLS enabled',
      NEW_TABLES.every((t) => rlsSet.has(t)), `enabled=${NEW_TABLES.filter((t) => rlsSet.has(t)).length}/11`);

    // ------------------------------------------------------------------
    // Synthetic seed data (no production data, no real customers)
    // ------------------------------------------------------------------
    await root.query(`
      insert into public.categories (id, slug, name_en, visible, archived_at) values
        ('cat-active', 'cat-active', 'Active Category', true, null),
        ('cat-hidden', 'cat-hidden', 'Hidden Category', false, null),
        ('cat-archived', 'cat-archived', 'Archived Category', true, now());

      insert into public.products (id, slug, sku, name_en, regular_price, status, inventory_tracking_mode) values
        ('product-a', 'product-a', 'PROD-A', 'Active Product A', 100, 'active', 'product'),
        ('product-b', 'product-b', 'PROD-B', 'Active Product B', 50, 'active', 'product'),
        ('product-draft', 'product-draft', 'PROD-DRAFT', 'Draft Product', 30, 'draft', 'product'),
        ('product-archived', 'product-archived', 'PROD-ARCH', 'Archived Product', 40, 'archived', 'product'),
        ('product-variant', 'product-variant', 'PROD-VAR', 'Variant Product', 80, 'active', 'variant'),
        ('product-readback', 'product-readback', 'PROD-READ', 'Readback Product', 70, 'active', 'product'),
        ('mode-switch-prod', 'mode-switch-prod', 'MODE-PROD', 'Mode Switch Product', 25, 'draft', 'product'),
        ('mode-switch-variant', 'mode-switch-variant', 'MODE-VAR', 'Mode Switch Variant', 60, 'draft', 'variant'),
        ('mode-switch-alloc', 'mode-switch-alloc', 'MODE-ALLOC', 'Mode Switch Allocation', 20, 'active', 'product'),
        ('bundle-cage', 'bundle-cage', 'B-CAGE-1', 'Bundle Cage', 100, 'active', 'product'),
        ('bundle-food', 'bundle-food', 'B-FOOD-1', 'Bundle Food', 50, 'active', 'product');

      insert into public.product_categories (product_id, category_id, is_primary, sort_order) values
        ('product-a', 'cat-active', true, 0),
        ('product-b', 'cat-active', true, 0),
        ('product-b', 'cat-hidden', false, 1),
        ('product-draft', 'cat-active', true, 0),
        ('product-archived', 'cat-active', true, 0),
        ('product-variant', 'cat-active', true, 0),
        ('product-readback', 'cat-active', true, 0),
        ('mode-switch-prod', 'cat-active', true, 0),
        ('mode-switch-variant', 'cat-active', true, 0),
        ('mode-switch-alloc', 'cat-active', true, 0),
        ('bundle-cage', 'cat-active', true, 0),
        ('bundle-food', 'cat-active', true, 0);

      insert into public.product_images (id, product_id, url, alt_en, sort_order, is_primary) values
        ('10000000-0000-4000-8000-000000000001', 'product-a', 'https://example.test/a.webp', 'A', 0, true),
        ('10000000-0000-4000-8000-000000000002', 'product-draft', 'https://example.test/draft.webp', 'Draft', 0, true);

      insert into public.product_options (id, product_id, option_key, name_en, required, active) values
        ('20000000-0000-4000-8000-000000000001', 'product-variant', 'size', 'Size', true, true),
        ('20000000-0000-4000-8000-000000000002', 'product-variant', 'material', 'Material', false, false),
        ('20000000-0000-4000-8000-000000000003', 'mode-switch-variant', 'finish', 'Finish', true, true);

      insert into public.product_option_values (id, option_id, value_code, label_en, active) values
        ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'small', 'Small', true),
        ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'large', 'Large', true),
        ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', 'medium', 'Medium', true),
        ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', 'xlarge', 'X Large', false),
        ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002', 'wood', 'Wood', true),
        ('30000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000003', 'matte', 'Matte', true),
        ('30000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000001', 'extra', 'Extra', true);

      insert into public.product_variants (id, product_id, sku, name_en, option_values, price, active, sort_order) values
        ('40000000-0000-4000-8000-000000000001', 'product-variant', 'PROD-VAR-S', 'Small', '{"size":"small"}'::jsonb, 80, true, 0),
        ('40000000-0000-4000-8000-000000000002', 'product-variant', 'PROD-VAR-L', 'Large', '{"size":"large"}'::jsonb, 90, true, 1),
        ('40000000-0000-4000-8000-000000000003', 'product-variant', 'PROD-VAR-M', 'Medium Inactive', '{"size":"medium"}'::jsonb, 85, false, 2),
        ('40000000-0000-4000-8000-000000000004', 'mode-switch-variant', 'MODE-VAR-M', 'Matte', '{"finish":"matte"}'::jsonb, 60, true, 0);

      insert into public.inventory (product_id, variant_id, quantity, low_stock_threshold) values
        ('product-a', null, 20, 2),
        ('product-b', null, 10, 2),
        ('product-draft', null, 5, 0),
        ('product-archived', null, 3, 0),
        ('product-readback', null, 10, 0),
        ('mode-switch-prod', null, 0, 0),
        ('mode-switch-alloc', null, 2, 0),
        ('bundle-cage', null, 5, 0),
        ('bundle-food', null, 5, 0),
        ('product-variant', '40000000-0000-4000-8000-000000000001', 7, 1),
        ('product-variant', '40000000-0000-4000-8000-000000000002', 4, 1),
        ('product-variant', '40000000-0000-4000-8000-000000000003', 2, 0),
        ('mode-switch-variant', '40000000-0000-4000-8000-000000000004', 0, 0);

      insert into public.stock_movements
        (product_id, variant_id, previous_quantity, change_amount, new_quantity, reason, movement_type, actor_label)
      values
        ('product-a', null, 0, 20, 20, 'Synthetic opening stock', 'opening', 'seed');

      insert into public.storefront_config (id, config_json) values
        ('global', jsonb_build_object(
          'royalBundle', jsonb_build_object(
            'id', 'royal-starter-bundle',
            'enabled', true,
            'price', 120,
            'title', jsonb_build_object('en', 'Royal Starter Bundle', 'ar', 'حزمة'),
            'productIds', jsonb_build_array('bundle-cage', 'bundle-food')
          )
        ))
      on conflict (id) do update set config_json = excluded.config_json;

      insert into public.promo_codes (id, code, label_en, percent, max_discount, min_subtotal, min_quantity, usage_limit, active, include_all) values
        ('promo-save10', 'SAVE10', 'Synthetic 10 percent', 10, 0, 0, 1, 0, true, true)
      on conflict (id) do nothing;

      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
        ('other-bucket', 'other-bucket', false, 1024, array['image/png'])
      on conflict (id) do nothing;

      insert into storage.objects (id, bucket_id, name, metadata) values
        ('50000000-0000-4000-8000-000000000001', 'catalog-images', 'products/a.webp', '{}'::jsonb),
        ('50000000-0000-4000-8000-000000000002', 'other-bucket', 'private/secret.png', '{}'::jsonb)
      on conflict (id) do nothing;
    `);
    log('catalog', 'Seeded synthetic categories, products, options, variants, inventory, bundle and promo.');

    // Baseline confirmed order on a dedicated product for desk readback/RLS read tests.
    const baselineRow = guestOrderRow({
      id: '60000000-0000-4000-8000-000000000001',
      reference_code: 'PN-26-6001',
      lines: [{ product_id: 'product-readback', key: 'product-readback||{}', quantity: 1, options: {} }],
      status: 'confirmed',
      confirmed_at: new Date().toISOString(),
      confirmed_by: 'seed',
    });
    delete baselineRow.price_snapshot;
    baselineRow.items_json = {
      ...baselineRow.items_json,
      lines: [{ product_id: 'product-readback', key: 'product-readback||{}', quantity: 1, options: {} }],
    };
    // Root insert crosses RLS; Mutation 2 guard recomputes price snapshot and lifecycle trigger deducts once.
    await insertGuestOrder(baselineRow);
    const baselineStock = await scalar("select quantity from public.inventory where product_id='product-readback' and variant_id is null");
    check('catalog', 'baseline confirmed order trigger deducted dedicated readback stock', Number(baselineStock) === 9, `stock=${baselineStock}`);

    // ------------------------------------------------------------------
    // Phase C: RLS / security tests
    // ------------------------------------------------------------------
    log('security', '--- Table privileges matrix ---');
    for (const table of NEW_TABLES) {
      const anon = await row(`select has_table_privilege('anon', 'public.${table}', 'SELECT') as s, has_table_privilege('anon', 'public.${table}', 'INSERT') as i, has_table_privilege('anon', 'public.${table}', 'UPDATE') as u, has_table_privilege('anon', 'public.${table}', 'DELETE') as d`);
      const auth = await row(`select has_table_privilege('authenticated', 'public.${table}', 'SELECT') as s, has_table_privilege('authenticated', 'public.${table}', 'INSERT') as i, has_table_privilege('authenticated', 'public.${table}', 'UPDATE') as u, has_table_privilege('authenticated', 'public.${table}', 'DELETE') as d`);
      log('security', `GRANTS ${table}: anon(S=${anon.s},I=${anon.i},U=${anon.u},D=${anon.d}) authenticated(S=${auth.s},I=${auth.i},U=${auth.u},D=${auth.d})`);
      const anonSelectExpected = !['stock_movements', 'order_draft_lines', 'order_stock_allocations'].includes(table);
      const catalogTable = ['categories', 'products', 'product_categories', 'product_images', 'product_options', 'product_option_values', 'product_variants'].includes(table);
      check('security', `${table} grants match least-privilege design`,
        Boolean(anon.s) === anonSelectExpected && !anon.i && !anon.u && !anon.d &&
        Boolean(auth.s) && Boolean(auth.i) === catalogTable && Boolean(auth.u) === catalogTable && Boolean(auth.d) === catalogTable,
        `anon=${JSON.stringify(anon)} auth=${JSON.stringify(auth)}`);
    }

    log('security', '--- Anonymous public reads ---');
    const anonCategories = await roleScalar('security', 'anon categories sees only visible non-archived', 'anon', CLAIMS.anon,
      "select string_agg(id, ',' order by id) from public.categories");
    check('security', 'anon categories hides hidden/archived', anonCategories === 'cat-active', `got=${anonCategories}`);
    const anonProducts = await roleScalar('security', 'anon products sees active only', 'anon', CLAIMS.anon,
      "select string_agg(id, ',' order by id) from public.products");
    check('security', 'anon products includes active excludes draft/archived', /product-a/.test(anonProducts) && /bundle-cage/.test(anonProducts) && !/product-draft/.test(anonProducts) && !/product-archived/.test(anonProducts) && !/mode-switch-prod/.test(anonProducts), anonProducts);
    const anonCategoryLinks = await roleScalar('security', 'anon product_categories hides hidden category link', 'anon', CLAIMS.anon,
      "select count(*)::int from public.product_categories where product_id='product-b'");
    check('security', 'anon sees one public link for product-b', Number(anonCategoryLinks) === 1, `count=${anonCategoryLinks}`);
    const anonImages = await roleScalar('security', 'anon product_images sees active product only', 'anon', CLAIMS.anon,
      "select string_agg(product_id, ',') from public.product_images");
    check('security', 'anon images only product-a', anonImages === 'product-a', `got=${anonImages}`);
    const anonOptions = await roleScalar('security', 'anon product_options sees active option only', 'anon', CLAIMS.anon,
      "select string_agg(option_key, ',' order by option_key) from public.product_options where product_id='product-variant'");
    check('security', 'anon options only active size', anonOptions === 'size', `got=${anonOptions}`);
    const anonValues = await roleScalar('security', 'anon product_option_values hides inactive value and inactive option values', 'anon', CLAIMS.anon,
      "select string_agg(value_code, ',' order by value_code) from public.product_option_values");
    check('security', 'anon values exclude xlarge and wood', anonValues === 'extra,large,medium,small', `got=${anonValues}`);
    const anonVariants = await roleScalar('security', 'anon product_variants sees active variants of active products', 'anon', CLAIMS.anon,
      "select string_agg(id::text, ',' order by id) from public.product_variants");
    check('security', 'anon variants exclude inactive and draft-product variants',
      /40000000-0000-4000-8000-000000000001/.test(anonVariants) && /40000000-0000-4000-8000-000000000002/.test(anonVariants) && !/40000000-0000-4000-8000-000000000003/.test(anonVariants) && !/40000000-0000-4000-8000-000000000004/.test(anonVariants), anonVariants);
    const anonInventory = await roleScalar('security', 'anon inventory sees active-product stock only', 'anon', CLAIMS.anon,
      "select string_agg(product_id || ':' || coalesce(variant_id::text,'-') , ',' order by product_id, variant_id) from public.inventory");
    check('security', 'anon inventory excludes draft and archived stock',
      /product-a:/.test(anonInventory) && !/product-draft:/.test(anonInventory) && !/product-archived:/.test(anonInventory), anonInventory);

    log('security', '--- Anonymous privileged write denial on all 11 new tables ---');
    for (const table of NEW_TABLES) {
      await roleError('security', `anon INSERT denied on ${table}`, 'anon', CLAIMS.anon,
        `insert into public.${table} default values`, [], /permission denied/i);
      await roleError('security', `anon DELETE denied on ${table}`, 'anon', CLAIMS.anon,
        `delete from public.${table}`, [], /permission denied/i);
    }
    await roleError('security', 'anon UPDATE denied on products', 'anon', CLAIMS.anon,
      "update public.products set name_en='Hacked' where id='product-a'", [], /permission denied/i);
    await roleError('security', 'anon UPDATE denied on inventory', 'anon', CLAIMS.anon,
      "update public.inventory set quantity=999 where product_id='product-a'", [], /permission denied/i);
    await roleError('security', 'anon UPDATE denied on stock_movements', 'anon', CLAIMS.anon,
      "update public.stock_movements set reason='Tampered'", [], /permission denied/i);
    await roleError('security', 'anon SELECT denied on stock_movements', 'anon', CLAIMS.anon,
      'select * from public.stock_movements', [], /permission denied/i);
    await roleError('security', 'anon SELECT denied on order_draft_lines', 'anon', CLAIMS.anon,
      'select * from public.order_draft_lines', [], /permission denied/i);
    await roleError('security', 'anon SELECT denied on order_stock_allocations', 'anon', CLAIMS.anon,
      'select * from public.order_stock_allocations', [], /permission denied/i);

    log('security', '--- Staff versus admin catalog write boundaries ---');
    for (const table of ['categories', 'products', 'product_categories', 'product_images', 'product_options', 'product_option_values', 'product_variants']) {
      const sql = {
        categories: () => "insert into public.categories (id, slug, name_en) values ('staff-cat', 'staff-cat', 'Staff Cat')",
        products: () => "insert into public.products (id, slug, sku, name_en, regular_price, status) values ('staff-prod', 'staff-prod', 'STAFF-PROD', 'Staff Prod', 10, 'draft')",
        product_categories: () => "insert into public.product_categories (product_id, category_id) values ('product-a', 'cat-hidden')",
        product_images: () => "insert into public.product_images (product_id, url) values ('product-a', 'https://example.test/staff.webp')",
        product_options: () => "insert into public.product_options (product_id, option_key, name_en) values ('product-a', 'color', 'Color')",
        product_option_values: () => "insert into public.product_option_values (option_id, value_code, label_en) values ('20000000-0000-4000-8000-000000000001', 'staff-val', 'Staff Val')",
        product_variants: () => "insert into public.product_variants (product_id, sku, option_values) values ('product-variant', 'STAFF-VAR', '{\"size\":\"extra\"}'::jsonb)",
      }[table];
      await roleError('security', `staff INSERT denied by RLS on ${table}`, 'authenticated', CLAIMS.staff,
        sql(), [], /row-level security/i);
    }
    const staffUpdate = await withTx(async () => {
      await act('authenticated', CLAIMS.staff);
      const result = await root.query("update public.products set name_en='Staff Change' where id='product-a'");
      log('security', `PASS staff UPDATE products affects 0 rows: affected=${result.rowCount}`);
      return result.rowCount;
    });
    check('security', 'staff cannot update catalog rows', staffUpdate === 0);
    const staffDelete = await withTx(async () => {
      await act('authenticated', CLAIMS.staff);
      const result = await root.query("delete from public.categories where id='cat-active'");
      log('security', `PASS staff DELETE categories affects 0 rows: affected=${result.rowCount}`);
      return result.rowCount;
    });
    check('security', 'staff cannot delete catalog rows', staffDelete === 0);
    await roleError('security', 'staff direct INSERT inventory denied', 'authenticated', CLAIMS.staff,
      "insert into public.inventory (product_id, quantity) values ('product-a', 999)", [], /permission denied/i);
    await roleError('security', 'staff direct INSERT stock_movements denied', 'authenticated', CLAIMS.staff,
      "insert into public.stock_movements (product_id, previous_quantity, change_amount, new_quantity, reason, movement_type) values ('product-a', 0, 1, 1, 'x', 'adjustment')", [], /permission denied/i);
    await roleError('security', 'staff direct INSERT order_draft_lines denied', 'authenticated', CLAIMS.staff,
      "insert into public.order_draft_lines (order_id, line_key, product_id, quantity, unit_price, regular_price, product_name_en, sku) values ('60000000-0000-4000-8000-000000000001', 'x', 'product-a', 1, 1, 1, 'x', 'x')", [], /permission denied/i);
    await roleError('security', 'staff direct INSERT order_stock_allocations denied', 'authenticated', CLAIMS.staff,
      "insert into public.order_stock_allocations (order_id, order_line_id, line_key, product_id, quantity, unit_price, product_name_en, sku) values ('60000000-0000-4000-8000-000000000001', gen_random_uuid(), 'x', 'product-a', 1, 1, 'x', 'x')", [], /permission denied/i);

    log('security', '--- Admin catalog CRUD and stock-table write restrictions ---');
    await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      await root.query("insert into public.categories (id, slug, name_en) values ('admin-cat', 'admin-cat', 'Admin Cat')");
      await root.query("update public.categories set name_en='Admin Cat 2' where id='admin-cat'");
      await root.query("delete from public.categories where id='admin-cat'");
      await root.query("insert into public.products (id, slug, sku, name_en, regular_price, status, inventory_tracking_mode) values ('admin-product', 'admin-product', 'ADMIN-PROD-1', 'Admin Product', 10, 'draft', 'product')");
      await root.query("insert into public.product_categories (product_id, category_id, is_primary) values ('admin-product', 'cat-active', true)");
      await root.query("insert into public.product_images (product_id, url) values ('admin-product', 'https://example.test/admin.webp')");
      await root.query("insert into public.product_options (id, product_id, option_key, name_en, required) values ('70000000-0000-4000-8000-000000000001', 'admin-product', 'flavor', 'Flavor', false)");
      await root.query("insert into public.product_option_values (id, option_id, value_code, label_en) values ('70000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001', 'mint', 'Mint')");
      await root.query("update public.products set name_en='Admin Product 2' where id='admin-product'");
      log('security', 'PASS admin can INSERT/UPDATE catalog tables (categories/products/product_categories/product_images/product_options/product_option_values)');
      await root.query("insert into public.products (id, slug, sku, name_en, regular_price, status, inventory_tracking_mode) values ('admin-variant-product', 'admin-variant-product', 'ADMIN-VAR-P', 'Admin Variant Product', 30, 'draft', 'variant')");
      await root.query("insert into public.product_options (id, product_id, option_key, name_en, required) values ('70000000-0000-4000-8000-000000000003', 'admin-variant-product', 'tone', 'Tone', true)");
      await root.query("insert into public.product_option_values (id, option_id, value_code, label_en) values ('70000000-0000-4000-8000-000000000004', '70000000-0000-4000-8000-000000000003', 'blue', 'Blue')");
      await root.query("insert into public.product_variants (id, product_id, sku, option_values, price) values ('70000000-0000-4000-8000-000000000005', 'admin-variant-product', 'ADMIN-VAR-1', '{\"tone\":\"blue\"}'::jsonb, 35)");
      await root.query("update public.product_variants set name_en='Blue' where id='70000000-0000-4000-8000-000000000005'");
      log('security', 'PASS admin can INSERT/UPDATE product_variants');
    });
    await roleError('security', 'admin direct INSERT inventory denied by grants', 'authenticated', CLAIMS.admin,
      "insert into public.inventory (product_id, quantity) values ('product-a', 100)", [], /permission denied/i);
    await roleError('security', 'admin direct UPDATE inventory denied by grants', 'authenticated', CLAIMS.admin,
      "update public.inventory set quantity=100 where product_id='product-a'", [], /permission denied/i);
    await roleError('security', 'admin direct INSERT stock_movements denied by grants', 'authenticated', CLAIMS.admin,
      "insert into public.stock_movements (product_id, previous_quantity, change_amount, new_quantity, reason, movement_type) values ('product-a', 0, 1, 1, 'x', 'adjustment')", [], /permission denied/i);
    await roleError('security', 'admin direct DELETE stock_movements denied by grants', 'authenticated', CLAIMS.admin,
      'delete from public.stock_movements', [], /permission denied/i);
    await roleError('security', 'admin direct INSERT order_draft_lines denied by grants', 'authenticated', CLAIMS.admin,
      "insert into public.order_draft_lines (order_id, line_key, product_id, quantity, unit_price, regular_price, product_name_en, sku) values ('60000000-0000-4000-8000-000000000001', 'x', 'product-a', 1, 1, 1, 'x', 'x')", [], /permission denied/i);

    log('security', '--- Stock ledger immutability beyond API grants (service role / owner path) ---');
    await withTx(async () => {
      await act('service_role', CLAIMS.service);
      await expectErrorInTx('security', 'service_role UPDATE stock_movements blocked by immutable trigger',
        "update public.stock_movements set reason='tampered'", [], /Stock movements are immutable/i);
      await expectErrorInTx('security', 'service_role DELETE stock_movements blocked by immutable trigger',
        'delete from public.stock_movements', [], /Stock movements are immutable/i);
      await expectErrorInTx('security', 'service_role UPDATE order_draft_lines blocked by immutable trigger',
        "update public.order_draft_lines set quantity=99 where order_id='60000000-0000-4000-8000-000000000001'", [], /Order line snapshots are immutable/i);
    });

    log('security', '--- Customer/private record isolation (order_drafts, inquiries, follow_up_requests) ---');
    await roleQuery('security', 'seed inquiry valid UUID insert as anon', 'anon', CLAIMS.anon,
      "insert into public.inquiries (id, name, phone, topic, message, status) values ('80000000-0000-4000-8000-000000000001', 'Synthetic Inquiry', '+966551234567', 'general', 'Synthetic message', 'new')", [], 1);
    // The seed tx above rolled back, so persist a synthetic inquiry for read tests as root.
    await root.query("insert into public.inquiries (id, name, phone, topic, message, status) values ('80000000-0000-4000-8000-000000000001', 'Synthetic Inquiry', '+966551234567', 'general', 'Synthetic message', 'new') on conflict (id) do nothing");
    const anonOrders = await roleScalar('security', 'anon SELECT order_drafts sees 0 rows', 'anon', CLAIMS.anon,
      'select count(*)::int from public.order_drafts');
    check('security', 'anon cannot read any order draft', Number(anonOrders) === 0, `count=${anonOrders}`);
    const anonInquiries = await roleScalar('security', 'anon SELECT inquiries sees 0 rows', 'anon', CLAIMS.anon,
      'select count(*)::int from public.inquiries');
    check('security', 'anon cannot read inquiries', Number(anonInquiries) === 0, `count=${anonInquiries}`);
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const upd = await root.query("update public.order_drafts set customer_name='Tampered' where reference_code='PN-26-6001'");
      const del = await root.query("delete from public.order_drafts where reference_code='PN-26-6001'");
      log('security', `PASS anon UPDATE order_drafts blocked by RLS: affected=${upd.rowCount}`);
      log('security', `PASS anon DELETE order_drafts blocked by RLS: affected=${del.rowCount}`);
      check('security', 'anon cannot update or delete order drafts', upd.rowCount === 0 && del.rowCount === 0);
    });
    const noRoleOrders = await roleScalar('security', 'authenticated without role SELECT order_drafts sees 0 rows', 'authenticated', CLAIMS.noRole,
      'select count(*)::int from public.order_drafts');
    check('security', 'no-role authenticated user cannot read orders', Number(noRoleOrders) === 0);
    const staffOrders = await roleScalar('security', 'staff SELECT order_drafts sees orders', 'authenticated', CLAIMS.staff,
      'select count(*)::int from public.order_drafts');
    check('security', 'staff can retrieve order desk rows', Number(staffOrders) >= 1, `count=${staffOrders}`);
    const staffPrivate = await withTx(async () => {
      await act('authenticated', CLAIMS.staff);
      const inquiryCount = await scalar('select count(*)::int from public.inquiries');
      const followCount = await scalar('select count(*)::int from public.follow_up_requests');
      log('security', `PASS staff SELECT inquiries=${inquiryCount}, follow_up_requests=${followCount} (owner-only RLS)`);
      return { inquiryCount, followCount };
    });
    check('security', 'staff cannot read inquiries/follow-ups', Number(staffPrivate.inquiryCount) === 0 && Number(staffPrivate.followCount) === 0);
    const adminPrivate = await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      const inquiryCount = await scalar('select count(*)::int from public.inquiries');
      const orderCount = await scalar('select count(*)::int from public.order_drafts');
      log('security', `PASS admin SELECT inquiries=${inquiryCount}, order_drafts=${orderCount}`);
      return { inquiryCount, orderCount };
    });
    check('security', 'admin can read inquiries and orders', Number(adminPrivate.inquiryCount) >= 1 && Number(adminPrivate.orderCount) >= 1);
    const staffDeleteOrder = await withTx(async () => {
      await act('authenticated', CLAIMS.staff);
      const r = await root.query("delete from public.order_drafts where reference_code='PN-26-6001'");
      log('security', `PASS staff DELETE order affects 0 rows: affected=${r.rowCount}`);
      return r.rowCount;
    });
    check('security', 'staff DELETE order affects 0 rows', staffDeleteOrder === 0, `affected=${staffDeleteOrder}`);

    const paidTestRow = guestOrderRow({ id: crypto.randomUUID(), reference_code: 'PN-26-6101', payment_status: 'paid' });
    delete paidTestRow.price_snapshot;
    const paidInsert = buildGuestOrderInsert(paidTestRow);
    await roleError('security', 'customer INSERT order with payment_status paid denied by RLS', 'anon', CLAIMS.anon,
      paidInsert.sql, paidInsert.params, /row-level security/i);
    const confirmedTestRow = guestOrderRow({ id: crypto.randomUUID(), reference_code: 'PN-26-6102', status: 'confirmed' });
    delete confirmedTestRow.price_snapshot;
    const confirmedInsert = buildGuestOrderInsert(confirmedTestRow);
    await roleError('security', 'customer INSERT order with status confirmed denied by RLS', 'anon', CLAIMS.anon,
      confirmedInsert.sql, confirmedInsert.params, /row-level security/i);

    log('security', '--- SECURITY DEFINER search_path and function grants ---');
    const secDefs = await root.query(`
      select p.proname,
             p.oid::regprocedure::text as signature,
             p.proconfig,
             p.prosecdef,
             has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
             has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef
       order by p.proname, p.oid::regprocedure::text
    `);
    let missingSearchPath = [];
    for (const def of secDefs.rows) {
      const paths = def.proconfig ?? [];
      const hasPath = paths.some((entry) => /^search_path=/i.test(entry));
      if (!hasPath) missingSearchPath.push(def.signature);
      log('security', `SECURITY_DEFINER ${def.signature} search_path=${hasPath ? paths.filter((p) => /^search_path=/i.test(p)).join('|') : 'MISSING'} anon_exec=${def.anon_exec} authenticated_exec=${def.auth_exec}`);
    }
    check('security', 'all public SECURITY DEFINER functions pin search_path', missingSearchPath.length === 0, `missing=${missingSearchPath.join(',') || 'none'}`);

    const expectedGrants = [
      ['public.inventory_apply_change(text,uuid,integer,text,text,uuid,text,uuid,text)', false, false],
      ['public.catalog_resolve_line(text,uuid,jsonb)', false, false],
      ['public.capture_order_lines()', false, false],
      ['public.fulfill_order_stock(uuid)', false, false],
      ['public.release_order_stock(uuid)', false, false],
      ['public.inventory_adjust_stock(text,uuid,integer,text)', false, true],
      ['public.inventory_set_stock(text,uuid,integer,text,text)', false, true],
      ['public.inventory_set_low_stock_threshold(text,uuid,integer)', false, true],
      ['public.inventory_bulk_adjust(jsonb,text)', false, true],
      ['public.set_product_inventory_mode(text,text)', false, true],
      ['public.restock_returned_item(uuid,text,integer,text)', false, true],
      ['public.order_quote(jsonb,text,text,text)', true, true],
      ['public.promo_preview(text,jsonb)', true, true],
      ['public.promo_reserve(text,text,jsonb,text)', true, true],
      ['public.promo_preview_core(text,jsonb,boolean)', false, false],
      ['public.update_order_details(text,text,jsonb)', true, true],
      ['public.product_unit_price(text)', true, true],
    ];
    for (const [sig, anonExpected, authExpected] of expectedGrants) {
      const r = await row(`select has_function_privilege('anon', $1::regprocedure, 'EXECUTE') as anon_exec, has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE') as auth_exec`, [sig]);
      check('security', `function grant ${sig}`, Boolean(r.anon_exec) === anonExpected && Boolean(r.auth_exec) === authExpected,
        `anon=${r.anon_exec} authenticated=${r.auth_exec} expected=${anonExpected}/${authExpected}`);
    }
    await roleError('security', 'anon cannot execute internal inventory_apply_change', 'anon', CLAIMS.anon,
      "select public.inventory_apply_change('product-a', null, 1, 'x', 'adjustment')", [], /permission denied/i);
    await roleError('security', 'staff cannot execute internal catalog_resolve_line', 'authenticated', CLAIMS.staff,
      "select public.catalog_resolve_line('product-a', null, '{}'::jsonb)", [], /permission denied/i);
    await roleError('security', 'staff cannot execute internal fulfill_order_stock', 'authenticated', CLAIMS.staff,
      "select public.fulfill_order_stock('60000000-0000-4000-8000-000000000001')", [], /permission denied/i);
    await roleError('security', 'anon cannot execute set_product_inventory_mode', 'anon', CLAIMS.anon,
      "select public.set_product_inventory_mode('mode-switch-prod', 'variant')", [], /permission denied/i);
    await roleError('security', 'no-role authenticated execute inventory_adjust_stock denied inside function', 'authenticated', CLAIMS.noRole,
      "select public.inventory_adjust_stock('product-a', null, 1, 'Test')", [], /Not authorized/i);
    await roleError('security', 'staff inventory_set_stock opening denied (owner only)', 'authenticated', CLAIMS.staff,
      "select public.inventory_set_stock('product-a', null, 20, 'Opening', 'opening')", [], /Owner role required/i);
    await roleError('security', 'staff set_product_inventory_mode denied (owner only)', 'authenticated', CLAIMS.staff,
      "select public.set_product_inventory_mode('mode-switch-prod', 'variant')", [], /Owner role required/i);

    // ------------------------------------------------------------------
    // Storage policy tests
    // ------------------------------------------------------------------
    log('storage', '--- catalog-images bucket and storage.objects RLS ---');
    const bucket = await row("select id, public, file_size_limit, allowed_mime_types from storage.buckets where id='catalog-images'");
    check('storage', 'catalog-images bucket exists with expected limits', bucket && bucket.public === true && Number(bucket.file_size_limit) === 5242880 && bucket.allowed_mime_types.includes('image/webp'));
    await roleScalar('storage', 'anon SELECT storage.objects sees only catalog-images', 'anon', CLAIMS.anon,
      "select string_agg(bucket_id || ':' || name, ',' order by bucket_id, name) from storage.objects");
    const anonStorageNames = await roleScalar('storage', 'anon SELECT storage.objects bucket list detail', 'anon', CLAIMS.anon,
      "select string_agg(name, ',') from storage.objects");
    check('storage', 'anon sees catalog object but not other bucket object', /products\/a\.webp/.test(anonStorageNames) && !/private\/secret\.png/.test(anonStorageNames), anonStorageNames);
    await roleError('storage', 'anon INSERT storage.objects denied by RLS', 'anon', CLAIMS.anon,
      "insert into storage.objects (bucket_id, name) values ('catalog-images', 'anon/upload.webp')", [], /row-level security/i);
    await roleError('storage', 'no-role authenticated INSERT storage denied', 'authenticated', CLAIMS.noRole,
      "insert into storage.objects (bucket_id, name) values ('catalog-images', 'user/upload.webp')", [], /row-level security/i);
    await roleError('storage', 'staff INSERT storage denied', 'authenticated', CLAIMS.staff,
      "insert into storage.objects (bucket_id, name) values ('catalog-images', 'staff/upload.webp')", [], /row-level security/i);
    await withTx(async () => {
      await act('authenticated', CLAIMS.staff);
      const res = await root.query("select count(*)::int as c from storage.objects where bucket_id='catalog-images'");
      log('storage', `PASS staff SELECT catalog-images objects: count=${res.rows[0].c}`);
      const del = await root.query("delete from storage.objects where name='products/a.webp'");
      log('storage', `PASS staff DELETE storage objects affects 0 rows: affected=${del.rowCount}`);
      if (Number(res.rows[0].c) < 1 || del.rowCount !== 0) throw new Error('staff storage policy check failed');
    });
    await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      const ins = await root.query("insert into storage.objects (bucket_id, name) values ('catalog-images', 'admin/upload.webp')");
      const upd = await root.query("update storage.objects set name='admin/upload-2.webp' where bucket_id='catalog-images' and name='admin/upload.webp'");
      const del = await root.query("delete from storage.objects where bucket_id='catalog-images' and name='admin/upload-2.webp'");
      log('storage', `PASS admin storage catalog-images INSERT=${ins.rowCount} UPDATE=${upd.rowCount} DELETE=${del.rowCount}`);
      check('storage', 'admin CRUD storage catalog-images works', ins.rowCount === 1 && upd.rowCount === 1 && del.rowCount === 1);
      await expectErrorInTx('storage', 'admin INSERT other-bucket denied', "insert into storage.objects (bucket_id, name) values ('other-bucket', 'admin/other.png')", [], /row-level security/i);
      const otherRead = await root.query("select * from storage.objects where bucket_id='other-bucket'");
      const otherDel = await root.query("delete from storage.objects where bucket_id='other-bucket'");
      log('storage', `PASS admin other-bucket SELECT=${otherRead.rowCount} DELETE=${otherDel.rowCount}`);
      check('storage', 'admin cannot read/delete outside catalog-images', otherRead.rowCount === 0 && otherDel.rowCount === 0);
      await expectErrorInTx('storage', 'admin UPDATE moving object to other-bucket blocked', "update storage.objects set bucket_id='other-bucket' where bucket_id='catalog-images'", [], /row-level security/i);
    });
    log('storage', 'NOT EXECUTED: real Supabase Storage API upload/download/signed URL policy checks (no stack).');

    // ------------------------------------------------------------------
    // Phase D: catalog + hybrid inventory tests
    // ------------------------------------------------------------------
    log('catalog', '--- Resolver and quote behavior ---');
    const quoteProduct = await roleScalar('catalog', 'anon order_quote product-level delivery', 'anon', CLAIMS.anon,
      "select public.order_quote('[{\"product_id\":\"product-a\",\"quantity\":2,\"is_bundle\":false}]'::jsonb, 'al-ahsa', 'delivery', null)");
    const qp = parseMaybe(quoteProduct);
    check('catalog', 'product-level quote computes subtotal 200 delivery 25 total 225', qp.ok === true && Number(qp.product_subtotal) === 200 && Number(qp.delivery_fee) === 25 && Number(qp.total) === 225, JSON.stringify(qp));
    const quotePickup = parseMaybe(await roleScalar('catalog', 'anon order_quote pickup ignores delivery fee', 'anon', CLAIMS.anon,
      "select public.order_quote('[{\"product_id\":\"product-a\",\"quantity\":1,\"is_bundle\":false}]'::jsonb, null, 'pickup', null)"));
    check('catalog', 'pickup quote total equals subtotal', quotePickup.ok === true && Number(quotePickup.total) === 100 && Number(quotePickup.delivery_fee) === 0);
    const variantQuote = parseMaybe(await roleScalar('catalog', 'anon order_quote variant line', 'anon', CLAIMS.anon,
      "select public.order_quote('[{\"product_id\":\"product-variant\",\"variant_id\":\"40000000-0000-4000-8000-000000000001\",\"quantity\":1,\"options\":{\"size\":\"small\"}}]'::jsonb, null, 'pickup', null)"));
    check('catalog', 'variant quote resolves price 80 and variant metadata', variantQuote.ok === true && Number(variantQuote.product_subtotal) === 80 && variantQuote.lines?.[0]?.variant_id === '40000000-0000-4000-8000-000000000001', JSON.stringify(variantQuote));
    // catalog_resolve_line is intentionally revoked from API roles; test its behavior as owner after RPC denial checks.
    const missingVariant = parseMaybe(await withTx(async () => {
      const v = await scalar("select public.catalog_resolve_line('product-variant', null, '{}'::jsonb)");
      log('catalog', `PASS owner resolver missing variant rejected: ${JSON.stringify(v)}`);
      return v;
    }));
    check('catalog', 'variant product without variant rejected', missingVariant.ok === false && missingVariant.reason === 'variant_required', JSON.stringify(missingVariant));
    const inactiveVariant = parseMaybe(await withTx(async () => {
      const v = await scalar("select public.catalog_resolve_line('product-variant', '40000000-0000-4000-8000-000000000003'::uuid, '{\"size\":\"medium\"}'::jsonb)");
      log('catalog', `PASS owner resolver inactive variant rejected: ${JSON.stringify(v)}`);
      return v;
    }));
    check('catalog', 'inactive variant rejected', inactiveVariant.ok === false && inactiveVariant.reason === 'variant_unavailable', JSON.stringify(inactiveVariant));
    const draftResolve = parseMaybe(await withTx(async () => {
      const v = await scalar("select public.catalog_resolve_line('product-draft', null, '{}'::jsonb)");
      log('catalog', `PASS owner resolver draft product rejected: ${JSON.stringify(v)}`);
      return v;
    }));
    check('catalog', 'draft product rejected by resolver', draftResolve.ok === false && draftResolve.reason === 'product_unavailable');
    const invalidOption = parseMaybe(await withTx(async () => {
      const v = await scalar("select public.catalog_resolve_line('product-variant', null, '{\"size\":\"xlarge\"}'::jsonb)");
      log('catalog', `PASS owner resolver inactive option value rejected: ${JSON.stringify(v)}`);
      return v;
    }));
    check('catalog', 'inactive option value rejected', invalidOption.ok === false && /variant|option/i.test(invalidOption.reason), JSON.stringify(invalidOption));

    log('catalog', '--- Product-level inventory ---');
    await withTx(async () => {
      await act('authenticated', CLAIMS.staff);
      const res = parseMaybe(await scalar("select public.inventory_adjust_stock('product-a', null, 5, 'Synthetic restock')"));
      const qty = await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null");
      const mov = await row("select previous_quantity, change_amount, new_quantity, movement_type, variant_id from public.stock_movements where id=$1::uuid", [res.movement_id]);
      check('catalog', 'staff product-level adjustment adds stock and writes movement', res.ok === true && res.new_quantity === 25 && Number(qty) === 25 && mov.movement_type === 'increase' && mov.previous_quantity === 20 && mov.change_amount === 5 && mov.new_quantity === 25 && mov.variant_id === null, JSON.stringify({ res, qty, mov }));
    });
    await roleError('catalog', 'staff adjustment cannot take stock negative', 'authenticated', CLAIMS.staff,
      "select public.inventory_adjust_stock('product-a', null, -1000, 'Too much')", [], /Insufficient stock/i);
    await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      const res = parseMaybe(await scalar("select public.inventory_set_stock('product-a', null, 30, 'Synthetic opening', 'opening')"));
      const movType = await scalar("select movement_type from public.stock_movements where id=$1::uuid", [res.movement_id]);
      check('catalog', 'admin opening stock set creates opening movement', res.ok === true && res.previous_quantity === 20 && res.new_quantity === 30 && movType === 'opening', JSON.stringify(res));
      const th = await scalar("select public.inventory_set_low_stock_threshold('product-a', null, 4)");
      const threshold = await scalar("select low_stock_threshold from public.inventory where product_id='product-a' and variant_id is null");
      check('catalog', 'staff/admin low-stock threshold updates', th === true && Number(threshold) === 4);
    });
    await withTx(async () => {
      await act('authenticated', CLAIMS.staff);
      const res = parseMaybe(await scalar("select public.inventory_bulk_adjust('[{\"product_id\":\"product-a\",\"delta\":2},{\"product_id\":\"bundle-cage\",\"delta\":-1}]'::jsonb, 'Synthetic bulk')"));
      const qa = await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null");
      const qc = await scalar("select quantity from public.inventory where product_id='bundle-cage' and variant_id is null");
      const movCount = await scalar("select count(*)::int from public.stock_movements where movement_type='bulk_adjustment'");
      check('catalog', 'staff bulk adjustment applies atomically and logs movements', res.ok === true && res.results.length === 2 && Number(qa) === 22 && Number(qc) === 4 && Number(movCount) === 2, JSON.stringify(res));
    });
    await roleError('catalog', 'bulk adjustment rolls back on insufficient stock', 'authenticated', CLAIMS.staff,
      "select public.inventory_bulk_adjust('[{\"product_id\":\"product-a\",\"delta\":2},{\"product_id\":\"bundle-cage\",\"delta\":-999}]'::jsonb, 'Synthetic bulk fail')", [], /Insufficient stock/i);

    log('catalog', '--- Variant-level inventory and ownership ---');
    await withTx(async () => {
      await act('authenticated', CLAIMS.staff);
      const res = parseMaybe(await scalar("select public.inventory_adjust_stock('product-variant', '40000000-0000-4000-8000-000000000001'::uuid, -2, 'Synthetic variant sale')"));
      const qty = await scalar("select quantity from public.inventory where variant_id='40000000-0000-4000-8000-000000000001'");
      const mov = await row("select variant_id, previous_quantity, change_amount, new_quantity, movement_type from public.stock_movements where id=$1::uuid", [res.movement_id]);
      check('catalog', 'staff variant adjustment updates only variant stock', res.ok === true && Number(qty) === 5 && mov.variant_id === '40000000-0000-4000-8000-000000000001' && mov.previous_quantity === 7 && mov.change_amount === -2 && mov.new_quantity === 5, JSON.stringify({ res, qty, mov }));
    });
    await roleError('catalog', 'variant ownership enforced for foreign variant', 'authenticated', CLAIMS.staff,
      "select public.inventory_adjust_stock('product-variant', '40000000-0000-4000-8000-000000000004'::uuid, 1, 'Foreign variant')", [], /Variant does not belong to product/i);
    await roleError('catalog', 'product-mode stock cannot target a variant', 'authenticated', CLAIMS.staff,
      "select public.inventory_adjust_stock('product-a', '40000000-0000-4000-8000-000000000001'::uuid, 1, 'Wrong mode')", [], /does not match the product inventory mode/i);
    await roleError('catalog', 'variant-mode stock cannot target product-level', 'authenticated', CLAIMS.staff,
      "select public.inventory_adjust_stock('product-variant', null, 1, 'Wrong mode')", [], /does not match the product inventory mode/i);
    await withTx(async () => {
      await expectErrorInTx('catalog', 'direct product-level inventory row for variant-mode product rejected by trigger',
        "insert into public.inventory (product_id, variant_id, quantity) values ('product-variant', null, 3)", [], /Variant-level inventory requires a variant/i);
      await expectErrorInTx('catalog', 'direct variant inventory row for wrong product rejected by trigger',
        "insert into public.inventory (product_id, variant_id, quantity) values ('product-a', '40000000-0000-4000-8000-000000000001'::uuid, 3)", [], /Product-level inventory cannot target a variant/i);
      await withTx(async () => {
        await root.query('grant insert on public.inventory to authenticated');
        await act('authenticated', CLAIMS.admin);
        await expectErrorInTx('catalog', 'inventory direct API insert denied by RLS/trigger even if a grant were added',
          "insert into public.inventory (product_id, variant_id, quantity) values ('product-b', null, 1)", [], /row-level security|Inventory changes must use the stock functions/i);
      });
    });

    log('catalog', '--- Variant and option structural guards ---');
    await roleError('catalog', 'variant on product-mode product rejected', 'authenticated', CLAIMS.admin,
      "insert into public.product_variants (product_id, sku, option_values) values ('product-a', 'BAD-VAR-1', '{\"size\":\"small\"}'::jsonb)", [], /Variants require inventory_tracking_mode = variant/i);
    await roleError('catalog', 'variant invalid option value rejected', 'authenticated', CLAIMS.admin,
      "insert into public.product_variants (product_id, sku, option_values) values ('product-variant', 'BAD-VAR-2', '{\"size\":\"bogus\"}'::jsonb)", [], /Invalid option/i);
    await roleError('catalog', 'variant missing required option rejected', 'authenticated', CLAIMS.admin,
      "insert into public.product_variants (product_id, sku, option_values) values ('product-variant', 'BAD-VAR-3', '{}'::jsonb)", [], /missing required option/i);
    await roleError('catalog', 'option deactivation blocked while active variant uses it', 'authenticated', CLAIMS.admin,
      "update public.product_options set active=false where id='20000000-0000-4000-8000-000000000001'", [], /Deactivate variants that use option/i);
    await roleError('catalog', 'option value deactivation blocked while active variant uses it', 'authenticated', CLAIMS.admin,
      "update public.product_option_values set active=false where id='30000000-0000-4000-8000-000000000001'", [], /Deactivate variants that use option value/i);
    await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      await expectErrorInTx('catalog', 'variant product cannot be changed', "update public.product_variants set product_id='product-a' where id='40000000-0000-4000-8000-000000000001'", [], /Variant product cannot be changed/i);
    });

    log('catalog', '--- Product activation/deactivation visibility ---');
    await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      await root.query("update public.products set status='active' where id='product-draft'");
      await act('anon', CLAIMS.anon);
      const visibleActivated = await scalar("select count(*)::int from public.products where id='product-draft'");
      if (visibleActivated !== 1) throw new Error('activated product not visible to anon');
      await act('authenticated', CLAIMS.admin);
      await root.query("update public.products set status='draft' where id='product-a'");
      const archivedAt = await scalar("select archived_at from public.products where id='product-a'");
      await act('anon', CLAIMS.anon);
      const hiddenDeactivated = await scalar("select count(*)::int from public.products where id='product-a'");
      const hiddenInventory = await scalar("select count(*)::int from public.inventory where product_id='product-a'");
      check('catalog', 'admin activation/deactivation changes public visibility', visibleActivated === 1 && hiddenDeactivated === 0 && hiddenInventory === 0 && archivedAt === null, JSON.stringify({ visibleActivated, hiddenDeactivated, hiddenInventory, archivedAt }));
    });
    await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      await root.query("update public.products set status='archived' where id='product-draft'");
      const archivedAt = await scalar("select archived_at from public.products where id='product-draft'");
      await root.query("update public.products set status='draft' where id='product-draft'");
      const clearedAt = await scalar("select archived_at from public.products where id='product-draft'");
      check('catalog', 'archive timestamp set on archive and cleared when restored to draft', archivedAt !== null && clearedAt === null);
    });

    log('catalog', '--- Inventory mode switch guards ---');
    await roleError('catalog', 'mode switch on active product rejected before unpublished', 'authenticated', CLAIMS.admin,
      "select public.set_product_inventory_mode('product-a', 'variant')", [], /Unpublish the product/i);
    await roleError('catalog', 'mode switch with stock on hand rejected', 'authenticated', CLAIMS.admin,
      "select public.set_product_inventory_mode('product-draft', 'variant')", [], /Set stock to zero/i);
    await roleError('catalog', 'admin direct inventory_tracking_mode UPDATE blocked by trigger', 'authenticated', CLAIMS.admin,
      "update public.products set inventory_tracking_mode='variant' where id='mode-switch-prod'", [], /Use set_product_inventory_mode/i);
    await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      const res = parseMaybe(await scalar("select public.set_product_inventory_mode('mode-switch-prod', 'variant')"));
      const mode = await scalar("select inventory_tracking_mode from public.products where id='mode-switch-prod'");
      const back = parseMaybe(await scalar("select public.set_product_inventory_mode('mode-switch-prod', 'product')"));
      const modeBack = await scalar("select inventory_tracking_mode from public.products where id='mode-switch-prod'");
      check('catalog', 'safe mode switch product->variant->product succeeds with zero stock', res.ok === true && res.changed === true && mode === 'variant' && back.ok === true && modeBack === 'product', JSON.stringify({ res, mode, back, modeBack }));
    });
    await withTx(async () => {
      await act('authenticated', CLAIMS.admin);
      await expectErrorInTx('catalog', 'mode switch variant->product blocked while active variant exists',
        "select public.set_product_inventory_mode('mode-switch-variant', 'product')", [], /Deactivate every variant/i);
      await root.query("update public.product_variants set active=false where id='40000000-0000-4000-8000-000000000004'");
      const res = parseMaybe(await scalar("select public.set_product_inventory_mode('mode-switch-variant', 'product')"));
      const variantRow = await scalar("select count(*)::int from public.inventory where product_id='mode-switch-variant' and variant_id is not null");
      check('catalog', 'mode switch variant->product succeeds after deactivating variants', res.ok === true && res.changed === true && Number(variantRow) === 0, JSON.stringify(res));
    });
    // Active allocation guard, then release stock and retry (all in one rolled-back transaction).
    await withTx(async () => {
      const allocOrderId = '60000000-0000-4000-8000-000000000010';
      const allocOrder = guestOrderRow({
        id: allocOrderId,
        reference_code: 'PN-26-6010',
        lines: [{ product_id: 'mode-switch-alloc', key: 'mode-switch-alloc||{}', quantity: 2, options: {} }],
        status: 'draft',
      });
      delete allocOrder.price_snapshot;
      await act('anon', CLAIMS.anon);
      await insertGuestOrder(allocOrder);
      await act('authenticated', CLAIMS.staff);
      await root.query("update public.order_drafts set status='confirmed', confirmed_at=now(), confirmed_by='staff@test' where id=$1::uuid", [allocOrderId]);
      const allocStock = await scalar("select quantity from public.inventory where product_id='mode-switch-alloc' and variant_id is null");
      check('catalog', 'mode-switch-alloc stock deducted to zero by confirmed order', Number(allocStock) === 0, `stock=${allocStock}`);
      await act('authenticated', CLAIMS.admin);
      await expectErrorInTx('catalog', 'mode switch blocked while product is active',
        "select public.set_product_inventory_mode('mode-switch-alloc', 'variant')", [], /Unpublish the product/i);
      await root.query("update public.products set status='draft' where id='mode-switch-alloc'");
      await expectErrorInTx('catalog', 'mode switch blocked by active deducted allocation after unpublish',
        "select public.set_product_inventory_mode('mode-switch-alloc', 'variant')", [], /Active order stock allocations/i);
      await act('authenticated', CLAIMS.staff);
      await root.query("update public.order_drafts set status='cancelled' where id=$1::uuid", [allocOrderId]);
      const stockAfterCancel = await scalar("select quantity from public.inventory where product_id='mode-switch-alloc' and variant_id is null");
      const allocState = await scalar("select allocation_state from public.order_stock_allocations where order_id=$1::uuid", [allocOrderId]);
      check('catalog', 'cancelling releases allocation and restores stock', Number(stockAfterCancel) === 2 && allocState === 'released', JSON.stringify({ stockAfterCancel, allocState }));
      await act('authenticated', CLAIMS.admin);
      const zero = parseMaybe(await scalar("select public.inventory_set_stock('mode-switch-alloc', null, 0, 'Zero before mode switch', 'adjustment')"));
      const res = parseMaybe(await scalar("select public.set_product_inventory_mode('mode-switch-alloc', 'variant')"));
      const mode = await scalar("select inventory_tracking_mode from public.products where id='mode-switch-alloc'");
      check('catalog', 'mode switch succeeds after cancellation releases allocation and stock zero', zero.ok === true && res.ok === true && res.changed === true && mode === 'variant', JSON.stringify({ zero, res, mode }));
    });

    // ------------------------------------------------------------------
    // Phase E: order + bundle integration
    // ------------------------------------------------------------------
    const readback = await import(pathToFileURL(path.join(ROOT, 'src/lib/orderReadback.mjs')).href);
    log('order', '--- Actual frontend payload id compatibility (critical path) ---');
    // 1) Exact app shape: orders.ts saveOrderDraft sets id `order-${Date.now()}`; submissions.ts sends id: order.id ?? uuid().
    const localOrderId = `order-${Date.now()}`;
    const bugRow = guestOrderRow({
      id: localOrderId,
      reference_code: 'PN-26-7000',
      lines: [{ product_id: 'product-a', key: 'product-a||{}', quantity: 1, options: {} }],
      status: 'sent_whatsapp',
    });
    delete bugRow.price_snapshot;
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      try {
        await insertGuestOrder(bugRow);
        log('order', 'FAIL guest order payload with local non-UUID id succeeded unexpectedly');
        throw new Error('Expected UUID cast failure');
      } catch (error) {
        if (/Expected UUID cast failure/.test(error.message)) throw error;
        const ok = /invalid input syntax for type uuid/i.test(error.message);
        const message = `FAIL (confirmed app defect) guest order with id '${localOrderId}' rejected by order_drafts.id uuid: ${error.message}`;
        log('order', message);
        knownFailures.push(message);
        if (!ok) throw error;
      }
    });
    // 2) Follow-up exact app shape: commerce.ts requestFollowUp sets id `follow-${Date.now()}`.
    const localFollowId = `follow-${Date.now()}`;
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      try {
        await root.query("insert into public.follow_up_requests (id, name, phone, channel, consent, reference_code) values ($1::uuid, 'Synthetic Follow Up', '+966551234567', 'whatsapp', true, 'PN-26-6001')", [localFollowId]);
        log('order', 'FAIL follow-up payload with local non-UUID id succeeded unexpectedly');
        throw new Error('Expected UUID cast failure');
      } catch (error) {
        if (/Expected UUID cast failure/.test(error.message)) throw error;
        const ok = /invalid input syntax for type uuid/i.test(error.message);
        const message = `FAIL (confirmed app defect) follow-up with id '${localFollowId}' rejected by follow_up_requests.id uuid: ${error.message}`;
        log('order', message);
        knownFailures.push(message);
        if (!ok) throw error;
      }
    });
    // 3) Positive controls with valid UUID ids.
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const inquiryId = crypto.randomUUID();
      await root.query("insert into public.inquiries (id, name, phone, topic, message, status) values ($1::uuid, 'Synthetic Guest', '+966551234567', 'general', 'Synthetic inquiry', 'new')", [inquiryId]);
      const followId = crypto.randomUUID();
      await root.query("insert into public.follow_up_requests (id, name, phone, channel, consent, reference_code) values ($1::uuid, 'Synthetic Follow Up', '+966551234567', 'whatsapp', true, 'PN-26-6001')", [followId]);
      await resetActor();
      const inquiryCreated = await scalar("select count(*)::int from public.inquiries where id=$1::uuid", [inquiryId]);
      const followCreated = await scalar("select count(*)::int from public.follow_up_requests where id=$1::uuid", [followId]);
      log('order', `PASS positive control: valid UUID inquiry and follow-up inserts succeed as anon (inquiry=${inquiryCreated}, follow=${followCreated})`);
      if (inquiryCreated !== 1 || followCreated !== 1) throw new Error('positive control inserts failed');
    });

    log('order', '--- Canonical guest order, staff confirmation, idempotency, desk readback ---');
    const orderRef = 'PN-26-7001';
    const orderId = crypto.randomUUID();
    const canonical = guestOrderRow({
      id: orderId,
      reference_code: orderRef,
      lines: [{ product_id: 'product-a', key: 'product-a||{}', quantity: 2, options: {} }],
      status: 'sent_whatsapp',
    });
    delete canonical.price_snapshot;
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      await insertGuestOrder(canonical);
      log('order', 'PASS anon guest order with valid UUID id inserted (RLS + guard accepted actual payload shape)');
      // Customer cannot read back directly.
      const anonRead = await scalar("select count(*)::int from public.order_drafts where reference_code=$1", [orderRef]);
      check('order', 'anon cannot SELECT own order row (no public read policy)', Number(anonRead) === 0, `count=${anonRead}`);
      await resetActor();
      const row1 = await row('select * from public.order_drafts where id=$1::uuid', [orderId]);
      const lines1 = await root.query('select * from public.order_draft_lines where order_id=$1::uuid order by line_key', [orderId]);
      const alloc1 = await root.query('select * from public.order_stock_allocations where order_id=$1::uuid', [orderId]);
      check('order', 'server recomputed subtotal/delivery/total and froze price_snapshot',
        Number(row1.subtotal) === 200 && Number(row1.delivery_fee) === 25 && Number(row1.total) === 225 && Number(row1.discount_amount) === 0 && Array.isArray(row1.price_snapshot) && row1.price_snapshot.length === 1 && row1.price_snapshot[0].unitPrice === 100,
        JSON.stringify({ subtotal: row1.subtotal, delivery_fee: row1.delivery_fee, total: row1.total, snapshot: row1.price_snapshot }));
      check('order', 'order_draft_lines captured 1 line; no allocation before confirmation', lines1.rowCount === 1 && alloc1.rowCount === 0 && row1.items_json.lines[0].quantity === 2);
      check('order', 'stock not deducted before staff confirmation', Number(await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null")) === 20);
      // Staff retrieval + confirmation.
      await act('authenticated', CLAIMS.staff);
      const staffSees = await root.query('select id, status from public.order_drafts where reference_code=$1', [orderRef]);
      check('order', 'staff can retrieve guest order from desk', staffSees.rowCount === 1 && staffSees.rows[0].status === 'sent_whatsapp');
      const staffLines = await root.query('select count(*)::int as c from public.order_draft_lines where order_id=$1::uuid', [orderId]);
      check('order', 'staff can retrieve captured order lines', Number(staffLines.rows[0].c) === 1);
      await root.query("update public.order_drafts set status='confirmed', confirmed_at=now(), confirmed_by='staff@test', status_history=status_history || jsonb_build_array(jsonb_build_object('status','confirmed','by','staff@test','at',now()::text)) where id=$1::uuid", [orderId]);
      const row2 = await row('select * from public.order_drafts where id=$1::uuid', [orderId]);
      const stock2 = await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null");
      const alloc2 = await root.query('select quantity, allocation_state from public.order_stock_allocations where order_id=$1::uuid', [orderId]);
      const mov2 = await root.query("select * from public.stock_movements where order_id=$1::uuid order by created_at", [orderId]);
      check('order', 'confirmation deducts stock atomically once with allocation and movement',
        stock2 === 18 && alloc2.rowCount === 1 && alloc2.rows[0].quantity === 2 && alloc2.rows[0].allocation_state === 'deducted' && mov2.rowCount === 1 && mov2.rows[0].movement_type === 'order_confirmed' && mov2.rows[0].previous_quantity === 20 && mov2.rows[0].change_amount === -2 && mov2.rows[0].new_quantity === 18,
        JSON.stringify({ stock2, alloc2: alloc2.rows, mov2: mov2.rows }));
      check('order', 'status history recorded', Array.isArray(row2.status_history) && row2.status_history.length === 1 && row2.status_history[0].status === 'confirmed');
      // Idempotent confirmation: same status update, no second deduction.
      await root.query("update public.order_drafts set status='confirmed' where id=$1::uuid", [orderId]);
      const stock3 = await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null");
      const alloc3 = await root.query('select * from public.order_stock_allocations where order_id=$1::uuid', [orderId]);
      const mov3 = await root.query('select * from public.stock_movements where order_id=$1::uuid', [orderId]);
      check('order', 'repeating confirmed status is idempotent (no duplicate deduction)', Number(stock3) === 18 && alloc3.rowCount === 1 && mov3.rowCount === 1, JSON.stringify({ stock3, alloc: alloc3.rowCount, movements: mov3.rowCount }));
      // Frozen snapshot guard.
      await expectErrorInTx('order', 'staff cannot mutate total after creation', "update public.order_drafts set total=1 where id=$1::uuid", [orderId], /immutable after creation/i);
      await expectErrorInTx('order', 'staff cannot mutate promo/total fields after creation', "update public.order_drafts set promo_code='SAVE10', discount_amount=5 where id=$1::uuid", [orderId], /immutable after creation/i);
      // Invalid transition.
      await expectErrorInTx('order', 'invalid status jump confirmed->delivered rejected', "update public.order_drafts set status='delivered' where id=$1::uuid", [orderId], /Invalid order status transition/i);
      // Readback from real DB row.
      await resetActor();
      const rawRow = await row('select * from public.order_drafts where id=$1::uuid', [orderId]);
      const read = readback.orderRecordFromRow(rawRow);
      check('order', 'orderRecordFromRow reads actual DB row preserving reference, lines, totals, payment, history',
        read.reference === orderRef && read.lines.length === 1 && read.lines[0].productId === 'product-a' && read.lines[0].quantity === 2 && read.total === 225 && read.paymentStatus === 'unpaid' && read.status === 'confirmed' && read.events?.length === 1 && read.priceSnapshot?.length === 1,
        JSON.stringify({ reference: read.reference, lines: read.lines, total: read.total, status: read.status, events: read.events, snapshot: read.priceSnapshot?.length, payment: read.paymentStatus }));
      // Incomplete remote row cannot overwrite valid local info.
      const local = read;
      const incompleteRemote = { ...read, lines: [], priceSnapshot: [], bundleLines: undefined, promoCode: undefined, discountAmount: 0, promoPercent: 0, eligibleSubtotal: 0 };
      const merged = readback.mergeOrderRecords([local], [incompleteRemote]);
      check('order', 'incomplete remote row does not erase valid local lines/snapshot/promo',
        merged.length === 1 && merged[0].lines.length === 1 && merged[0].priceSnapshot.length === 1,
        JSON.stringify({ lines: merged[0].lines?.length, snapshot: merged[0].priceSnapshot?.length }));
    });

    log('order', '--- Cancellation and stock restoration ---');
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const cancelId = crypto.randomUUID();
      const cancelRow = guestOrderRow({
        id: cancelId,
        reference_code: 'PN-26-7010',
        lines: [{ product_id: 'product-b', key: 'product-b||{}', quantity: 3, options: {} }],
      });
      delete cancelRow.price_snapshot;
      await insertGuestOrder(cancelRow);
      await act('authenticated', CLAIMS.staff);
      await root.query("update public.order_drafts set status='confirmed', confirmed_at=now(), confirmed_by='staff@test' where id=$1::uuid", [cancelId]);
      const afterConfirm = await scalar("select quantity from public.inventory where product_id='product-b' and variant_id is null");
      await root.query("update public.order_drafts set status='cancelled' where id=$1::uuid", [cancelId]);
      const afterCancel = await scalar("select quantity from public.inventory where product_id='product-b' and variant_id is null");
      const alloc = await row('select allocation_state, released_at from public.order_stock_allocations where order_id=$1::uuid', [cancelId]);
      const movs = await root.query('select movement_type, change_amount from public.stock_movements where order_id=$1::uuid order by created_at', [cancelId]);
      await root.query("update public.order_drafts set status='cancelled' where id=$1::uuid", [cancelId]);
      const afterRepeat = await scalar("select quantity from public.inventory where product_id='product-b' and variant_id is null");
      const movCount = await scalar('select count(*)::int from public.stock_movements where order_id=$1::uuid', [cancelId]);
      check('order', 'confirm then cancel restores stock exactly once',
        afterConfirm === 7 && afterCancel === 10 && alloc.allocation_state === 'released' && alloc.released_at !== null && movs.rowCount === 2 && movs.rows[0].movement_type === 'order_confirmed' && movs.rows[1].movement_type === 'order_cancelled' && afterRepeat === 10 && Number(movCount) === 2,
        JSON.stringify({ afterConfirm, afterCancel, alloc, movs: movs.rows, afterRepeat, movCount }));
    });

    log('order', '--- Delivery/pickup, promo, duplicate reference, variant options ---');
    // Pickup order
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const pickupId = crypto.randomUUID();
      const pickupRow = guestOrderRow({
        id: pickupId,
        reference_code: 'PN-26-7011',
        lines: [{ product_id: 'product-a', key: 'product-a||{}', quantity: 1, options: {} }],
        fulfilment_method: 'pickup',
        pickup_showroom: 'PawNest Showroom',
        pickup_date: '2026-12-21',
        pickup_time: '16:30',
        delivery_city: null,
        delivery_area: null,
        delivery_address: null,
      });
      delete pickupRow.price_snapshot;
      await insertGuestOrder(pickupRow);
      await resetActor();
      const r = await row('select * from public.order_drafts where id=$1::uuid', [pickupId]);
      check('order', 'pickup order preserves pickup data and ignores delivery fee',
        r.fulfilment_method === 'pickup' && r.pickup_showroom === 'PawNest Showroom' && r.pickup_time === '16:30' && r.pickup_date !== null && Number(r.delivery_fee) === 0 && Number(r.total) === 100 && r.delivery_city === null && r.delivery_address === null,
        JSON.stringify({ fulfilment: r.fulfilment_method, showroom: r.pickup_showroom, pickup_date: r.pickup_date, pickup_time: r.pickup_time, fee: r.delivery_fee, total: r.total, delivery_address: r.delivery_address }));
    });
    // Promo order
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const ref = 'PN-26-7012';
      const phone = '+966551234567';
      const lines = [{ product_id: 'product-a', quantity: 2, is_bundle: false }];
      const reserve = parseMaybe(await scalar("select public.promo_reserve('SAVE10', $1, $2::jsonb, $3)::text", [ref, JSON.stringify(lines), phone]));
      check('order', 'promo_reserve reserves campaign use', reserve.valid === true && Number(reserve.discount) === 20 && reserve.release_token, JSON.stringify(reserve));
      const promoId = crypto.randomUUID();
      const promoRow = guestOrderRow({
        id: promoId,
        reference_code: ref,
        lines: [{ product_id: 'product-a', key: 'product-a||{}', quantity: 2, options: {} }],
        promo_code: 'SAVE10',
        discount_amount: 0,
        promo_percent: 0,
        eligible_subtotal: 0,
      });
      delete promoRow.price_snapshot;
      await insertGuestOrder(promoRow);
      await resetActor();
      const r = await row('select * from public.order_drafts where id=$1::uuid', [promoId]);
      check('order', 'server-authoritative promo recomputes frozen discount/percent/eligible/total',
        r.promo_code === 'SAVE10' && Number(r.subtotal) === 200 && Number(r.discount_amount) === 20 && Number(r.promo_percent) === 10 && Number(r.eligible_subtotal) === 200 && Number(r.delivery_fee) === 25 && Number(r.total) === 205,
        JSON.stringify({ promo: r.promo_code, subtotal: r.subtotal, discount: r.discount_amount, percent: r.promo_percent, eligible: r.eligible_subtotal, fee: r.delivery_fee, total: r.total }));
      const read = readback.orderRecordFromRow(r);
      check('order', 'readback keeps promo fields and price snapshot', read.promoCode === 'SAVE10' && read.discountAmount === 20 && read.promoPercent === 10 && read.eligibleSubtotal === 200 && read.total === 205 && read.priceSnapshot.length === 1);
      // wrong token cannot release
      await act('anon', CLAIMS.anon);
      const wrong = await scalar('select public.promo_release($1, $2::uuid)', [ref, crypto.randomUUID()]);
      check('order', 'promo_release with wrong token returns false', wrong === false);
    });
    // Duplicate reference rejection
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const ref = 'PN-26-7014';
      const first = guestOrderRow({ id: crypto.randomUUID(), reference_code: ref, lines: [{ product_id: 'product-a', key: 'product-a||{}', quantity: 1, options: {} }] });
      delete first.price_snapshot;
      await insertGuestOrder(first);
      const second = guestOrderRow({ id: crypto.randomUUID(), reference_code: ref, lines: [{ product_id: 'product-a', key: 'product-a||{}', quantity: 1, options: {} }] });
      delete second.price_snapshot;
      await root.query('savepoint dup_sp');
      let dupError = null;
      try { await insertGuestOrder(second); } catch (error) { dupError = error; }
      await root.query('rollback to savepoint dup_sp');
      check('order', 'duplicate reference rejected with 23505 and reference_code message',
        dupError && dupError.code === '23505' && /reference_code/i.test(dupError.message), dupError ? `${dupError.code} ${dupError.message}` : 'no error');
    });
    // Variant/options order and stock deduction
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const variantOrderId = crypto.randomUUID();
      const variantRow = guestOrderRow({
        id: variantOrderId,
        reference_code: 'PN-26-7015',
        lines: [{
          product_id: 'product-variant',
          variant_id: '40000000-0000-4000-8000-000000000001',
          key: 'product-variant|40000000-0000-4000-8000-000000000001|{"size":"small"}',
          quantity: 1,
          options: { size: 'small' },
        }],
      });
      delete variantRow.price_snapshot;
      await insertGuestOrder(variantRow);
      await resetActor();
      const r = await row('select * from public.order_drafts where id=$1::uuid', [variantOrderId]);
      check('order', 'variant order line preserves variant/options/SKU/frozen price',
        r.price_snapshot.length === 1 && r.price_snapshot[0].variantId === '40000000-0000-4000-8000-000000000001' && r.price_snapshot[0].options?.size === 'small' && r.price_snapshot[0].sku === 'PROD-VAR-S' && r.price_snapshot[0].unitPrice === 80,
        JSON.stringify(r.price_snapshot));
      await act('authenticated', CLAIMS.staff);
      await root.query("update public.order_drafts set status='confirmed', confirmed_at=now(), confirmed_by='staff@test' where id=$1::uuid", [variantOrderId]);
      const stock = await scalar("select quantity from public.inventory where variant_id='40000000-0000-4000-8000-000000000001'");
      const alloc = await row('select variant_id, quantity, selected_options from public.order_stock_allocations where order_id=$1::uuid', [variantOrderId]);
      check('order', 'variant stock deducted once and allocation keeps variant/options',
        Number(stock) === 6 && alloc.variant_id === '40000000-0000-4000-8000-000000000001' && alloc.quantity === 1 && alloc.selected_options?.size === 'small',
        JSON.stringify({ stock, alloc }));
    });

    log('order', '--- Bundle parent and component lines, atomic stock, idempotency, cancel restore ---');
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const bundleOrderId = crypto.randomUUID();
      const bundleRow = guestOrderRow({
        id: bundleOrderId,
        reference_code: 'PN-26-7020',
        lines: [],
        bundleLines: [{ bundleId: 'royal-starter-bundle', quantity: 1 }],
        fulfilment_method: 'pickup',
        pickup_showroom: 'PawNest Showroom',
      });
      delete bundleRow.price_snapshot;
      await insertGuestOrder(bundleRow);
      await resetActor();
      const r = await row('select * from public.order_drafts where id=$1::uuid', [bundleOrderId]);
      const snap = r.price_snapshot;
      check('order', 'bundle insert creates parent and 2 component snapshot lines at configured price',
        Number(r.subtotal) === 120 && snap.length === 3 && snap.some((l) => l.lineType === 'bundle' && l.unitPrice === 120) && snap.filter((l) => l.lineType === 'bundle_component').length === 2 && snap.filter((l) => l.lineType === 'bundle_component').every((l) => l.unitPrice === 0),
        JSON.stringify(snap));
      const linesBefore = await root.query('select line_type, count(*)::int as c from public.order_draft_lines where order_id=$1::uuid group by line_type order by line_type', [bundleOrderId]);
      check('order', 'order_draft_lines contains bundle + 2 components', linesBefore.rowCount === 2 && linesBefore.rows.find((x) => x.line_type === 'bundle')?.c === 1 && linesBefore.rows.find((x) => x.line_type === 'bundle_component')?.c === 2, JSON.stringify(linesBefore.rows));
      await act('authenticated', CLAIMS.staff);
      await root.query("update public.order_drafts set status='confirmed', confirmed_at=now(), confirmed_by='staff@test' where id=$1::uuid", [bundleOrderId]);
      const cage = await scalar("select quantity from public.inventory where product_id='bundle-cage' and variant_id is null");
      const food = await scalar("select quantity from public.inventory where product_id='bundle-food' and variant_id is null");
      const allocs = await root.query("select product_id, quantity, allocation_state from public.order_stock_allocations where order_id=$1::uuid order by product_id", [bundleOrderId]);
      const movs = await root.query("select product_id, movement_type, change_amount from public.stock_movements where order_id=$1::uuid order by product_id", [bundleOrderId]);
      check('order', 'bundle confirmation deducts each component once; parent has no allocation',
        cage === 4 && food === 4 && allocs.rowCount === 2 && allocs.rows.every((a) => a.quantity === 1 && a.allocation_state === 'deducted' && a.product_id !== null) && movs.rowCount === 2 && movs.rows.every((m) => m.movement_type === 'order_confirmed' && m.change_amount === -1),
        JSON.stringify({ cage, food, allocs: allocs.rows, movs: movs.rows }));
      await root.query("update public.order_drafts set status='confirmed' where id=$1::uuid", [bundleOrderId]);
      const cage2 = await scalar("select quantity from public.inventory where product_id='bundle-cage' and variant_id is null");
      const movCount2 = await scalar('select count(*)::int from public.stock_movements where order_id=$1::uuid', [bundleOrderId]);
      check('order', 'bundle confirmation repeat is idempotent', cage2 === 4 && Number(movCount2) === 2);
      await root.query("update public.order_drafts set status='cancelled' where id=$1::uuid", [bundleOrderId]);
      const cage3 = await scalar("select quantity from public.inventory where product_id='bundle-cage' and variant_id is null");
      const food3 = await scalar("select quantity from public.inventory where product_id='bundle-food' and variant_id is null");
      const states = await root.query("select allocation_state from public.order_stock_allocations where order_id=$1::uuid", [bundleOrderId]);
      check('order', 'bundle cancellation restores component stock once', cage3 === 5 && food3 === 5 && states.rowCount === 2 && states.rows.every((s) => s.allocation_state === 'released'), JSON.stringify({ cage3, food3, states: states.rows }));
    });

    log('order', '--- Customer detail edit RPC cannot alter frozen fulfilment/money ---');
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const id = crypto.randomUUID();
      const rowIn = guestOrderRow({
        id,
        reference_code: 'PN-26-7030',
        lines: [{ product_id: 'product-a', key: 'product-a||{}', quantity: 1, options: {} }],
      });
      delete rowIn.price_snapshot;
      await insertGuestOrder(rowIn);
      const mismatch = await scalar("select public.update_order_details('PN-26-7030', '+966551234567', '{\"customer_name\":\"Changed\",\"fulfilment\":\"pickup\",\"pickup\":{\"showroom\":\"X\"},\"delivery\":null}'::jsonb)");
      check('order', 'update_order_details rejects fulfilment mismatch', mismatch === false, `result=${mismatch}`);
      const same = await scalar("select public.update_order_details('PN-26-7030', '+966551234567', '{\"customer_name\":\"Changed Name\",\"notes\":\"Updated\",\"fulfilment\":\"delivery\",\"delivery\":{\"city\":\"Al Hofuf\",\"area\":\"Al Ahsa\",\"address\":\"New address\"}}'::jsonb)");
      await resetActor();
      const r = await row('select customer_name, notes, fulfilment_method, total, items_json from public.order_drafts where id=$1::uuid', [id]);
      check('order', 'update_order_details updates only customer details and keeps totals/items frozen',
        same === true && r.customer_name === 'Changed Name' && r.notes === 'Updated' && Number(r.total) === 125 && Array.isArray(r.items_json.lines) && r.items_json.lines.length === 1,
        JSON.stringify({ same, name: r.customer_name, total: r.total }));
    });

    log('order', '--- Desk readback/merge preserved legacy tests covered; UI/browser not executed ---');
    log('order', `KNOWN FAILURES COUNT=${knownFailures.length}`);
    for (const failure of knownFailures) log('order', failure);

    // ------------------------------------------------------------------
    // Phase I: rollback, reapply, integrity, schema export
    // ------------------------------------------------------------------
    log('rollback', '--- Pre-rollback integrity snapshot ---');
    async function integrity() {
      const counts = {};
      for (const table of [...NEW_TABLES, 'order_drafts', 'inquiries', 'follow_up_requests', 'products', 'storefront_config', 'promo_codes', 'promo_redemptions', 'delivery_zones']) {
        counts[table] = Number(await scalar(`select count(*)::int from public.${table}`));
      }
      counts.stock = await root.query("select product_id, coalesce(variant_id::text,'') as variant_id, quantity from public.inventory order by product_id, variant_id nulls first");
      counts.rls = await scalar(`select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity and c.relname = any($1::text[])`, [NEW_TABLES]);
      return counts;
    }
    const beforeRollback = await integrity();
    const preHashes = Object.fromEntries(postDefs.rows.map((r) => [r.proname, crypto.createHash('sha256').update(r.def).digest('hex')]));
    await root.query(`create table if not exists public.__rollback_probe (id int)`);
    await root.query('drop table public.__rollback_probe');
    await root.query('begin');
    await root.query('create table public.__rollback_probe (id int); select 1/0;').catch(async (error) => {
      log('rollback', `PASS in-transaction failure rolls back: ${error.message}`);
      await root.query('rollback').catch(() => {});
    });
    try { await root.query('rollback'); } catch {}
    const probeExists = await scalar("select count(*)::int from information_schema.tables where table_schema='public' and table_name='__rollback_probe'");
    check('rollback', 'in-transaction migration failure leaves no probe table', Number(probeExists) === 0);

    // Export schema before rollback (full migration state).
    async function exportSchema() {
      const parts = ['-- PawNest disposable staging schema export (PostgreSQL 17.12)', `-- Generated: ${new Date().toISOString()}`, '-- NOT a pg_dump; reconstructed from catalogs for evidence.', ''];
      const tables = await root.query("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name");
      for (const t of tables.rows) {
        const cols = await root.query(`select column_name, data_type, udt_name, is_nullable, column_default, is_generated from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position`, [t.table_name]);
        parts.push(`-- TABLE public.${t.table_name} (RLS=${rlsSet.has(t.table_name) || rlsTables.rows.some((r) => r.relname === t.table_name)})`);
        parts.push(`CREATE TABLE public.${t.table_name} (`);
        parts.push(cols.rows.map((c) => `  ${c.column_name} ${c.data_type}${c.is_nullable === 'NO' ? ' NOT NULL' : ''}${c.column_default ? ` DEFAULT ${c.column_default}` : ''}`).join(',\n'));
        parts.push(');');
        const cons = await root.query(`select conname, pg_get_constraintdef(oid) as def from pg_constraint where conrelid = $1::regclass order by conname`, [`public.${t.table_name}`]);
        for (const c of cons.rows) parts.push(`ALTER TABLE public.${t.table_name} ADD CONSTRAINT ${c.conname} ${c.def};`);
        const idx = await root.query(`select indexname, indexdef from pg_indexes where schemaname='public' and tablename=$1 order by indexname`, [t.table_name]);
        for (const i of idx.rows) parts.push(`${i.indexdef};`);
        parts.push('');
      }
      const pols = await root.query("select tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies where schemaname='public' order by tablename, policyname");
      for (const p of pols.rows) {
        parts.push(`-- POLICY ${p.tablename}.${p.policyname} (${p.cmd}, permissive=${p.permissive}, roles=${p.roles}, using=${p.qual ?? '-'}, check=${p.with_check ?? '-'})`);
      }
      const trgs = await root.query("select c.relname as table_name, t.tgname, pg_get_triggerdef(t.oid) as def from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal order by c.relname, t.tgname");
      for (const t of trgs.rows) parts.push(`${t.def};`);
      parts.push('', '-- Function inventory (SHA-256 of pg_get_functiondef)');
      const funcs = await root.query("select p.proname, p.oid::regprocedure::text as signature, p.prosecdef, p.proconfig, md5(pg_get_functiondef(p.oid)) as md5, pg_get_functiondef(p.oid) as def from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' order by p.proname, p.oid::regprocedure::text");
      for (const f of funcs.rows) {
        parts.push(`-- FUNCTION ${f.signature} security_definer=${f.prosecdef} config=${JSON.stringify(f.proconfig)} md5=${f.md5}`);
      }
      return parts.join('\n') + '\n';
    }
    fs.writeFileSync(path.join(EVIDENCE, 'schema-export.sql'), await exportSchema());
    for (const [name, hash] of Object.entries(preHashes)) {
      const postDefRow = postDefs.rows.find((r) => r.proname === name);
      const preDefRow = JSON.parse(fs.readFileSync(path.join(EVIDENCE, 'replaced_functions_pre_migration_2.json'), 'utf8')).find((r) => r.proname === name);
      check('rollback', `captured pre/post definitions for ${name}`, Boolean(preDefRow?.def && postDefRow?.def) && preDefRow.def !== postDefRow.def, `post_hash=${hash}`);
    }

    log('rollback', '--- Applying rollback_to_pre_migration_2.sql ---');
    await runFile(root, path.join(EVIDENCE, 'rollback_to_pre_migration_2.sql'), 'rollback_to_pre_migration_2.sql', 'rollback');
    const trigAfter = await root.query("select tgname from pg_trigger where tgrelid='public.order_drafts'::regclass and not tgisinternal order by tgname");
    const trigNames = trigAfter.rows.map((r) => r.tgname);
    log('rollback', `order_drafts triggers after rollback: ${trigNames.join(', ')}`);
    check('rollback', 'Migration 2 lifecycle/snapshot/status/capture triggers removed by rollback',
      !trigNames.includes('order_drafts_capture_lines') && !trigNames.includes('order_drafts_stock_lifecycle') && !trigNames.includes('order_drafts_protect_snapshot') && !trigNames.includes('order_drafts_guard_status') && trigNames.includes('order_drafts_guard_promo'));
    const afterRollback = await integrity();
    check('rollback', 'rollback keeps all additive tables and row counts intact',
      JSON.stringify(afterRollback.counts ?? {}) !== '' && Object.keys(beforeRollback).filter((k) => k !== 'stock' && k !== 'rls').every((k) => beforeRollback[k] === afterRollback[k]) && beforeRollback.rls === afterRollback.rls && JSON.stringify(beforeRollback.stock.rows) === JSON.stringify(afterRollback.stock.rows),
      JSON.stringify({ beforeTables: beforeRollback.products, afterTables: afterRollback.products, rls: afterRollback.rls }));
    const afterDefs = await root.query(`
      select p.proname, pg_get_functiondef(p.oid) as def
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('product_unit_price','order_quote','promo_preview','guard_order_promo','update_order_details')
       order by p.proname
    `);
    const preRows = JSON.parse(fs.readFileSync(path.join(EVIDENCE, 'replaced_functions_pre_migration_2.json'), 'utf8'));
    check('rollback', 'rollback restores all 5 replaced function definitions exactly',
      afterDefs.rows.every((r) => r.def === preRows.find((p) => p.proname === r.proname)?.def));

    log('rollback', '--- Reapplying Migration 2 ---');
    await runFile(root, path.join(ROOT, 'supabase/migrations', '20261215091000_catalog_server_pricing_and_orders.sql'), '20261215091000_catalog_server_pricing_and_orders.sql (reapply)', 'rollback');
    const trigRe = await root.query("select tgname from pg_trigger where tgrelid='public.order_drafts'::regclass and not tgisinternal order by tgname");
    const trigNamesRe = trigRe.rows.map((r) => r.tgname);
    check('rollback', 'reapply restores all 5 order triggers',
      ['order_drafts_capture_lines', 'order_drafts_stock_lifecycle', 'order_drafts_protect_snapshot', 'order_drafts_guard_status', 'order_drafts_guard_promo'].every((t) => trigNamesRe.includes(t)), trigNamesRe.join(','));
    const reDefs = await root.query(`
      select p.proname, pg_get_functiondef(p.oid) as def
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('product_unit_price','order_quote','promo_preview','guard_order_promo','update_order_details')
       order by p.proname
    `);
    check('rollback', 'reapply restores Migration 2 function definitions exactly',
      reDefs.rows.every((r) => crypto.createHash('sha256').update(r.def).digest('hex') === preHashes[r.proname]));
    const afterReapply = await integrity();
    check('rollback', 'data counts and stock ledger unchanged after rollback/reapply',
      Object.keys(beforeRollback).filter((k) => k !== 'stock' && k !== 'rls').every((k) => beforeRollback[k] === afterReapply[k]) && beforeRollback.rls === afterReapply.rls && JSON.stringify(beforeRollback.stock.rows) === JSON.stringify(afterReapply.stock.rows));
    log('rollback', `Integrity row counts: ${JSON.stringify(Object.fromEntries(Object.entries(afterReapply).filter(([k]) => k !== 'stock' && k !== 'rls')))}`);
    log('rollback', `RLS-enabled new tables after reapply: ${afterReapply.rls}/11`);
    // Smoke test after reapply.
    await withTx(async () => {
      await act('anon', CLAIMS.anon);
      const id = crypto.randomUUID();
      const r = guestOrderRow({
        id,
        reference_code: 'PN-26-7099',
        lines: [{ product_id: 'product-a', key: 'product-a||{}', quantity: 1, options: {} }],
      });
      delete r.price_snapshot;
      await insertGuestOrder(r);
      await act('authenticated', CLAIMS.staff);
      const before = await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null");
      await root.query("update public.order_drafts set status='confirmed', confirmed_at=now(), confirmed_by='staff@test' where id=$1::uuid", [id]);
      const after = await scalar("select quantity from public.inventory where product_id='product-a' and variant_id is null");
      check('rollback', 'post-reapply smoke: guest order + confirmation deducts stock once', Number(after) === Number(before) - 1, `before=${before} after=${after}`);
    });
    fs.writeFileSync(path.join(EVIDENCE, 'schema-export.sql'), await exportSchema());
    log('rollback', 'Updated schema-export.sql after rollback/reapply and integrity checks.');
    log('rollback', 'NOTE: Migration 1 is additive and was NOT rolled back (tables/RLS/storage policies remain).');
    log('rollback', 'NOTE: rolling back Migration 2 after real order use requires forward-fix/care; rollback drops lifecycle triggers and is only safe before using new order/stock contract.');
    log('rollback', `KNOWN CRITICAL APP FAILURES: ${knownFailures.length}`);
    for (const f of knownFailures) log('rollback', f);
  } catch (error) {
    log('migration', `RUNNER ABORTED: ${error.stack || error.message}`);
    console.error(error);
    process.exitCode = 1;
  } finally {
    writeLogs();
    try { await root?.end(); } catch {}
    try { await pg.stop(); } catch {}
    fs.rmSync(path.join(ROOT, '.staging-data-1.2'), { recursive: true, force: true });
  }
}

main();
