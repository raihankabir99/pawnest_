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
  const category = categoryLabels[product.category];
  // Both languages are indexed so an Arabic query matches an Arabic name and an
  // English query still matches the original copy.
  const ar = (value: { en: string; ar?: string }) => pickText(value, 'ar');
  return [
    product.name.en,
    ar(product.name),
    product.sku,
    product.brand,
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

const productIndexes = new Map<string, SearchIndex>(
  products.map((product) => [product.id, createSearchIndex(productDoc(product))]),
);

const birdIndexes = new Map<string, SearchIndex>(
  birds.map((bird) => [bird.id, createSearchIndex(birdDoc(bird))]),
);

export function searchProducts(query: string, limit?: number): Product[] {
  const scored = products
    .map((product) => ({ product, score: searchScore(productIndexes.get(product.id)!, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.product.price - b.product.price);

  const list = scored.map((entry) => entry.product);
  return typeof limit === 'number' ? list.slice(0, limit) : list;
}

export function searchBirds(query: string, limit?: number): Bird[] {
  const scored = birds
    .map((bird) => ({ bird, score: searchScore(birdIndexes.get(bird.id)!, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  const list = scored.map((entry) => entry.bird);
  return typeof limit === 'number' ? list.slice(0, limit) : list;
}

export function productMatchesQuery(product: Product, query: string): boolean {
  return searchScore(productIndexes.get(product.id)!, query) > 0;
}

/** Habitats sized for a species, used by the bird ↔ habitat compatibility blocks. */
export function compatibleHabitats(family: SpeciesFamily): Product[] {
  return products.filter(
    (product) =>
      product.category === 'cages-habitats' && (product.fitsSpecies?.includes(family) ?? false),
  );
}
