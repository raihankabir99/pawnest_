import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');

const MIGRATION = 'supabase/migrations/20261220090000_delivery_zone_management.sql';

test('delivery zone migration is additive, backfills verified copy and keeps historical fees', () => {
  const sql = read(MIGRATION);
  assert.match(sql, /add column if not exists name_en text/);
  assert.match(sql, /add column if not exists name_ar text/);
  assert.match(sql, /add column if not exists eta_en text/);
  assert.match(sql, /add column if not exists eta_ar text/);
  assert.match(sql, /add column if not exists sort_order integer not null default 0/);
  assert.match(sql, /Al Ahsa & Al Hofuf/);
  assert.match(sql, /الأحساء والهفوف/);
  assert.match(sql, /Same-day delivery/);
  assert.match(sql, /توصيل في اليوم نفسه/);
  assert.match(sql, /Eastern Province \(Dammam, Khobar, Jubail\)/);
  assert.match(sql, /المنطقة الشرقية \(الدمام، الخبر، الجبيل\)/);
  assert.match(sql, /Riyadh & Qassim/);
  assert.match(sql, /الرياض والقصيم/);
  assert.match(sql, /Jeddah, Makkah & Madinah/);
  assert.match(sql, /جدة ومكة والمدينة/);
  assert.match(sql, /where id = 'al-ahsa'/);
  assert.match(sql, /where id = 'eastern'/);
  assert.match(sql, /where id = 'riyadh'/);
  assert.match(sql, /where id = 'jeddah'/);
  assert.doesNotMatch(sql, /\bset\s+[^;]*\bfee\s*=/i);
  assert.doesNotMatch(sql, /\bset\s+[^;]*\bfree_over\s*=/i);
  assert.doesNotMatch(sql, /create table/i);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /delivery_zones_touch\s*;/i);
  assert.match(sql, /existing trigger delivery_zones_touch is intentionally preserved/i);
});

test('delivery zone RLS and grants match the admin-only security model', () => {
  const sql = read(MIGRATION);
  assert.match(sql, /using \(active or public\.is_staff\(\)\)/);
  assert.match(sql, /create policy delivery_zones_admin_insert[\s\S]*?for insert to authenticated[\s\S]*?with check \(public\.is_admin\(\)\)/);
  assert.match(sql, /create policy delivery_zones_admin_update[\s\S]*?for update to authenticated[\s\S]*?using \(public\.is_admin\(\)\)[\s\S]*?with check \(public\.is_admin\(\)\)/);
  assert.doesNotMatch(sql, /create policy delivery_zones_admin_delete/);
  assert.doesNotMatch(sql, /for delete to authenticated[\s\S]*?delivery_zones/i);
  assert.match(sql, /revoke all on table public\.delivery_zones from public, anon, authenticated/);
  assert.match(sql, /grant select on table public\.delivery_zones to anon, authenticated/);
  assert.match(sql, /grant insert, update on table public\.delivery_zones to authenticated/);
  assert.doesNotMatch(sql, /grant[^;]*(delete|truncate)[^;]*delivery_zones/i);
  assert.match(sql, /guard_delivery_zone_last_active/);
  assert.match(sql, /At least one delivery zone must stay active/);
});

test('order_quote keeps its signature and rejects delivery without an active zone', () => {
  const sql = read(MIGRATION);
  assert.match(sql, /create or replace function public\.order_quote\(\s*p_lines jsonb,\s*p_zone text default null,\s*p_fulfilment text default 'delivery',\s*p_code text default null\s*\)/);
  assert.match(sql, /missing_delivery_zone/);
  assert.match(sql, /unknown_delivery_zone/);
  assert.match(sql, /from public\.delivery_zones z\s+where z\.id = btrim\(p_zone\)\s+and z\.active/);
  assert.match(sql, /if v_fulfilment <> 'pickup' then/);
  assert.match(sql, /grant execute on function public\.order_quote\(jsonb, text, text, text\) to anon, authenticated/);
  assert.match(sql, /delivery_zones_touch/);
  assert.match(sql, /delivery_zones_guard_last_active/);
});

test('Admin navigation exposes delivery zones to the owner only', () => {
  const roles = read('src/lib/roles.mjs');
  const admin = read('src/pages/Admin.tsx');
  const nav = read('src/components/admin/AdminNav.tsx');
  assert.match(roles, /export function canManageDeliveryZones\(role\)/);
  assert.match(roles, /const ADMIN_TABS = \[[\s\S]*?'delivery'/);
  assert.match(roles, /const STAFF_TABS = \['desk', 'orders'\]/);
  assert.match(nav, /id: 'delivery'[\s\S]*?ownerOnly: true/);
  assert.match(admin, /section === 'delivery' && isOwner[\s\S]*?<DeliveryZonesPanel \/>/);
  assert.match(admin, /pullDeliveryZones\(\)/);
});

test('Delivery Zones panel writes live only, confirms deactivation and never deletes', () => {
  const panel = read('src/components/admin/DeliveryZonesPanel.tsx');
  assert.match(panel, /saveDeliveryZone/);
  assert.match(panel, /setDeliveryZoneActive/);
  assert.match(panel, /useDeliveryZoneState/);
  assert.match(panel, /ConfirmDialog/);
  assert.match(panel, /isLastActiveZone/);
  assert.match(panel, /at least one delivery zone must stay active/i);
  assert.match(panel, /Existing orders keep their saved zone, fee and total/);
  assert.match(panel, /hasMissingArabic/);
  assert.match(panel, /Arabic storefront shows English fallback/);
  assert.match(panel, /Showing saved zones on this device/);
  assert.match(panel, /Showing offline fallback zones/);
  assert.doesNotMatch(panel, /\.delete\(/);
  assert.doesNotMatch(panel, /deleteDeliveryZone/);
});

test('the shared delivery zone layer caches only as fallback and writes with admin session', () => {
  const lib = read('src/lib/deliveryZones.ts');
  assert.match(lib, /from\('delivery_zones'\)/);
  assert.match(lib, /\.order\('sort_order'/);
  assert.match(lib, /source: 'cache'/);
  assert.match(lib, /source: 'fallback'/);
  assert.match(lib, /source: 'live'/);
  assert.match(lib, /supabase\.auth\.getSession\(\)/);
  assert.match(lib, /\.update\(row\)/);
  assert.match(lib, /if \(isNew\)/);
  assert.match(lib, /\.insert\(\{ id: zone\.id, \.\.\.row \}\)/);
  assert.match(lib, /isLastActiveZone/);
  assert.doesNotMatch(lib, /SERVICE_ROLE|serviceRoleKey/);
  assert.doesNotMatch(lib, /\.delete\(/);
});

test('Cart uses live zones, shows cache/fallback status and blocks delivery without a fresh quote', () => {
  const cart = read('src/pages/Cart.tsx');
  assert.doesNotMatch(cart, /from '\.\.\/data\/content'/);
  assert.match(cart, /useDeliveryZoneState/);
  assert.match(cart, /activeDeliveryZones/);
  assert.match(cart, /deliveryZoneText/);
  assert.match(cart, /Showing saved delivery zones/);
  assert.match(cart, /Showing offline fallback delivery zones/);
  assert.match(cart, /const quoteDecision = decideQuote\(quote, \{ hasLines: promoSendLines\.length > 0 \}\);/);
  assert.match(cart, /if \(!quoteDecision\.ok\)/);
  assert.doesNotMatch(cart, /if \(!isPickup && !serverNumbers\)/);
  assert.match(cart, /This delivery zone is not available for delivery right now/);
  assert.match(cart, /The shop could not confirm the delivery fee and total/);
  assert.match(cart, /deliveryFee: finalDeliveryFee/);
  assert.match(cart, /subtotal: finalSubtotal/);
  assert.match(cart, /total: finalTotal/);
  assert.match(cart, /handedOffMessage/);
  assert.match(cart, /const quote = await quoteOrder\(/);
  assert.ok(cart.indexOf('const quote = await quoteOrder(') < cart.indexOf('const reserved = await reservePromo('));
  assert.match(cart, /zoneId: isPickup \? PICKUP_ZONE_ID : \(zone\?\.id \?\? ''\)/);
});

test('Visit section uses shared live zones and labels cache or fallback data', () => {
  const visit = read('src/components/home/VisitConcierge.tsx');
  assert.doesNotMatch(visit, /deliveryZonesFromSettings/);
  assert.match(visit, /useDeliveryZoneState/);
  assert.match(visit, /activeDeliveryZones/);
  assert.match(visit, /deliveryZoneText\(zone\.name, lang\)/);
  assert.match(visit, /deliveryZoneText\(zone\.eta, lang\)/);
  assert.match(visit, /Showing saved delivery zones/);
  assert.match(visit, /Showing offline fallback delivery zones/);
});

test('store settings no longer own zones and keep unknown legacy JSON keys', () => {
  const settings = read('src/lib/storeSettings.ts');
  const panel = read('src/components/admin/StoreSettingsPanel.tsx');
  assert.match(settings, /extractSettingsExtras/);
  assert.match(settings, /mergeSettingsPayload/);
  assert.doesNotMatch(settings, /deliveryZonesFromSettings/);
  assert.doesNotMatch(settings, /deliveryZones:/);
  assert.doesNotMatch(panel, /deliveryZones/);
  assert.doesNotMatch(panel, /Delivery zones and fees/);
  assert.match(panel, /Delivery zones are managed in Delivery zones/);
});
