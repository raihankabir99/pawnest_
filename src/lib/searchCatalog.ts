import type { Bird, Product, SpeciesFamily } from '../types';
import { birds, familyLabels, temperamentLabels, vocalLabels } from '../data/birds';
import { categoryLabels, products, sizeLabels } from '../data/products';
import { birdMeta } from '../data/birdMeta';
import { createSearchIndex, searchScore, type SearchIndex } from './search';
import { pickText } from '../i18n/localize';

/**
 * One index per record, built once at module load. Both the predictive drawer
 * and the shop page filter through this, so a query behaves identically in
 * both places.
 */

function productDoc(product: Product): string[] {
  const category = categoryLabels[product.category] ?? { en: product.category };
  // Both languages are indexed so an Arabic query matches an Arabic name and an
  // English query still matches the original copy.
  const ar = (value: { en: string; ar?: string }) => pickText(value, 'ar');
  return [
    product.name.en,
    ar(product.name),
    product.sku,
    // Brand stays searchable even though the shop no longer filters by it.
    product.brand ?? '',
    product.shortDescription.en,
    ar(product.shortDescription),
    category.en,
    ar(category),
    product.speciesGroup,
    product.accessoryGroup,
    ...(product.badges?.map((badge) => badge.en) ?? []),
    ...(product.badges?.map(ar) ?? []),
    ...(product.sizes?.map((size) => sizeLabels[size].en) ?? []),
    ...(product.sizes?.map((size) => ar(sizeLabels[size])) ?? []),
    ...(product.fitsSpecies?.map((family) => familyLabels[family].en) ?? []),
    ...(product.fitsSpecies?.map((family) => ar(familyLabels[family])) ?? []),
  ].filter((part): part is string => Boolean(part));
}

function birdDoc(bird: Bird): string[] {
  const ar = (value: { en: string; ar?: string }) => pickText(value, 'ar');
  return [
    bird.name.en,
    ar(bird.name),
    bird.latinName,
    familyLabels[bird.family].en,
    ar(familyLabels[bird.family]),
    bird.summary.en,
    ar(bird.summary),
    vocalLabels[bird.vocal].en,
    ar(vocalLabels[bird.vocal]),
    temperamentLabels[bird.temperament].en,
    ar(temperamentLabels[bird.temperament]),
    birdMeta[bird.id]?.minHabitat.en,
    birdMeta[bird.id] ? ar(birdMeta[bird.id].minHabitat) : undefined,
  ].filter((part): part is string => Boolean(part));
}

/** Indexed per object, so a live catalogue refresh replaces stale indexes. */
const productIndexes = new WeakMap<Product, SearchIndex>();

function productIndex(product: Product): SearchIndex {
  const cached = productIndexes.get(product);
  if (cached) return cached;
  const next = createSearchIndex(productDoc(product));
  productIndexes.set(product, next);
  return next;
}

const birdIndexes = new WeakMap<Bird, SearchIndex>();

/** Indexed per object so birds added by the unified catalogue are searchable too. */
function birdIndex(bird: Bird): SearchIndex {
  const cached = birdIndexes.get(bird);
  if (cached) return cached;
  const next = createSearchIndex(birdDoc(bird));
  birdIndexes.set(bird, next);
  return next;
}

export function searchProducts(query: string, limit?: number): Product[] {
  const scored = products
    .map((product) => ({ product, score: searchScore(productIndex(product), query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.product.price - b.product.price);

  const list = scored.map((entry) => entry.product);
  return typeof limit === 'number' ? list.slice(0, limit) : list;
}

export function searchBirds(query: string, limit?: number): Bird[] {
  const scored = birds
    .map((bird) => ({ bird, score: searchScore(birdIndex(bird), query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  const list = scored.map((entry) => entry.bird);
  return typeof limit === 'number' ? list.slice(0, limit) : list;
}

export function productMatchesQuery(product: Product, query: string): boolean {
  return searchScore(productIndex(product), query) > 0;
}

export function birdMatchesQuery(bird: Bird, query: string): boolean {
  return searchScore(birdIndex(bird), query) > 0;
}

/** Habitats sized for a species, used by the bird ↔ habitat compatibility blocks. */
export function compatibleHabitats(family: SpeciesFamily): Product[] {
  return products.filter(
    (product) =>
      product.category === 'cages-habitats' && (product.fitsSpecies?.includes(family) ?? false),
  );
}

const COMPLEMENT_ORDER: Record<Product['category'], Product['category'][]> = {
  'cages-habitats': ['toys-enrichment', 'food-nutrition', 'care-grooming'],
  'food-nutrition': ['toys-enrichment', 'care-grooming', 'cages-habitats'],
  'toys-enrichment': ['food-nutrition', 'cages-habitats', 'care-grooming'],
  'care-grooming': ['cages-habitats', 'toys-enrichment', 'food-nutrition'],
  'rare-parrots': ['cages-habitats', 'food-nutrition', 'toys-enrichment'],
  'aquarium-fish': ['accessories'],
  tortoises: ['accessories'],
  accessories: ['aquarium-fish', 'tortoises', 'cages-habitats'],
};

function isAquariumProduct(product: Product): boolean {
  return product.speciesGroup === 'aquarium-fish' || product.accessoryGroup === 'aquarium';
}

function isTortoiseProduct(product: Product): boolean {
  return product.speciesGroup === 'tortoises' || product.accessoryGroup === 'tortoises';
}

function sharesBirdSize(a: Product, b: Product): boolean {
  if (!a.sizes?.length || !b.sizes?.length) return true;
  return a.sizes.some((size) => b.sizes!.includes(size));
}

function sizeOverlapCount(a: Product, b: Product): number {
  if (!a.sizes?.length || !b.sizes?.length) return 0;
  return a.sizes.filter((size) => b.sizes!.includes(size)).length;
}

/**
 * Recommends genuinely compatible products ("Pairs Well With") matching species
 * domain, habitat size, and complementary care category without mixing
 * avian, aquarium, and tortoise setups.
 */
export function pairedProductsForProduct(product: Product, limit = 3): Product[] {
  const aquarium = isAquariumProduct(product);
  const tortoise = isTortoiseProduct(product);

  const candidates = products.filter((item) => {
    if (item.id === product.id) return false;
    if (item.productType && item.productType !== 'product') return false;
    if (aquarium) return isAquariumProduct(item);
    if (tortoise) return isTortoiseProduct(item);
    if (isAquariumProduct(item) || isTortoiseProduct(item)) return false;
    return sharesBirdSize(product, item);
  });

  const complementOrder = COMPLEMENT_ORDER[product.category] ?? [];

  const scored = candidates
    .map((item) => {
      let score = 0;
      if (product.bundleAddOnIds?.includes(item.id)) score += 60;

      const compIndex = complementOrder.indexOf(item.category);
      if (compIndex === 0) score += 40;
      else if (compIndex === 1) score += 32;
      else if (compIndex === 2) score += 24;
      else if (item.category === product.category) {
        score += product.category === 'cages-habitats' ? -15 : 8;
      }

      if (item.id === 'hand-rearing-formula' && product.id !== 'hand-rearing-formula') {
        score -= 40;
      }

      score += sizeOverlapCount(product, item) * 6;
      score += item.stock > 0 ? 20 : -50;
      score += item.rating;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score || b.item.rating - a.item.rating);

  const picked: Product[] = [];
  const seenIds = new Set<string>();
  const seenCategories = new Set<string>();
  const seenImages = new Set<string>();
  const sourceImage = product.images[0] ?? '';

  const pickItem = (item: Product) => {
    picked.push(item);
    seenIds.add(item.id);
    seenCategories.add(item.category);
    const primaryImage = item.images[0] ?? '';
    if (primaryImage) seenImages.add(primaryImage);
  };

  // Stage 1: distinct category, distinct image, and different from the current product image
  for (const { item } of scored) {
    if (seenIds.has(item.id)) continue;
    const primaryImage = item.images[0] ?? '';
    const freshImage = !primaryImage || (!seenImages.has(primaryImage) && primaryImage !== sourceImage);
    if (!seenCategories.has(item.category) && freshImage) {
      pickItem(item);
      if (picked.length === limit) return picked;
    }
  }

  // Stage 2: distinct category and unseen primary image across picks
  for (const { item } of scored) {
    if (seenIds.has(item.id)) continue;
    const primaryImage = item.images[0] ?? '';
    const unseenImage = !primaryImage || !seenImages.has(primaryImage);
    if (!seenCategories.has(item.category) && unseenImage) {
      pickItem(item);
      if (picked.length === limit) return picked;
    }
  }

  // Stage 3: any compatible candidate with an unseen image (preferring image != sourceImage)
  for (const { item } of scored) {
    if (seenIds.has(item.id)) continue;
    const primaryImage = item.images[0] ?? '';
    if (primaryImage && !seenImages.has(primaryImage) && primaryImage !== sourceImage) {
      pickItem(item);
      if (picked.length === limit) return picked;
    }
  }

  for (const { item } of scored) {
    if (seenIds.has(item.id)) continue;
    const primaryImage = item.images[0] ?? '';
    if (!primaryImage || !seenImages.has(primaryImage)) {
      pickItem(item);
      if (picked.length === limit) return picked;
    }
  }

  // Stage 4: fallback only when fewer than `limit` unique-image candidates exist
  for (const { item } of scored) {
    if (seenIds.has(item.id)) continue;
    if (!seenCategories.has(item.category)) {
      pickItem(item);
      if (picked.length === limit) return picked;
    }
  }

  for (const { item } of scored) {
    if (seenIds.has(item.id)) continue;
    pickItem(item);
    if (picked.length === limit) break;
  }

  return picked;
}

/**
 * Recommends actual purchasable supplies (habitat, nutrition, enrichment/care)
 * tailored to a specific bird species and size. Never returns live birds.
 */
export function pairedProductsForBird(bird: Bird, limit = 3): Product[] {
  const avianProducts = products.filter(
    (item) =>
      (!item.productType || item.productType === 'product') &&
      !isAquariumProduct(item) &&
      !isTortoiseProduct(item) &&
      item.id !== 'hand-rearing-formula',
  );

  const picked: Product[] = [];
  const seenIds = new Set<string>();
  const seenImages = new Set<string>();

  const pushUnique = (item: Product | undefined, requireUniqueImage = true): boolean => {
    if (!item || seenIds.has(item.id)) return false;
    const primaryImage = item.images[0] ?? '';
    if (requireUniqueImage && primaryImage && seenImages.has(primaryImage)) return false;
    picked.push(item);
    seenIds.add(item.id);
    if (primaryImage) seenImages.add(primaryImage);
    return true;
  };

  // 1. Best compatible habitat for the species & bird size
  const habitats = compatibleHabitats(bird.family)
    .slice()
    .sort((a, b) => {
      const aScore =
        (a.stock > 0 ? 20 : -40) +
        (a.sizes?.includes(bird.size) ? 15 : 0) +
        (a.sizes?.length === 1 && a.sizes[0] === bird.size ? 5 : 0) +
        a.rating;
      const bScore =
        (b.stock > 0 ? 20 : -40) +
        (b.sizes?.includes(bird.size) ? 15 : 0) +
        (b.sizes?.length === 1 && b.sizes[0] === bird.size ? 5 : 0) +
        b.rating;
      return bScore - aScore;
    });
  pushUnique(habitats[0], true);

  // 2. Species- and size-matched nutrition
  const nutrition = avianProducts
    .filter((item) => item.category === 'food-nutrition' && (!item.sizes?.length || item.sizes.includes(bird.size)))
    .sort((a, b) => {
      let aScore = (a.stock > 0 ? 20 : -40) + a.rating;
      let bScore = (b.stock > 0 ? 20 : -40) + b.rating;
      if (bird.family === 'african-grey') {
        if (a.id === 'cold-pressed-grey-pellets') aScore += 25;
        if (b.id === 'cold-pressed-grey-pellets') bScore += 25;
      }
      if (bird.size === 'small') {
        if (a.id === 'vitality-seed-low-sunflower') aScore += 12;
        if (b.id === 'vitality-seed-low-sunflower') bScore += 12;
      }
      if (bird.size === 'large') {
        if (a.id === 'oasis-nut-fruit-blend') aScore += 12;
        if (b.id === 'oasis-nut-fruit-blend') bScore += 12;
      }
      return bScore - aScore;
    });
  if (!nutrition.some((item) => pushUnique(item, true))) {
    pushUnique(nutrition[0], false);
  }

  // 3. Size-matched enrichment or mist care (e.g. eclectus / cockatiel mist care)
  const enrichmentOrCare = avianProducts
    .filter(
      (item) =>
        (item.category === 'toys-enrichment' || item.category === 'care-grooming') &&
        (!item.sizes?.length || item.sizes.includes(bird.size)),
    )
    .sort((a, b) => {
      let aScore = (a.stock > 0 ? 20 : -40) + a.rating;
      let bScore = (b.stock > 0 ? 20 : -40) + b.rating;
      if (bird.size === 'large' || bird.family === 'african-grey' || bird.family === 'amazon') {
        if (a.id === 'acacia-foraging-wheel') aScore += 18;
        if (b.id === 'acacia-foraging-wheel') bScore += 18;
      }
      if (bird.family === 'eclectus' || bird.family === 'cockatiel') {
        if (a.id === 'oasis-mist-bath-station') aScore += 18;
        if (b.id === 'oasis-mist-bath-station') bScore += 18;
      }
      if (a.category === 'toys-enrichment') aScore += 4;
      if (b.category === 'toys-enrichment') bScore += 4;
      return bScore - aScore;
    });
  if (!enrichmentOrCare.some((item) => pushUnique(item, true))) {
    pushUnique(enrichmentOrCare[0], false);
  }

  // Fill remaining slots with distinct-image compatible avian products first
  const remainingPool = [...enrichmentOrCare, ...habitats, ...nutrition];
  for (const item of remainingPool) {
    if (picked.length >= limit) break;
    pushUnique(item, true);
  }
  for (const item of remainingPool) {
    if (picked.length >= limit) break;
    pushUnique(item, false);
  }

  return picked.slice(0, limit);
}

