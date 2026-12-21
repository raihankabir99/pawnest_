import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  imageExtension,
  isValidProductId,
  isValidSku,
  orderSizes,
  slugifyProductId,
  sortImageRows,
  uniqueGalleryItems,
  validateImageFile,
} from './catalogRules.mjs';
import { addLineToCart, lineKey, quoteLineUnitPrice } from './orderWorkflow.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');

test('catalog image validation matches the catalog-images bucket limits', () => {
  assert.deepEqual(ALLOWED_IMAGE_TYPES, ['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
  assert.equal(MAX_IMAGE_BYTES, 5 * 1024 * 1024);
  for (const type of ALLOWED_IMAGE_TYPES) {
    assert.equal(validateImageFile({ type, size: 1024 }).ok, true, type);
  }
  assert.equal(imageExtension('image/PNG'), 'png');
  assert.equal(validateImageFile({ type: 'image/gif', size: 100 }).ok, false);
  assert.equal(validateImageFile({ type: 'image/jpeg', size: 0 }).ok, false);
  assert.equal(validateImageFile({ type: 'image/jpeg', size: MAX_IMAGE_BYTES + 1 }).ok, false);
  assert.equal(validateImageFile({ type: 'image/webp', size: MAX_IMAGE_BYTES }).ok, true);
  assert.equal(validateImageFile(null).ok, false);
});

test('catalog ids and SKUs follow the database checks', () => {
  assert.equal(slugifyProductId('  Olive Wood Ladder!  '), 'olive-wood-ladder');
  assert.equal(isValidProductId('olive-wood-ladder'), true);
  assert.equal(isValidProductId('x'), false);
  assert.equal(isValidProductId('Bad_ID'), false);
  assert.equal(isValidSku('PN-LADDER-01'), true);
  assert.equal(isValidSku('a'), false);
  assert.equal(isValidSku('bad sku'), false);
});

test('Gallery tokens are unique by full URL and keep the first approved tile', () => {
  const items = uniqueGalleryItems([
    { product: { id: 'a' }, image: 'https://cdn.example/one.webp' },
    { product: { id: 'b' }, image: 'https://cdn.example/one.webp' },
    { product: { id: 'c' }, image: '  ' },
    { product: { id: 'd' }, image: 'https://cdn.example/two.webp' },
  ]);
  assert.deepEqual(items.map((item) => item.product.id), ['a', 'd']);
});

test('image rows sort primary first, then Admin order and creation time', () => {
  const rows = [
    { id: '3', is_primary: false, sort_order: 1, created_at: '2026-01-03' },
    { id: '1', is_primary: false, sort_order: 1, created_at: '2026-01-01' },
    { id: '2', is_primary: false, sort_order: 0, created_at: '2026-01-05' },
    { id: '0', is_primary: true, sort_order: 9, created_at: '2026-01-09' },
  ];
  assert.deepEqual(sortImageRows(rows).map((row) => row.id), ['0', '2', '1', '3']);
  assert.deepEqual(orderSizes(['large', 'small', 'large', 'x']), ['small', 'large']);
});

/* Variant stock is tied to one explicit variant, never to the product total. */
const variantProduct = {
  id: 'cage-40',
  sku: 'CAGE-40',
  name: { en: 'Cage 40', ar: 'قفص ٤٠' },
  category: 'cages-habitats',
  price: 400,
  images: ['a.webp'],
  shortDescription: { en: '' },
  description: { en: '' },
  specs: [],
  sizes: ['small', 'large'],
  rating: 0,
  reviewCount: 0,
  stock: 5,
  inventoryMode: 'variant',
  variants: [
    { id: 'v-small', sku: 'CAGE-40-S', optionValues: { size: 'small' }, priceAdjustment: 0, active: true, stock: 2 },
    { id: 'v-large', sku: 'CAGE-40-L', optionValues: { size: 'large' }, priceAdjustment: 50, active: true, stock: 0 },
  ],
};

test('variant cart lines require an in-stock variant and keep their own identity', () => {
  assert.equal(addLineToCart([], variantProduct, 1).added, false);
  assert.equal(addLineToCart([], variantProduct, 1, { size: 'large' }).added, false);

  const first = addLineToCart([], variantProduct, 1, { size: 'small' });
  assert.equal(first.added, true);
  assert.equal(first.cart.length, 1);
  assert.equal(first.cart[0].variantId, 'v-small');
  assert.deepEqual(first.cart[0].options, { size: 'small' });
  assert.equal(first.cart[0].key, lineKey(first.cart[0]));

  const repeated = addLineToCart(first.cart, variantProduct, 5, { size: 'small' });
  assert.equal(repeated.added, true);
  assert.equal(repeated.cart[0].quantity, 2, 'clamped to the variant stock');
});

test('product-level stock still adds without options and clamps to its own stock', () => {
  const product = {
    ...variantProduct,
    id: 'toy-1',
    category: 'toys-enrichment',
    sizes: undefined,
    stock: 3,
    inventoryMode: 'product',
    variants: undefined,
  };
  const result = addLineToCart([], product, 9);
  assert.equal(result.added, true);
  assert.equal(result.cart[0].quantity, 3);
  assert.equal(result.cart[0].variantId, undefined);
  assert.deepEqual(result.cart[0].options, undefined);
});

test('the Admin Product Manager is owner-only and uses RLS-backed writes', () => {
  const admin = read('src/pages/Admin.tsx');
  assert.match(admin, /section === 'products' && isOwner[\s\S]*?<ProductManager \/>/);
  const manager = read('src/components/admin/ProductManager.tsx');
  assert.match(manager, /fetchAdminCatalog/);
  assert.match(manager, /uploadProductImage/);
  assert.match(manager, /deleteProductImage/);
  assert.match(manager, /setGalleryVisibility/);
  assert.match(manager, /adjustStock/);
  assert.match(manager, /Show in Gallery/);
  assert.match(manager, /Gallery approval field not installed/);

  const lib = read('src/lib/productAdmin.ts');
  assert.match(lib, /storage\.from\('catalog-images'\)/);
  assert.match(lib, /rpc\('inventory_adjust_stock'/);
  assert.match(lib, /rpc\('set_product_inventory_mode'/);
  assert.match(lib, /update\(\{ status/);
  assert.match(lib, /delete\(\)\.eq\('product_id', id\)/);
  assert.doesNotMatch(lib, /user_metadata/);
  assert.doesNotMatch(lib, /SERVICE_ROLE|serviceRoleKey/);
});

test('public catalogue reads only active products and approved Gallery images', () => {
  const catalog = read('src/lib/catalog.ts');
  assert.match(catalog, /\.eq\('status', 'active'\)/);
  assert.match(catalog, /row\.status, 'active'\) === 'active'/);
  assert.match(catalog, /if \(!bool\(row\.visible_in_gallery\)\) continue/);
  assert.match(catalog, /uniqueGalleryItems\(galleryPool\)/);
  assert.match(catalog, /source: 'static'/);
  const gallery = read('src/pages/Gallery.tsx');
  assert.match(gallery, /source === 'supabase' \? gallery : buildGalleryItems\(products\)/);
  assert.match(gallery, /Approved Gallery images will appear here/);
  assert.match(catalog, /firstError/);
  assert.match(catalog, /products: \[\],[\s\S]*?source: 'supabase',[\s\S]*?fallbackReason: null,[\s\S]*?error: null/);
  assert.match(catalog, /fallbackReason: 'mapping'/);
  assert.match(catalog, /fallbackReason: 'error'/);
  const app = read('src/App.tsx');
  assert.doesNotMatch(app, /CatalogStatusNotice/, 'technical catalogue notices must not render on public pages');
  const manager = read('src/components/admin/ProductManager.tsx');
  assert.match(manager, /catalog\.error/, 'Admin can inspect public catalogue diagnostics');
  assert.match(manager, /refreshCatalog/, 'Admin can retry the public catalogue');
  assert.match(catalog, /addEventListener\('online'/, 'catalogue retries once when the browser reconnects');
});

test('variant and option forwarding reaches quote and promo RPC payloads', () => {
  const discounts = read('src/lib/productDiscounts.ts');
  assert.match(discounts, /variant_id: line\.variantId/);
  assert.match(discounts, /options: line\.options/);
  const promos = read('src/lib/promoCodes.ts');
  const variantIds = promos.match(/variant_id: line\.variantId/g) ?? [];
  assert.ok(variantIds.length >= 2, 'promo_preview and promo_reserve forward variant_id');
  const cart = read('src/pages/Cart.tsx');
  assert.match(cart, /variantId: line\.variantId/);
  assert.match(cart, /options: line\.options/);
  assert.match(cart, /inventoryMode === 'variant'/);
});

test('the Gallery migration is additive, hides existing images by default and prevents duplicates', () => {
  const sql = read('supabase/migrations/20261217090000_catalog_gallery_and_admin.sql');
  assert.match(sql, /add column if not exists visible_in_gallery boolean not null default false/i);
  assert.match(sql, /create unique index if not exists product_images_product_url_uidx/i);
  assert.match(sql, /create unique index if not exists product_images_storage_path_uidx/i);
  assert.match(sql, /where storage_path is not null/i);
  assert.doesNotMatch(sql, /set\s+visible_in_gallery\s*=\s*true/i);
  assert.doesNotMatch(sql, /update\s+public\.product_images/i);
  assert.doesNotMatch(sql, /create table/i);
});

test('store settings include owner-editable contact, social and SEO fields', () => {
  const settings = read('src/lib/storeSettings.ts');
  assert.match(settings, /socialLinks/);
  assert.match(settings, /seoTitle/);
  assert.match(settings, /seoDescription/);
  assert.doesNotMatch(settings, /deliveryZonesFromSettings/);
  assert.doesNotMatch(settings, /deliveryZones:/);
  const panel = read('src/components/admin/StoreSettingsPanel.tsx');
  assert.match(panel, /Social links/);
  assert.match(panel, /SEO title/);
  assert.doesNotMatch(panel, /deliveryZones/);
  const footer = read('src/components/layout/Footer.tsx');
  assert.match(footer, /useStoreSettings/);
  assert.match(footer, /settings\.openingHours/);
});

test('store settings load on storefront boot and drive public contact, hours and WhatsApp links', () => {
  const app = read('src/App.tsx');
  assert.match(app, /void pullStoreSettings\(\)/);
  const whatsapp = read('src/lib/whatsapp.ts');
  assert.match(whatsapp, /readStoreSettings\(\)\.whatsapp/);
  const contact = read('src/pages/Contact.tsx');
  assert.match(contact, /useStoreSettings\(\)/);
  assert.match(contact, /settings\.address/);
  assert.match(contact, /settings\.openingHours/);
  assert.match(contact, /settings\.phone/);
  assert.match(contact, /settings\.email/);
  const visit = read('src/components/home/VisitConcierge.tsx');
  assert.doesNotMatch(visit, /deliveryZonesFromSettings/);
  assert.match(visit, /useDeliveryZoneState/);
  assert.match(visit, /activeDeliveryZones/);
  assert.match(visit, /settings\.address/);
  assert.match(visit, /settings\.openingHours/);
  assert.match(app, /void pullDeliveryZones\(\)/);
  const navbar = read('src/components/layout/Navbar.tsx');
  assert.match(navbar, /useStoreSettings/);
  assert.match(navbar, /brandName/);
});

test('variant quote line prices stay separate for two sizes of one product', () => {
  const lines = [
    { productId: 'cage-40', variantId: 'v-small', options: { size: 'small' }, unitPrice: 400, lineKey: 'a' },
    { productId: 'cage-40', variantId: 'v-large', options: { size: 'large' }, unitPrice: 450, lineKey: 'b' },
  ];
  assert.equal(quoteLineUnitPrice(lines, { productId: 'cage-40', variantId: 'v-large', options: { size: 'large' } }), 450);
  assert.equal(quoteLineUnitPrice(lines, { productId: 'cage-40', options: { size: 'small' } }), 400);
  assert.equal(quoteLineUnitPrice(lines, { productId: 'other' }), undefined);

  const optionLines = [
    { productId: 'perch', variantId: null, options: { size: 'small' }, unitPrice: 100, lineKey: 'c' },
    { productId: 'perch', variantId: null, options: { size: 'large' }, unitPrice: 120, lineKey: 'd' },
  ];
  assert.equal(quoteLineUnitPrice(optionLines, { productId: 'perch', options: { size: 'large' } }), 120);

  const discounts = read('src/lib/productDiscounts.ts');
  assert.match(discounts, /lines: ServerQuoteLine\[\]/);
  assert.match(discounts, /unitPrice: Number\(row\.unit_price\)/);
  const cart = read('src/pages/Cart.tsx');
  assert.match(cart, /quoteLineUnitPrice\(serverNumbers\.lines, line\)/);
  // The final WhatsApp message reads the saved authoritative snapshot, not a
  // second local price lookup.
  assert.match(cart, /messageInputFromAuthoritativeOrder\(finalOrder/);
  const snapshot = read('src/lib/orderSnapshot.mjs');
  assert.match(snapshot, /unitPrice: money\(entry\.unitPrice \?\? entry\.unit_price\)/);
  assert.doesNotMatch(cart, /serverNumbers\?\.unitPrices\[product\.id\]/);
});

test('stock RPCs and the Product Manager both restrict stock changes to Admin', () => {
  const sql = read('supabase/migrations/20261217091000_admin_only_stock_functions.sql');
  const adminChecks = sql.match(/if auth\.uid\(\) is null or not public\.is_admin\(\) then/g) ?? [];
  assert.equal(adminChecks.length, 4, 'all four stock RPCs require Admin');
  assert.doesNotMatch(sql, /not public\.is_staff\(\)/);
  for (const fn of ['inventory_adjust_stock', 'inventory_set_stock', 'inventory_set_low_stock_threshold', 'inventory_bulk_adjust']) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn}`));
  }
  assert.match(sql, /PawNest · Restrict catalogue stock adjustment functions to the Admin role/);
  const admin = read('src/pages/Admin.tsx');
  assert.match(admin, /section === 'products' && isOwner[\s\S]*?<ProductManager \/>/);
  const manager = read('src/components/admin/ProductManager.tsx');
  assert.match(manager, /adjustStock/);
  const lib = read('src/lib/productAdmin.ts');
  assert.match(lib, /rpc\('inventory_adjust_stock'/);
});

test('image cleanup checks shared Storage references before deleting a file', () => {
  const lib = read('src/lib/productAdmin.ts');
  assert.match(lib, /async function storagePathStillReferenced/);
  assert.match(lib, /\.from\('product_images'\)[\s\S]*?\.eq\('storage_path', path\)/);
  const references = lib.match(/await storagePathStillReferenced\(/g) ?? [];
  assert.ok(references.length >= 3, 'product delete, image delete and image replace all check references');
  assert.match(lib, /still used by another product and was kept/);
  assert.match(lib, /Could not verify whether the image file is shared/);
});

test('prototype copy and payment placeholders are removed from public text', () => {
  const en = read('src/i18n/translations.ts');
  const ar = read('src/i18n/ar.ts');
  assert.doesNotMatch(en, /prototype|visual placement|visual placeholder/i);
  assert.doesNotMatch(ar, /نموذج تجريبي|عناصر توضيحية/);
  assert.match(en, /Payment is arranged via WhatsApp or in the showroom/);
  assert.match(ar, /يُرتّب الدفع عبر واتساب أو في المعرض/);
  const footer = read('src/components/layout/Footer.tsx');
  assert.doesNotMatch(footer, /PAYMENTS|Apple Pay|Mastercard|VISA/);
});
