/**
 * Unified catalogue rules shared by the Admin Catalogue Manager, the public
 * catalogue mapper and the automated tests. No DOM, network or Supabase access.
 *
 * Item types live in the existing `products.product_type` column:
 *   product | bird | tortoise | aquarium-fish | other-live-pet
 * Live-pet profile details live in the existing `products.metadata.live` JSON,
 * so no new table and no schema migration is required.
 */

export const ITEM_TYPES = Object.freeze([
  'product',
  'bird',
  'tortoise',
  'aquarium-fish',
  'other-live-pet',
]);

export const LIVE_ITEM_TYPES = Object.freeze([
  'bird',
  'tortoise',
  'aquarium-fish',
  'other-live-pet',
]);

export const BIRD_FAMILIES = Object.freeze([
  'macaw',
  'african-grey',
  'cockatoo',
  'conure',
  'eclectus',
  'amazon',
  'senegal',
  'cockatiel',
]);

export const BIRD_SIZES = Object.freeze(['small', 'medium', 'large']);
export const BIRD_VOCALS = Object.freeze(['moderate', 'high', 'exceptional']);
export const BIRD_TEMPERAMENTS = Object.freeze([
  'gentle',
  'playful',
  'social',
  'affectionate',
  'independent',
]);
export const BIRD_TIERS = Object.freeze(['entry', 'mid', 'premium']);
export const LIVE_AVAILABILITY = Object.freeze(['available', 'inquiry', 'on-hold', 'sold-out']);

export const ITEM_TYPE_SALE_LABELS = Object.freeze({
  product: 'Product, Accessory or Food',
  bird: 'Bird',
  tortoise: 'Tortoise',
  'aquarium-fish': 'Aquarium Fish',
  'other-live-pet': 'Other Live Pet',
});

/** Normalises any item type value to the canonical set. Unknown values are products. */
export function normaliseItemType(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'accessories' || raw === 'accessory' || raw === 'product') return 'product';
  return LIVE_ITEM_TYPES.includes(raw) ? raw : 'product';
}

export function isLiveItemType(value) {
  return LIVE_ITEM_TYPES.includes(String(value ?? '').trim().toLowerCase());
}

/**
 * Resolves the item type for a product row. Explicit product_type wins; rows
 * saved before this field existed fall back to their species group / category.
 */
export function itemTypeFromRow(row) {
  const explicit = String(row?.product_type ?? '').trim().toLowerCase();
  if (explicit === 'product' || LIVE_ITEM_TYPES.includes(explicit)) return explicit;
  const species = String(row?.species_group ?? '').trim().toLowerCase();
  const category = String(row?.category ?? '').trim().toLowerCase();
  if (species === 'aquarium-fish' || category === 'aquarium-fish') return 'aquarium-fish';
  if (species === 'tortoises' || species === 'tortoise' || category === 'tortoises') return 'tortoise';
  return 'product';
}

/** Species group saved for each live item type. Birds are never an accessory group. */
export function speciesGroupForItemType(itemType) {
  const type = normaliseItemType(itemType);
  if (type === 'bird') return 'birds';
  if (type === 'tortoise') return 'tortoises';
  if (type === 'aquarium-fish') return 'aquarium-fish';
  if (type === 'other-live-pet') return 'other-live-pet';
  return null;
}

function cleanText(value, max = 400) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cleanInt(value, min, max) {
  if (value === '' || value == null) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const rounded = Math.round(number);
  return rounded >= min && rounded <= max ? rounded : null;
}

function pick(values, value) {
  const raw = String(value ?? '').trim().toLowerCase();
  return values.includes(raw) ? raw : '';
}

/** Keeps only the live-pet profile fields the unified catalogue understands. */
export function normaliseLiveProfile(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const traits = Array.isArray(source.traits)
    ? source.traits
        .map((entry) => (typeof entry === 'string' ? entry : entry && typeof entry === 'object' ? entry.en : ''))
        .map((entry) => cleanText(entry, 120))
        .filter(Boolean)
        .slice(0, 12)
    : [];
  return {
    species: cleanText(source.species, 120),
    family: pick(BIRD_FAMILIES, source.family) || null,
    latinName: cleanText(source.latinName, 160),
    ageLabel: cleanText(source.ageLabel, 80),
    size: pick(BIRD_SIZES, source.size) || null,
    sizeText: cleanText(source.sizeText, 80),
    availability: pick(LIVE_AVAILABILITY, source.availability) || '',
    vocal: pick(BIRD_VOCALS, source.vocal) || null,
    temperament: pick(BIRD_TEMPERAMENTS, source.temperament) || null,
    lifespan: cleanText(source.lifespan, 120),
    origin: cleanText(source.origin, 160),
    temperamentNote: cleanText(source.temperamentNote, 1200),
    diet: cleanText(source.diet, 1200),
    care: cleanText(source.care, 1200),
    health: cleanText(source.health, 1200),
    minHabitat: cleanText(source.minHabitat, 400),
    tier: pick(BIRD_TIERS, source.tier) || null,
    noiseLevel: cleanInt(source.noiseLevel, 1, 5),
    talkLevel: cleanInt(source.talkLevel, 1, 5),
    traits,
  };
}

function bilingual(value) {
  if (typeof value === 'string') return value ? { en: value } : { en: '' };
  if (value && typeof value === 'object') {
    const en = typeof value.en === 'string' ? value.en : '';
    const ar = typeof value.ar === 'string' ? value.ar : '';
    return ar ? { en, ar } : { en };
  }
  return { en: '' };
}

/**
 * Converts a published catalogue product of type `bird` into the Bird shape
 * used by BirdCard, the Bird page, Bird Matching and Compare. Returns null when
 * the record has no valid species family or no image.
 */
export function birdFromCatalogProduct(product) {
  if (!product || product.productType !== 'bird') return null;
  const live = normaliseLiveProfile(product.live);
  if (!live.family) return null;
  const images = Array.isArray(product.images) ? product.images.filter((image) => typeof image === 'string' && image.trim()) : [];
  if (images.length === 0) return null;
  const summary = bilingual(product.shortDescription);
  const description = bilingual(product.description);
  return {
    id: String(product.id),
    slug: String(product.slug || product.id),
    name: bilingual(product.name),
    latinName: live.latinName || live.species || '',
    family: live.family,
    vocal: live.vocal || 'moderate',
    temperament: live.temperament || 'gentle',
    size: live.size || 'medium',
    ageMonths: 0,
    ageLabel: { en: live.ageLabel },
    lifespan: { en: live.lifespan },
    origin: { en: live.origin },
    images,
    summary: summary.en ? summary : description,
    temperamentNote: { en: live.temperamentNote },
    diet: { en: live.diet },
    care: { en: live.care },
    health: { en: live.health },
    availability: 'inquiry',
    traits: live.traits.map((trait) => ({ en: trait })),
    featured: Boolean(product.featured),
  };
}

/**
 * Keeps every existing seed-bird field when a catalogue row uses the same id
 * but leaves a profile field empty. Non-empty catalogue values always win.
 */
export function mergeBirdWithSeed(seed, bird) {
  if (!seed) return bird;
  const keep = (next, fallback, key) => {
    if (key === 'images' || key === 'traits') {
      return Array.isArray(next) && next.length > 0 ? next : fallback;
    }
    if (next && typeof next === 'object') {
      return next.en ? next : fallback;
    }
    return next !== '' && next != null ? next : fallback;
  };
  return {
    ...seed,
    ...bird,
    latinName: keep(bird.latinName, seed.latinName, 'latinName'),
    ageLabel: keep(bird.ageLabel, seed.ageLabel, 'ageLabel'),
    lifespan: keep(bird.lifespan, seed.lifespan, 'lifespan'),
    origin: keep(bird.origin, seed.origin, 'origin'),
    summary: keep(bird.summary, seed.summary, 'summary'),
    temperamentNote: keep(bird.temperamentNote, seed.temperamentNote, 'temperamentNote'),
    diet: keep(bird.diet, seed.diet, 'diet'),
    care: keep(bird.care, seed.care, 'care'),
    health: keep(bird.health, seed.health, 'health'),
    traits: keep(bird.traits, seed.traits, 'traits'),
    images: keep(bird.images, seed.images, 'images'),
    featured: Boolean(bird.featured),
  };
}

/** Derives the Bird Matching metadata from a published bird catalogue product. */
export function birdMetaFromCatalogProduct(product) {
  if (!product || product.productType !== 'bird') return null;
  const live = normaliseLiveProfile(product.live);
  const price = Number(product.price);
  const size = live.size || 'medium';
  const spaceLevel = live.size === 'large' ? 'estate' : live.size === 'small' ? 'compact' : 'roomy';
  return {
    tier: live.tier || 'mid',
    priceFrom: Number.isFinite(price) && price > 0 ? price : 0,
    spaceLevel,
    sizeLevel: size === 'large' ? 5 : size === 'small' ? 1 : 3,
    noiseLevel: live.noiseLevel ?? 3,
    talkLevel: live.talkLevel ?? 3,
    minHabitat: { en: live.minHabitat },
  };
}

/**
 * Supply-tab matching for the unified Shop. Live item types are separated by
 * their catalogue type: birds are listed only in the Birds tab, tortoises in
 * Tortoises, aquarium fish in Aquarium Fish, other live pets in All Products.
 * Returns null for ordinary products so the existing accessory/food rules run.
 */
export function liveItemMatchesSpeciesTab(product, species) {
  const type = normaliseItemType(product?.productType ?? 'product');
  if (type === 'product') return null;
  if (species === 'birds') return false;
  if (type === 'bird') return false;
  if (type === 'tortoise') return species === 'all' || species === 'tortoises';
  if (type === 'aquarium-fish') return species === 'all' || species === 'aquarium-fish';
  if (type === 'other-live-pet') return species === 'all';
  return false;
}

/** Published featured items from the shared catalogue, without duplicates. */
export function featuredCatalogueItems(products) {
  const seen = new Set();
  const out = [];
  for (const product of Array.isArray(products) ? products : []) {
    if (!product?.featured) continue;
    const id = String(product.id ?? '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(product);
  }
  return out;
}

/** Newest published items first, using created_at; rows without a date keep order. */
export function latestCatalogueItems(products, limit = 4) {
  const list = (Array.isArray(products) ? products : []).map((product, index) => ({
    product,
    index,
    time: Date.parse(String(product?.createdAt ?? '')),
  }));
  list.sort((a, b) => {
    const aTime = Number.isFinite(a.time) ? a.time : -Infinity;
    const bTime = Number.isFinite(b.time) ? b.time : -Infinity;
    if (aTime !== bTime) return bTime - aTime;
    return a.index - b.index;
  });
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    const id = String(entry.product?.id ?? '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(entry.product);
    if (out.length >= limit) break;
  }
  return out;
}
