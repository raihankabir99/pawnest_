import type { Bird, Product, SpeciesFamily } from '../types';
import { birds, familyLabels, temperamentLabels, vocalLabels } from '../data/birds';
import { categoryLabels, products, sizeLabels } from '../data/products';
import { birdMeta } from '../data/birdMeta';
import { createSearchIndex, searchScore, type SearchIndex } from './search';

/**
 * One index per record, built once at module load. Both the predictive drawer
 * and the shop page filter through this, so a query behaves identically in
 * both places.
 */

function productDoc(product: Product): string[] {
  const category = categoryLabels[product.category];
  return [
    product.name.en,
    product.sku,
    product.brand,
    product.shortDescription.en,
    category.en,
    ...(product.badges?.map((badge) => badge.en) ?? []),
    ...(product.sizes?.map((size) => sizeLabels[size].en) ?? []),
    ...(product.fitsSpecies?.map((family) => familyLabels[family].en) ?? []),
  ];
}

function birdDoc(bird: Bird): string[] {
  return [
    bird.name.en,
    bird.latinName,
    familyLabels[bird.family].en,
    bird.summary.en,
    vocalLabels[bird.vocal].en,
    temperamentLabels[bird.temperament].en,
    birdMeta[bird.id]?.minHabitat.en,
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
