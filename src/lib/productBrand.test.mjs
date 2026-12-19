import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { normaliseProductBrand } from './catalogRules.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');

test('optional product brand trims whitespace, keeps spelling and clears to null', () => {
  assert.equal(normaliseProductBrand('  Versele-Laga  '), 'Versele-Laga');
  assert.equal(normaliseProductBrand('PawNest Select'), 'PawNest Select');
  assert.equal(normaliseProductBrand('علامة تجارية'), 'علامة تجارية');
  assert.equal(normaliseProductBrand('   '), null);
  assert.equal(normaliseProductBrand(''), null);
  assert.equal(normaliseProductBrand(null), null);
  assert.equal(normaliseProductBrand(undefined), null);
});

test('Admin product create and edit keep an optional, trimmed brand field', () => {
  const manager = read('src/components/admin/ProductManager.tsx');
  assert.match(manager, /brand: '',/);
  assert.match(manager, /brand: product\.brand \?\? '',/);
  assert.match(manager, /Brand Name \(Optional\)/);
  assert.match(manager, /العلامة التجارية \(اختياري\)/);
  assert.match(manager, /maxLength=\{120\}/);
  assert.match(manager, /<input[\s\S]*?value=\{form\.brand\}[\s\S]*?onChange=\{\(event\) => setForm\(\{ \.\.\.form, brand: event\.target\.value \}\)\}/);

  const admin = read('src/lib/productAdmin.ts');
  assert.match(admin, /brand: normaliseProductBrand\(input\.brand\),/);
  assert.match(admin, /\.update\(\{ brand: normaliseProductBrand\(brand\), updated_by: user\.id/);
  assert.match(admin, /export async function saveProduct[\s\S]*?const user = await requireUser\(\);/);
  assert.match(admin, /export async function updateProductBrand[\s\S]*?const user = await requireUser\(\);/);
  assert.doesNotMatch(admin, /brand:\s*['"]PawNest/);
});

test('Product Details shows Brand and JSON-LD brand only when a value exists', () => {
  const detail = read('src/pages/ProductDetail.tsx');
  assert.match(
    detail,
    /product\.brand\?\.trim\(\) \? \{ brand: \{ '@type': 'Brand', name: product\.brand\.trim\(\) \} \} : \{\}/,
  );
  assert.match(
    detail,
    /product\.brand\?\.trim\(\)\s*\? \[\{ label: t\('product\.brandLabel'\), value: product\.brand\.trim\(\) \}\]\s*: \[\]/,
  );
  assert.doesNotMatch(detail, /brand: \{ '@type': 'Brand', name: 'PawNest' \}/);
  assert.match(detail, /product\.specs\.map\(\(spec\) =>/);
  assert.match(detail, /offers: \{/);

  const en = read('src/i18n/translations.ts');
  const ar = read('src/i18n/ar.ts');
  assert.match(en, /brandLabel: \{ en: 'Brand' \}/);
  assert.match(ar, /'product\.brandLabel': 'العلامة التجارية'/);

  const birdDetail = read('src/pages/BirdDetail.tsx');
  assert.doesNotMatch(birdDetail, /brand:\s*\{\s*'@type':\s*'Brand'/);
});

test('customer Shop and filter rules contain no Brand filter and keep existing filters', () => {
  const shop = read('src/pages/Shop.tsx');
  const filters = read('src/lib/shopFilters.mjs');
  assert.doesNotMatch(shop, /\bbrand\b/i);
  assert.doesNotMatch(filters, /\bbrand\b/i);
  assert.match(shop, /t\('shop\.category'\)/);
  assert.match(shop, /t\('shop\.price'\)/);
  assert.match(shop, /t\('shop\.inStockOnly'\)/);
  assert.match(shop, /searchParams\.get\('q'\)/);
  assert.match(shop, /setSort\(/);
});

test('the existing product brand column is reused without a new brand migration', () => {
  const migrationDir = join(root, 'supabase/migrations');
  const brandDefinitions = readdirSync(migrationDir)
    .filter((file) => /\bbrand\s+text\b/i.test(readFileSync(join(migrationDir, file), 'utf8')))
    .sort();
  assert.deepEqual(brandDefinitions, ['20261215090000_catalog_and_hybrid_inventory.sql']);
  const sql = read('supabase/migrations/20261215090000_catalog_and_hybrid_inventory.sql');
  assert.match(sql, /brand text check \(brand is null or char_length\(brand\) <= 120\)/);
});

test('existing catalogue brand values are preserved', () => {
  const products = read('src/data/products.ts');
  const brands = [...products.matchAll(/^\s+brand:\s*'([^']+)'/gm)].map((match) => match[1]);
  assert.equal(brands.length, 21);
  const counts = brands.reduce((result, brand) => {
    result[brand] = (result[brand] ?? 0) + 1;
    return result;
  }, {});
  assert.deepEqual(counts, {
    'Al Ahsa Atelier': 5,
    'Maison Perroquet': 1,
    'Oasis Mills': 3,
    'Natura Avian': 4,
    'PawNest Select': 5,
    'Oasis Hydro': 2,
    'Natura Reptilia': 1,
  });
});
