import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { databaseBundleLines, databaseOrderLines } from './orderWorkflow.mjs';
import { calculateCartSummary } from './storeCart.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration1 = read('../../supabase/migrations/20261215090000_catalog_and_hybrid_inventory.sql');
const migration2 = read('../../supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql');
const plan = read('../../docs/pawnest-catalog-inventory-plan.md');
const submissions = read('./submissions.ts');
const cloud = read('./cloud.ts');
const cart = read('../pages/Cart.tsx');

const productIds = [
  'majlis-flight-aviary', 'ahsa-domed-salon-cage', 'riyadh-atrium-tower',
  'heritage-sandstone-table-cage', 'cold-pressed-grey-pellets', 'oasis-nut-fruit-blend',
  'golden-feathers-omega', 'hand-rearing-formula', 'vitality-seed-low-sunflower',
  'olive-wood-foraging-ladder', 'palm-rope-swing', 'brass-bell-leather-tassel',
  'acacia-foraging-wheel', 'grooming-beak-care-kit', 'oasis-mist-bath-station',
  'oasis-planted-nano-aquarium', 'silent-lily-filtration-kit', 'full-spectrum-aquarium-led',
  'sandstone-oak-tortoise-habitat', 'brass-uvb-basking-climate-set',
  'ceramic-tortoise-feeding-hide-set',
];

const categoryIds = [
  'rare-parrots', 'cages-habitats', 'food-nutrition', 'toys-enrichment',
  'care-grooming', 'aquarium-fish', 'tortoises', 'accessories',
];

test('canonical WhatsApp payload keeps product, variant, options, key, quantity and bundle lines', () => {
  const lines = databaseOrderLines([
    {
      productId: 'ahsa-domed-salon-cage',
      variantId: '00000000-0000-0000-0000-000000000001',
      key: 'ahsa-domed-salon-cage|size=small',
      quantity: 2,
      options: { size: 'small' },
    },
    { productId: 'cold-pressed-grey-pellets', quantity: 1 },
  ]);

  assert.deepEqual(lines[0], {
    product_id: 'ahsa-domed-salon-cage',
    variant_id: '00000000-0000-0000-0000-000000000001',
    key: 'ahsa-domed-salon-cage|size=small',
    quantity: 2,
    options: { size: 'small' },
  });
  assert.deepEqual(lines[1], {
    product_id: 'cold-pressed-grey-pellets',
    key: 'cold-pressed-grey-pellets',
    quantity: 1,
    options: {},
  });
  assert.deepEqual(databaseBundleLines([{ bundleId: 'royal-starter-bundle', quantity: 1 }]), [
    { bundleId: 'royal-starter-bundle', quantity: 1 },
  ]);
  assert.deepEqual(databaseBundleLines(undefined), []);
});

test('customer and staff inserts both send canonical lines and bundleLines', () => {
  assert.match(submissions, /lines:\s*databaseOrderLines\(order\.lines\)/);
  assert.match(submissions, /bundleLines:\s*databaseBundleLines\(order\.bundleLines \?\? \[\]\)/);
  assert.match(cloud, /lines:\s*databaseOrderLines\(order\.lines\)/);
  assert.match(cloud, /bundleLines:\s*databaseBundleLines\(order\.bundleLines \?\? \[\]\)/);
});

test('database guard accepts canonical snake_case and legacy camelCase line fields', () => {
  assert.ok(migration2.includes("v_line ->> 'product_id', v_line ->> 'productId'"));
  assert.ok(migration2.includes("v_line ->> 'variant_id', ''), nullif(v_line ->> 'variantId', '')"));
  assert.ok(migration2.includes("v_line -> 'options'"));
  assert.ok(migration2.includes("v_line ->> 'quantity'"));
});

test('Cart uses server subtotal and total without adding the bundle subtotal twice', () => {
  const handoff = read('./checkoutHandoff.mjs');
  assert.match(handoff, /subtotal:\s*quote\.productSubtotal/);
  assert.match(handoff, /total:\s*quote\.total/);
  assert.doesNotMatch(
    handoff,
    /quote\.(productSubtotal|subtotal)\s*\+\s*(quote\.)?bundleSubtotal|quote\.total\s*\+\s*(quote\.)?bundleSubtotal/,
  );
  assert.doesNotMatch(cart, /\?\?\s*cartSubtotal|\?\?\s*discountAmount/);

  const summary = calculateCartSummary(
    [{ productId: 'p1', quantity: 2 }],
    [{ bundleId: 'royal-starter-bundle', quantity: 1 }],
    [{ id: 'p1', price: 100 }],
    { id: 'royal-starter-bundle', price: 250 },
    (product) => product.price,
  );
  assert.equal(summary.cartItemsSubtotal, 200);
  assert.equal(summary.bundleSubtotal, 250);
  assert.equal(summary.cartSubtotal, 450);
});

test('promo discount is recalculated from server-resolved snapshot lines', () => {
  assert.ok(migration2.includes("where coalesce(e ->> 'lineType', 'product') = 'product'"));
  assert.ok(migration2.includes('public.promo_preview_core(v_redemption.promo_code, v_promo_lines, true)'));
  assert.ok(migration2.includes('new.discount_amount := least('));
  assert.ok(migration2.includes('public.promo_preview_core(p_code, p_lines, false)'));
});

test('bundle parent line is kept and components create allocations without parent stock lines', () => {
  assert.ok(migration1.includes("line_type in ('product', 'bundle_component', 'bundle')"));
  assert.ok(migration1.includes("line_type = 'bundle' and product_id is null and bundle_id is not null"));
  assert.ok(migration2.includes("'lineType', 'bundle'"));
  assert.ok(migration2.includes("'lineKey', 'bundle:' || (v_bundle_cfg ->> 'id')"));
  assert.ok(migration2.includes("'unitPrice', v_bundle_price"));
  assert.ok(migration2.includes("where order_id = p_order_id and line_type <> 'bundle'"));
  assert.ok(migration2.includes("select * from public.order_draft_lines\n     where order_id = p_order_id and line_type <> 'bundle'"));
});

test('historical price snapshot and fulfilment method are protected', () => {
  assert.ok(migration1.includes('order_draft_lines_immutable'));
  assert.ok(migration1.includes('Order line snapshots are immutable'));
  assert.ok(migration2.includes('new.fulfilment_method is distinct from old.fulfilment_method'));
  assert.ok(migration2.includes('and fulfilment_method = v_fulfilment'));
});

test('staff order writes use RPCs only and create RPC receives full fulfilment fields', () => {
  const functionStart = cloud.indexOf('export async function syncOrderRecord');
  const functionEnd = cloud.indexOf('const SYNCED_KEY', functionStart);
  assert.ok(functionStart > -1 && functionEnd > functionStart);
  const body = cloud.slice(functionStart, functionEnd);
  const updateBlock = body.slice(0, body.indexOf('// A desk-created row'));
  const createBlock = body.slice(body.indexOf('const insertRow:'), body.indexOf('const createRpc ='));
  assert.match(updateBlock, /staffOrderApplyRpc\(order, action\)/);
  assert.doesNotMatch(updateBlock, /\.from\(['"]order_drafts['"]\)\s*\.update/);
  assert.doesNotMatch(updateBlock, /orderFulfilmentColumns/);
  assert.match(createBlock, /\.\.\.orderStaffColumns\(order\)/);
  assert.match(createBlock, /\.\.\.orderFulfilmentColumns\(order\)/);
  assert.match(body, /staffOrderCreateRpc\(order, remoteId, insertRow\)/);
});

test('legitimate order status transitions stay available in the database', () => {
  for (const transition of [
    "old.status = 'draft' and new.status in ('sent_whatsapp', 'confirmed', 'cancelled')",
    "old.status = 'sent_whatsapp' and new.status in ('confirmed', 'cancelled')",
    "old.status = 'confirmed' and new.status in ('packed', 'cancelled')",
    "old.status = 'packed' and new.status in ('ready_for_pickup', 'shipped', 'cancelled')",
    "old.status = 'ready_for_pickup' and new.status in ('delivered', 'cancelled')",
    "old.status = 'shipped' and new.status in ('delivered', 'cancelled')",
  ]) {
    assert.ok(migration2.includes(transition), transition);
  }
});

test('pickup and delivery totals are server-calculated and fulfilment cannot switch after insert', () => {
  assert.ok(migration2.includes('and fulfilment_method = v_fulfilment'));
  assert.ok(migration2.includes('new.delivery_fee := case when new.subtotal < v_zone.free_over then v_zone.fee else 0 end'));
  assert.ok(migration2.includes('new.delivery_fee := 0'));
  assert.ok(migration2.includes("new.total := greatest(0, new.subtotal - new.discount_amount + new.delivery_fee)"));
  assert.ok(migration2.includes("if v_fulfilment <> 'pickup' then"));
});

test('stock confirmation and release lock the order and remain idempotent', () => {
  const fulfill = migration2.slice(migration2.indexOf('create or replace function public.fulfill_order_stock'), migration2.indexOf('create or replace function public.release_order_stock'));
  const release = migration2.slice(migration2.indexOf('create or replace function public.release_order_stock'), migration2.indexOf('create or replace function public.handle_order_stock_lifecycle'));
  assert.ok(fulfill.includes('from public.order_drafts where id = p_order_id for update'));
  assert.ok(fulfill.includes('if exists (select 1 from public.order_stock_allocations where order_id = p_order_id) then'));
  assert.ok(fulfill.includes('order by product_id, variant_id nulls first'));
  assert.ok(release.includes('from public.order_drafts where id = p_order_id for update'));
  assert.ok(release.includes("allocation_state = 'deducted'"));
});

test('combined stock validation aggregates normal and bundle lines by target', () => {
  assert.ok(migration2.includes("sum((e ->> 'quantity')::integer)::integer as requested"));
  assert.ok(migration2.includes("where coalesce(e ->> 'lineType', 'product') <> 'bundle'"));
  assert.ok(migration2.includes('and variant_id is not distinct from v_req.variant_id'));
  assert.ok(migration2.includes('v_available := 0;'));
  assert.ok(migration2.includes('v_comp_available := 0;'));
});

test('variant ownership and active option values are validated', () => {
  assert.ok(migration1.includes('Variant product cannot be changed'));
  assert.ok(migration1.includes('and (not new.active or (po.active and ov.active))'));
  assert.ok(migration1.includes('before insert or update of product_id, option_values, active on public.product_variants'));
  assert.ok(migration1.includes('guard_option_deactivation'));
  assert.ok(migration1.includes('guard_option_value_deactivation'));
});

test('staff cannot create opening stock movements and stock history is immutable', () => {
  assert.ok(migration1.includes("p_movement_type = 'opening' and not public.is_admin()"));
  assert.ok(migration1.includes('Owner role required for opening stock movements'));
  assert.ok(migration1.includes('stock_movements_immutable'));
  assert.ok(migration1.includes('grant select on public.stock_movements'));
  assert.ok(!/grant[^;]*\b(insert|update|delete)\b[^;]*on public\.stock_movements/i.test(migration1));
});

test('variant pricing has one unambiguous adjustment path', () => {
  assert.ok(migration2.includes('v_regular := v_product.regular_price + coalesce(v_variant.price_adjustment, 0);'));
  assert.ok(migration2.includes('v_regular := v_product.regular_price + v_adjust;'));
  assert.ok(!migration2.includes('v_product.regular_price + v_variant.price_adjustment + v_adjust'));
  assert.ok(migration1.includes('check (price is null or price_adjustment = 0)'));
});

test('import plan covers all products, categories, display separation, bundle inputs and rollback', () => {
  for (const id of productIds) assert.ok(plan.includes(id), `product ${id} missing from plan`);
  for (const id of categoryIds) assert.ok(plan.includes(id), `category ${id} missing from plan`);
  for (const heading of [
    'Homepage cards',
    'Shop filter tabs',
    'Royal Bundle configuration',
    'Opening stock',
    'All Arabic fields are missing',
    'Rollback and recovery plan',
    'WhatsApp order payload contract',
    'Admin confirmation',
  ]) {
    assert.ok(plan.includes(heading), `plan missing ${heading}`);
  }
});

test('prepared migrations do not add an online payment provider', () => {
  const forbidden = /\b(mada|apple pay|visa|mastercard|stc pay|tabby|tamara|payment link|qr payment|payment receipt)\b/i;
  assert.doesNotMatch(migration1, forbidden);
  assert.doesNotMatch(migration2, forbidden);
});

/* ------------------------------------------------------------------ *
 * Phase 1.1 blocker regressions
 * ------------------------------------------------------------------ */

const readback = read('./orderReadback.mjs');
const ordersSource = read('./orders.ts');

test('order readback keeps canonical/legacy lines, variant, options, key and price_snapshot', () => {
  assert.match(cloud, /import \{ orderRecordFromRow, parseOrderItems \} from '\.\/orderReadback\.mjs'/);
  assert.match(cloud, /export function linesFromItems\(items: unknown\)/);
  assert.match(cloud, /export function orderFromRow\(row: Row\): StoredOrder/);
  assert.match(readback, /nonEmptyText\(item\.product_id\) \?\? nonEmptyText\(item\.productId\)/);
  assert.match(readback, /nonEmptyText\(item\.variant_id\) \?\? nonEmptyText\(item\.variantId\)/);
  assert.match(readback, /priceSnapshotFrom\(row\.price_snapshot\)/);
  assert.match(readback, /discountAmount/);
  assert.match(readback, /promoPercent/);
  assert.match(readback, /eligibleSubtotal/);
  assert.match(ordersSource, /import \{ mergeOrderRecords \} from '\.\/orderReadback\.mjs'/);
  assert.match(ordersSource, /export function mergeCloudOrders\(remote: StoredOrder\[\]\): void \{\s*persist\(mergeOrderRecords\(snapshot\(\), remote\)\);/);
  assert.match(readback, /if \(!hasEntries\(remote\.lines\) && hasEntries\(existing\.lines\)\) merged\.lines = existing\.lines;/);
});

test('both bundle validation locations reject missing, non-array, empty and malformed productIds', () => {
  const quoteStart = migration2.indexOf('create or replace function public.order_quote');
  const quoteEnd = migration2.indexOf('create or replace function public.promo_preview_core');
  const quote = migration2.slice(quoteStart, quoteEnd);
  const guardStart = migration2.indexOf('create or replace function public.guard_order_promo');
  const guardEnd = migration2.indexOf('create or replace function public.protect_order_snapshot');
  const guard = migration2.slice(guardStart, guardEnd);

  for (const body of [quote, guard]) {
    assert.match(body, /not \(v_bundle(?:_cfg)? \? 'productIds'\)/);
    assert.match(body, /jsonb_typeof\(v_bundle(?:_cfg)? -> 'productIds'\) <> 'array'/);
    assert.match(body, /jsonb_array_length\(v_bundle(?:_cfg)? -> 'productIds'\) = 0/);
    assert.match(body, /jsonb_typeof\(v_comp_elem\) <> 'string'/);
    assert.match(body, /v_comp := btrim\(v_comp_elem #>> '\{\}'\);/);
    assert.match(body, /v_comp = ''/);
    assert.match(body, /public\.catalog_resolve_line\(v_comp, null, '\{\}'::jsonb\)/);
    assert.match(body, /coalesce\(v_comp_res ->> 'inventory_mode', ''\) <> 'product'/);
  }

  assert.match(quote, /bundle_component_invalid/);
  assert.match(quote, /bundle_component_duplicate/);
  assert.match(quote, /bundle_component_out_of_stock/);
  assert.match(quote, /from public\.inventory i\s+where i\.product_id = v_comp and i\.variant_id is null/);
  assert.match(quote, /if not v_bundle_valid then\s+continue;\s+end if;/);

  assert.match(guard, /Bundle component must be a product id string/);
  assert.match(guard, /Bundle components are not configured/);
  assert.match(guard, /Insufficient stock for bundle component/);
  assert.match(guard, /sum\(\(e ->> 'quantity'\)::integer\)::integer as requested/);
  assert.doesNotMatch(migration2, /jsonb_array_elements_text\(v_bundle(?:_cfg)? -> 'productIds'\)/);
});

test('active direct submission path preserves fulfilment, fees, promo, totals and refuses overwrite', () => {
  for (const field of [
    'fulfilment_method',
    'delivery_city',
    'delivery_area',
    'delivery_address',
    'pickup_showroom',
    'pickup_date',
    'pickup_time',
    'delivery_fee',
    'discount_amount',
    'promo_code',
    'promo_percent',
    'eligible_subtotal',
    'price_snapshot',
    'payment_status',
  ]) {
    assert.ok(submissions.includes(field), `submissions payload missing ${field}`);
  }
  assert.match(submissions, /error\.code === '23505'/);
  assert.match(submissions, /code: 'reference_taken'/);
  assert.doesNotMatch(submissions, /stock_sync|paw-nest-intake/);
  assert.match(submissions, /id:\s*recordDatabaseId\(order\)/);
  assert.match(submissions, /id:\s*recordDatabaseId\(followUp\)/);
  assert.match(submissions, /kind === 'order_draft'[\s\S]*?isReferenceConflict\(error\)/);
  // The intake endpoint is not the default transport for customer submissions.
  assert.match(submissions, /function endpointFor\(_kind: SubmissionKind\): string \| null \{\s*return config\.endpoint;/);
});
