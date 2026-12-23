import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  BIRD_FAMILIES,
  birdFromCatalogProduct,
  birdMetaFromCatalogProduct,
  featuredCatalogueItems,
  isLiveItemType,
  itemTypeFromRow,
  latestCatalogueItems,
  liveItemMatchesSpeciesTab,
  mergeBirdWithSeed,
  normaliseItemType,
  normaliseLiveProfile,
  speciesGroupForItemType,
} from './liveCatalogue.mjs';
import { productMatchesSpecies } from './shopFilters.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relative) => readFileSync(join(root, relative), 'utf8');

const birdProduct = {
  id: 'catalogue-sun-conure',
  sku: 'PN-BIRD-01',
  name: { en: 'Catalogue Sun Conure', ar: 'ببغاء صن كونور' },
  category: 'rare-parrots',
  productType: 'bird',
  price: 3500,
  images: ['https://cdn.example/bird.jpg'],
  shortDescription: { en: 'A social small parrot.', ar: 'ببغاء صغير اجتماعي.' },
  description: { en: 'Full description.' },
  featured: true,
  createdAt: '2026-12-20T09:00:00.000Z',
  live: {
    family: 'conure',
    latinName: 'Aratinga solstitialis',
    size: 'small',
    ageLabel: '1 year',
    vocal: 'high',
    temperament: 'social',
    lifespan: '25–30 years',
    origin: 'Northern South America',
    temperamentNote: 'Very social.',
    diet: 'Pellets and fruit.',
    care: 'Wide cage.',
    health: '',
    minHabitat: 'A 70 cm habitat.',
    tier: 'entry',
    noiseLevel: 4,
    talkLevel: 2,
    traits: ['Social', 'Active'],
  },
};

test('item types are canonical and legacy rows resolve safely', () => {
  assert.equal(normaliseItemType('bird'), 'bird');
  assert.equal(normaliseItemType('Accessories'), 'product');
  assert.equal(normaliseItemType('unknown'), 'product');
  assert.equal(isLiveItemType('bird'), true);
  assert.equal(isLiveItemType('product'), false);
  assert.equal(itemTypeFromRow({ product_type: null, species_group: 'aquarium-fish' }), 'aquarium-fish');
  assert.equal(itemTypeFromRow({ product_type: 'bird', species_group: 'accessories' }), 'bird');
  assert.equal(speciesGroupForItemType('bird'), 'birds');
  assert.equal(speciesGroupForItemType('tortoise'), 'tortoises');
  assert.equal(speciesGroupForItemType('product'), null);
});

test('live profile keeps known fields and drops unknown or invalid values', () => {
  const profile = normaliseLiveProfile({
    family: 'not-a-family',
    size: 'giant',
    noiseLevel: '9',
    talkLevel: '4',
    traits: ['Calm', { en: 'Playful' }, ''],
    unknownField: 'ignored',
  });
  assert.equal(profile.family, null);
  assert.equal(profile.size, null);
  assert.equal(profile.noiseLevel, null);
  assert.equal(profile.talkLevel, 4);
  assert.deepEqual(profile.traits, ['Calm', 'Playful']);
  assert.equal('unknownField' in profile, false);
  for (const family of BIRD_FAMILIES) {
    assert.equal(normaliseLiveProfile({ family }).family, family);
  }
});

test('a published bird product becomes one unified Bird record usable by BirdCard and Matching', () => {
  const bird = birdFromCatalogProduct(birdProduct);
  assert.ok(bird);
  assert.equal(bird.id, 'catalogue-sun-conure');
  assert.equal(bird.family, 'conure');
  assert.equal(bird.name.ar, 'ببغاء صن كونور');
  assert.equal(bird.summary.en, 'A social small parrot.');
  assert.equal(bird.featured, true);
  assert.equal(bird.availability, 'inquiry');
  assert.deepEqual(bird.images, ['https://cdn.example/bird.jpg']);
  assert.equal(birdFromCatalogProduct({ ...birdProduct, productType: 'product' }), null);
  assert.equal(birdFromCatalogProduct({ ...birdProduct, live: {} }), null);
  assert.equal(birdFromCatalogProduct({ ...birdProduct, images: [] }), null);

  const meta = birdMetaFromCatalogProduct(birdProduct);
  assert.equal(meta.tier, 'entry');
  assert.equal(meta.priceFrom, 3500);
  assert.equal(meta.noiseLevel, 4);
  assert.equal(meta.talkLevel, 2);
  assert.equal(meta.minHabitat.en, 'A 70 cm habitat.');
});

test('catalogue bird with a seed id keeps existing seed profile fields when new fields are empty', () => {
  const seed = {
    id: 'sun-conure',
    slug: 'sun-conure',
    name: { en: 'Sun Conure' },
    latinName: 'Aratinga solstitialis',
    family: 'conure',
    vocal: 'high',
    temperament: 'social',
    size: 'small',
    ageMonths: 14,
    ageLabel: { en: '1 year 2 months' },
    lifespan: { en: '25–30 years' },
    origin: { en: 'Northern South America' },
    images: ['/images/bird-conure.jpg'],
    summary: { en: 'Seed summary.' },
    temperamentNote: { en: 'Seed note.' },
    diet: { en: 'Seed diet.' },
    care: { en: 'Seed care.' },
    health: { en: 'Seed health.' },
    availability: 'inquiry',
    traits: [{ en: 'Social' }],
    featured: true,
  };
  const mapped = birdFromCatalogProduct({
    ...birdProduct,
    id: 'sun-conure',
    featured: false,
    live: { family: 'conure', size: 'small', temperament: 'social', vocal: 'high' },
  });
  const merged = mergeBirdWithSeed(seed, mapped);
  assert.equal(merged.id, 'sun-conure');
  assert.equal(merged.latinName, 'Aratinga solstitialis');
  assert.equal(merged.diet.en, 'Seed diet.');
  assert.equal(merged.health.en, 'Seed health.');
  assert.deepEqual(merged.images, ['https://cdn.example/bird.jpg']);
  assert.equal(merged.featured, false, 'an explicit published featured=false wins');

  const withNewHealth = mergeBirdWithSeed(seed, birdFromCatalogProduct({
    ...birdProduct,
    id: 'sun-conure',
    live: { ...birdProduct.live, health: 'Vet checked.' },
  }));
  assert.equal(withNewHealth.health.en, 'Vet checked.');
});

test('Shop rules: Birds only in Birds tab; other live types never leak into Birds', () => {
  const bird = { ...birdProduct, productType: 'bird', speciesGroup: 'birds' };
  const tortoise = { ...birdProduct, id: 't1', productType: 'tortoise', speciesGroup: 'tortoises' };
  const fish = { ...birdProduct, id: 'f1', productType: 'aquarium-fish', speciesGroup: 'aquarium-fish' };
  const other = { ...birdProduct, id: 'o1', productType: 'other-live-pet', speciesGroup: 'other-live-pet' };
  const accessory = { ...birdProduct, id: 'a1', productType: 'product', speciesGroup: 'accessories', accessoryGroup: 'birds' };

  assert.equal(liveItemMatchesSpeciesTab(bird, 'birds'), false);
  for (const tab of ['all', 'aquarium-fish', 'tortoises', 'accessories']) {
    assert.equal(liveItemMatchesSpeciesTab(bird, tab), false, `bird must not appear in supply tab ${tab}`);
  }
  assert.equal(productMatchesSpecies(tortoise, 'tortoises'), true);
  assert.equal(productMatchesSpecies(tortoise, 'birds'), false);
  assert.equal(productMatchesSpecies(tortoise, 'all'), true);
  assert.equal(productMatchesSpecies(fish, 'aquarium-fish'), true);
  assert.equal(productMatchesSpecies(fish, 'birds'), false);
  assert.equal(productMatchesSpecies(other, 'all'), true);
  assert.equal(productMatchesSpecies(other, 'birds'), false);
  assert.equal(productMatchesSpecies(other, 'tortoises'), false);
  assert.equal(productMatchesSpecies(accessory, 'birds'), false);
  assert.equal(productMatchesSpecies(accessory, 'accessories'), true);
});

test('Home featured uses the existing featured flag and avoids duplicates', () => {
  const list = [
    { id: 'a', featured: true },
    { id: 'b', featured: false },
    { id: 'a', featured: true },
    { id: 'c', featured: true },
  ];
  assert.deepEqual(featuredCatalogueItems(list).map((item) => item.id), ['a', 'c']);
});

test('Home latest sorts newest published items first and skips duplicates', () => {
  const list = [
    { id: 'old', createdAt: '2026-12-01T00:00:00.000Z' },
    { id: 'no-date' },
    { id: 'new', createdAt: '2026-12-22T10:00:00.000Z' },
    { id: 'mid', createdAt: '2026-12-10T10:00:00.000Z' },
    { id: 'new', createdAt: '2026-12-22T10:00:00.000Z' },
  ];
  assert.deepEqual(latestCatalogueItems(list, 3).map((item) => item.id), ['new', 'mid', 'old']);
  assert.deepEqual(latestCatalogueItems(list, 10).map((item) => item.id), ['new', 'mid', 'old', 'no-date']);
});

test('catalogue mapper and Admin save wire product_type, metadata.live and require a visible category', () => {
  const catalog = read('src/lib/catalog.ts');
  assert.match(catalog, /itemTypeFromRow\(row\)/);
  assert.match(catalog, /normaliseLiveProfile\(\(metadata as Row\)\.live\)/);
  assert.match(catalog, /if \(categoryIds\.length === 0\) continue;/);
  assert.match(catalog, /\.eq\('status', 'active'\)/);
  assert.match(catalog, /syncCatalogBirds\(mapped\.products\)/);
  assert.match(catalog, /restoreSeedBirds\(\)/);

  const admin = read('src/lib/productAdmin.ts');
  assert.match(admin, /product_type: itemType/);
  assert.match(admin, /metadata\.live = normaliseLiveProfile/);
  assert.match(admin, /species_group: liveType \? speciesGroupForItemType\(itemType\)/);
  assert.match(admin, /accessory_group: liveType \? null/);
  assert.match(admin, /inventoryMode: 'product' \| 'variant' = liveType \? 'product'/);
  assert.doesNotMatch(admin, /SERVICE_ROLE|serviceRoleKey/);
  assert.doesNotMatch(read('src/lib/catalog.ts'), /products_extra|new_catalogue_table|secondCatalogue/i);
});

test('Admin Catalogue Manager has one Add new item action, item type selector and live-pet fields', () => {
  const manager = read('src/components/admin/ProductManager.tsx');
  assert.match(manager, /Add new item/);
  assert.match(manager, /Item type \*/);
  assert.match(manager, /ITEM_TYPES\.map/);
  assert.match(manager, /Live pet profile/);
  assert.match(manager, /Species \/ family \*/);
  assert.match(manager, /Age or age range/);
  assert.match(manager, /Quantity \/ batch availability/);
  assert.match(manager, /Other Live Pet/);
  assert.match(manager, /Filter by item type/);
  assert.match(manager, /Filter by category/);
  assert.match(manager, /inventoryMode: itemType === 'product' \? form\.inventoryMode : 'product'/);
});

test('Shop, Birds, Featured and Latest read the one shared catalogue with consistent visibility', () => {
  const shop = read('src/pages/Shop.tsx');
  assert.match(shop, /\[selectedSizes, query, products\]/);
  const filters = read('src/lib/shopFilters.mjs');
  assert.match(filters, /liveItemMatchesSpeciesTab\(product, species\)/);

  const birds = read('src/pages/Birds.tsx');
  assert.match(birds, /useCatalog\(\)/);
  assert.match(birds, /BirdMatcher/);
  assert.match(birds, /<BirdCard/);
  assert.match(read('src/pages/BirdDetail.tsx'), /useCatalog\(\)/);
  assert.match(read('src/components/home/BirdsShowcase.tsx'), /useCatalog\(\)/);
  assert.match(read('src/components/home/FeaturedProducts.tsx'), /featuredCatalogueItems\(products\)/);
  assert.match(read('src/components/home/FeaturedProducts.tsx'), /product\.productType !== 'bird'/);

  const latest = read('src/components/home/LatestArrivals.tsx');
  assert.match(latest, /latestCatalogueItems\(products, 4\)/);
  assert.match(latest, /<BirdCard/);
  assert.match(latest, /<ProductCard/);
  const home = read('src/pages/Home.tsx');
  assert.match(home, /<LatestArrivals \/>/);

  const en = read('src/i18n/translations.ts');
  const ar = read('src/i18n/ar.ts');
  for (const key of ['latest.eyebrow', 'latest.title', 'latest.subtitle', 'latest.viewAll']) {
    assert.ok(ar.includes(`'${key}'`), `Missing Arabic translation for ${key}`);
  }
  assert.match(en, /latest:\s*\{/);
});

test('existing seeded Bird records stay in the Birds dataset and matching stays intact', () => {
  const birds = read('src/data/birds.ts');
  const ids = [...birds.matchAll(/^\s{4}id: '([^']+)',/gm)].map((match) => match[1]);
  assert.equal(ids.length, 8, 'all eight seed birds remain');
  for (const id of ['african-grey-congo', 'blue-and-gold-macaw', 'umbrella-cockatoo', 'sun-conure', 'eclectus-parrot', 'blue-fronted-amazon', 'senegal-parrot', 'grey-cockatiel']) {
    assert.ok(ids.includes(id), `missing seed bird ${id}`);
  }
  assert.match(read('src/components/birds/BirdMatcher.tsx'), /matchBirds/);
  assert.match(read('src/lib/matcher.ts'), /const meta = birdMeta\[bird\.id\]/);
  assert.match(read('src/pages/Birds.tsx'), /<BirdMatcher\s+secondaryAction=\{compareButton\}/);
});
