/**
 * Catalogue override layer.
 *
 * The catalogue ships as typed seed data (and the shared database owns stock
 * once a backend is connected). This module reads a small set of patches from
 * the kiosk's local cache and applies them once at load, so a demo device can
 * be adjusted without a rebuild. It is read-only on purpose: the half-wired
 * editor was removed rather than leaving a writer no screen called.
 */
import type { Article, Bird, BirdMeta, CategoryId, Product } from '../types';

const CMS_STORAGE_KEY = 'birdlovers.cms.v1';

export interface ProductPatch {
  name?: string;
  brand?: string;
  category?: CategoryId;
  price?: number;
  compareAt?: number | null;
  stock?: number;
  shortDescription?: string;
  description?: string;
  featured?: boolean;
  curated?: boolean;
  image?: string;
  hidden?: boolean;
}

export interface BirdPatch {
  name?: string;
  summary?: string;
  temperamentNote?: string;
  featured?: boolean;
  hidden?: boolean;
  priceFrom?: number;
  tier?: BirdMeta['tier'];
}

export interface ArticlePatch {
  title?: string;
  excerpt?: string;
  readMinutes?: number;
  publishedAt?: string;
  hidden?: boolean;
}

export interface CmsState {
  version: 1;
  products: Record<string, ProductPatch>;
  createdProducts: Product[];
  birds: Record<string, BirdPatch>;
  articles: Record<string, ArticlePatch>;
  updatedAt: string | null;
}

const EMPTY: CmsState = {
  version: 1,
  products: {},
  createdProducts: [],
  birds: {},
  articles: {},
  updatedAt: null,
};

let cache: CmsState | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function readCms(): CmsState {
  if (cache) return cache;
  if (!isBrowser()) return EMPTY;
  try {
    const raw = window.localStorage.getItem(CMS_STORAGE_KEY);
    if (!raw) return (cache = EMPTY);
    const parsed = JSON.parse(raw) as Partial<CmsState>;
    cache = {
      version: 1,
      products: parsed.products ?? {},
      createdProducts: Array.isArray(parsed.createdProducts) ? parsed.createdProducts : [],
      birds: parsed.birds ?? {},
      articles: parsed.articles ?? {},
      updatedAt: parsed.updatedAt ?? null,
    };
    return cache;
  } catch {
    return (cache = EMPTY);
  }
}

/**
 * Saves the optional brand for one product in the kiosk catalogue patch layer.
 * The seed catalogue is never rewritten and no database table is involved: the
 * patch is applied again on the next load. Clearing stores an empty brand, which
 * the customer UI treats as "no brand".
 */
export function saveProductBrand(productId: string, brand: string): { ok: boolean; brand: string } {
  const value = brand.trim().slice(0, 80);
  if (!isBrowser() || !productId) return { ok: false, brand: value };
  const state = readCms();
  const products = { ...state.products };
  products[productId] = { ...(products[productId] ?? {}), brand: value };
  cache = { ...state, version: 1, products, updatedAt: new Date().toISOString() };
  try {
    window.localStorage.setItem(CMS_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    return { ok: false, brand: value };
  }
  return { ok: true, brand: value };
}

/* ------------------------------------------------------------------ *
 * Applied to the data modules once, at import time.
 * ------------------------------------------------------------------ */

export function applyCmsToProducts(products: Product[]): void {
  const state = readCms();
  const hidden = new Set<string>();
  for (let index = products.length - 1; index >= 0; index -= 1) {
    const product = products[index];
    const patch = state.products[product.id];
    if (!patch) continue;
    if (patch.hidden) {
      hidden.add(product.id);
      products.splice(index, 1);
      continue;
    }
    if (patch.name !== undefined) product.name = { en: patch.name };
    if (patch.brand !== undefined) product.brand = patch.brand;
    if (patch.category !== undefined) product.category = patch.category;
    if (patch.price !== undefined) product.price = patch.price;
    if (patch.compareAt !== undefined) {
      if (patch.compareAt === null) delete product.compareAt;
      else product.compareAt = patch.compareAt;
    }
    if (patch.stock !== undefined) product.stock = patch.stock;
    if (patch.shortDescription !== undefined) {
      product.shortDescription = { en: patch.shortDescription };
    }
    if (patch.description !== undefined) product.description = { en: patch.description };
    if (patch.featured !== undefined) product.featured = patch.featured;
    if (patch.curated !== undefined) product.curated = patch.curated;
    if (patch.image !== undefined && patch.image) product.images = [patch.image, ...product.images.slice(1)];
  }
  for (const created of state.createdProducts) {
    if (hidden.has(created.id)) continue;
    if (!products.some((product) => product.id === created.id)) products.push(created);
  }
}

export function applyCmsToBirds(birds: Bird[]): void {
  const state = readCms();
  for (let index = birds.length - 1; index >= 0; index -= 1) {
    const bird = birds[index];
    const patch = state.birds[bird.id];
    if (!patch) continue;
    if (patch.hidden) {
      birds.splice(index, 1);
      continue;
    }
    if (patch.name !== undefined) bird.name = { en: patch.name };
    if (patch.summary !== undefined) bird.summary = { en: patch.summary };
    if (patch.temperamentNote !== undefined) bird.temperamentNote = { en: patch.temperamentNote };
    if (patch.featured !== undefined) bird.featured = patch.featured;
  }
}

export function applyCmsToBirdMeta(meta: Record<string, BirdMeta>): void {
  const state = readCms();
  for (const [id, patch] of Object.entries(state.birds)) {
    if (patch.priceFrom === undefined && patch.tier === undefined) continue;
    const base: BirdMeta =
      meta[id] ??
      ({
        tier: 'mid',
        priceFrom: 0,
        spaceLevel: 'roomy',
        sizeLevel: 3,
        noiseLevel: 3,
        talkLevel: 3,
        minHabitat: { en: 'Confirmed with the showroom' },
      } satisfies BirdMeta);
    meta[id] = {
      ...base,
      ...(patch.priceFrom !== undefined ? { priceFrom: patch.priceFrom } : {}),
      ...(patch.tier !== undefined ? { tier: patch.tier } : {}),
    };
  }
}

export function applyCmsToArticles(articles: Article[]): void {
  const state = readCms();
  for (let index = articles.length - 1; index >= 0; index -= 1) {
    const article = articles[index];
    const patch = state.articles[article.id];
    if (!patch) continue;
    if (patch.hidden) {
      articles.splice(index, 1);
      continue;
    }
    if (patch.title !== undefined) article.title = { en: patch.title };
    if (patch.excerpt !== undefined) article.excerpt = { en: patch.excerpt };
    if (patch.readMinutes !== undefined) article.readMinutes = patch.readMinutes;
    if (patch.publishedAt !== undefined) article.publishedAt = patch.publishedAt;
  }
}
