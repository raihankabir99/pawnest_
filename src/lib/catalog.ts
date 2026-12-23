/**
 * Live product catalogue.
 *
 * Public reads come from Supabase when it is configured. The existing static
 * catalogue stays as the immediate/offline fallback, so the storefront keeps
 * working before the database has any published products. Only active rows are
 * requested and mapped; drafts and archived rows never enter the storefront
 * state, even when an Admin session is present in the browser.
 */
import { useEffect, useSyncExternalStore } from 'react';
import type {
  Bird,
  BirdMeta,
  BirdSize,
  Bilingual,
  CategoryId,
  GalleryItem,
  Product,
  ProductVariant,
  Spec,
  SpeciesFamily,
} from '../types';
import { categoryLabels, products as staticProducts } from '../data/products';
import { birds as catalogBirds } from '../data/birds';
import { birdMeta } from '../data/birdMeta';
import { isSupabaseConfigured, supabase } from './supabase';
import { orderSizes, sortImageRows, uniqueGalleryItems } from './catalogRules.mjs';
import {
  birdFromCatalogProduct,
  birdMetaFromCatalogProduct,
  isLiveItemType,
  itemTypeFromRow,
  mergeBirdWithSeed,
  normaliseLiveProfile,
} from './liveCatalogue.mjs';

type Row = Record<string, unknown>;

export interface CatalogCategory {
  id: string;
  slug: string;
  name: Bilingual;
  visible: boolean;
  sortOrder: number;
  archivedAt: string | null;
}

export type CatalogFallbackReason = 'not_configured' | 'empty' | 'mapping' | 'error' | null;

export interface CatalogState {
  products: Product[];
  categories: CatalogCategory[];
  gallery: GalleryItem[];
  source: 'static' | 'supabase';
  loading: boolean;
  loaded: boolean;
  error: string | null;
  fallbackReason: CatalogFallbackReason;
}

const EVENT = 'pawnest:catalog';

/** Snapshot of the shipped catalogue before any remote swap. */
const fallbackProducts = staticProducts.slice();
const fallbackCategories = Object.keys(categoryLabels).map((id, index) => ({
  id,
  slug: id,
  name: categoryLabels[id as CategoryId],
  visible: true,
  sortOrder: index,
  archivedAt: null,
})) as CatalogCategory[];
const fallbackGallery = buildStaticGallery(fallbackProducts);
const seedBirdsSnapshot: Bird[] = catalogBirds.slice();
const seedBirdMetaSnapshot: Record<string, BirdMeta> = { ...birdMeta };

function buildStaticGallery(catalog: Product[]): GalleryItem[] {
  const seenProducts = new Set<string>();
  const usedAssets = new Set<string>();
  const items: GalleryItem[] = [];
  for (const product of catalog) {
    if (!product?.id || seenProducts.has(product.id)) continue;
    const candidates = (product.images ?? []).filter((image) => typeof image === 'string' && image.trim());
    if (candidates.length === 0) continue;
    const assetKey = (src: string) => (src.trim().split(/[?#]/)[0].split('/').pop() ?? src)
      .replace(/-\d+\.(?:webp|jpe?g|png)$/i, '')
      .replace(/\.(?:webp|jpe?g|png)$/i, '')
      .toLowerCase();
    const image = candidates.find((candidate) => !usedAssets.has(assetKey(candidate))) ?? candidates[0];
    seenProducts.add(product.id);
    usedAssets.add(assetKey(image));
    items.push({ product, image });
  }
  return items;
}

let state: CatalogState = {
  products: fallbackProducts,
  categories: fallbackCategories,
  gallery: fallbackGallery,
  source: 'static',
  loading: false,
  loaded: false,
  error: null,
  fallbackReason: null,
};

let inFlight: Promise<void> | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function emit(): void {
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

function setState(next: Partial<CatalogState>): void {
  state = { ...state, ...next };
  emit();
}

/** Replaces the shared static array too, so pure helpers and old imports see live products. */
function swapStaticCatalog(next: Product[], categories: CatalogCategory[]): void {
  staticProducts.splice(0, staticProducts.length, ...next);
  for (const category of categories) {
    categoryLabels[category.id as CategoryId] = category.name;
  }
}

function restoreStaticCatalog(): void {
  staticProducts.splice(0, staticProducts.length, ...fallbackProducts);
  for (const category of fallbackCategories) {
    categoryLabels[category.id as CategoryId] = category.name;
  }
  restoreSeedBirds();
}

/**
 * Merges published catalogue items of type `bird` into the shared birds list
 * and matcher metadata. Seed birds stay; a catalogue bird with the same id
 * overrides it field by field without erasing existing profile information.
 */
function syncCatalogBirds(products: Product[]): void {
  const mapped = new Map<string, Bird>();
  for (const product of products) {
    const bird = birdFromCatalogProduct(product) as Bird | null;
    if (bird) mapped.set(bird.id, bird);
  }
  const nextBirds: Bird[] = seedBirdsSnapshot.map((seed) => {
    const live = mapped.get(seed.id);
    return live ? mergeBirdWithSeed(seed, live) : seed;
  });
  for (const [id, bird] of mapped) {
    if (!seedBirdsSnapshot.some((seed) => seed.id === id)) nextBirds.push(bird);
  }
  catalogBirds.splice(0, catalogBirds.length, ...nextBirds);

  for (const key of Object.keys(birdMeta)) delete birdMeta[key];
  for (const [id, meta] of Object.entries(seedBirdMetaSnapshot)) birdMeta[id] = meta;
  for (const product of products) {
    const meta = birdMetaFromCatalogProduct(product) as BirdMeta | null;
    if (meta) birdMeta[product.id] = { ...(birdMeta[product.id] ?? meta), ...meta };
  }
}

function restoreSeedBirds(): void {
  catalogBirds.splice(0, catalogBirds.length, ...seedBirdsSnapshot);
  for (const key of Object.keys(birdMeta)) delete birdMeta[key];
  for (const [id, meta] of Object.entries(seedBirdMetaSnapshot)) birdMeta[id] = meta;
}

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;
const num = (value: unknown, fallback = 0): number => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const bool = (value: unknown, fallback = false): boolean =>
  typeof value === 'boolean' ? value : fallback;

function localised(en: unknown, ar: unknown): Bilingual {
  const base: Bilingual = { en: str(en) };
  const arabic = str(ar);
  return arabic ? { ...base, ar: arabic } : base;
}

function localisedOptional(en: unknown, ar: unknown): Bilingual {
  const base = localised(en, ar);
  return base.en ? base : { en: '' };
}

function toSize(value: unknown): BirdSize | null {
  const size = str(value).trim().toLowerCase();
  return size === 'small' || size === 'medium' || size === 'large' ? size : null;
}

function specsFromJson(value: unknown): Spec[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as Row;
    const label = item.label && typeof item.label === 'object'
      ? localised((item.label as Row).en, (item.label as Row).ar)
      : localised(item.label, undefined);
    const val = item.value && typeof item.value === 'object'
      ? localised((item.value as Row).en, (item.value as Row).ar)
      : localised(item.value, undefined);
    return label.en && val.en ? [{ label, value: val }] : [];
  });
}

function badgesFromJson(value: unknown): Bilingual[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry === 'string') return entry.trim() ? [{ en: entry }] : [];
    if (entry && typeof entry === 'object') {
      const item = entry as Row;
      const text = localised(item.en, item.ar);
      return text.en ? [text] : [];
    }
    return [];
  });
}

function groupRows(rows: Row[], key: (row: Row) => string): Map<string, Row[]> {
  const map = new Map<string, Row[]>();
  for (const row of rows) {
    const id = key(row);
    if (!id) continue;
    const list = map.get(id);
    if (list) list.push(row);
    else map.set(id, [row]);
  }
  return map;
}

function mapRemoteCatalog(
  productRows: Row[],
  categoryRows: Row[],
  categoryLinks: Row[],
  imageRows: Row[],
  optionRows: Row[],
  optionValueRows: Row[],
  variantRows: Row[],
  inventoryRows: Row[],
): { products: Product[]; categories: CatalogCategory[]; gallery: GalleryItem[] } {
  const categories: CatalogCategory[] = categoryRows
    .filter((row) => row.archived_at == null && bool(row.visible, true))
    .map((row) => ({
      id: str(row.id),
      slug: str(row.slug) || str(row.id),
      name: localised(row.name_en, row.name_ar),
      visible: bool(row.visible, true),
      sortOrder: num(row.sort_order),
      archivedAt: row.archived_at == null ? null : str(row.archived_at),
    }))
    .filter((row) => row.id)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  const categoryMap = new Map(categories.map((category) => [category.id, category]));

  const linksByProduct = groupRows(categoryLinks, (row) => str(row.product_id));
  const imagesByProduct = groupRows(imageRows, (row) => str(row.product_id));
  const optionsByProduct = groupRows(optionRows, (row) => str(row.product_id));
  const valuesByOption = groupRows(optionValueRows, (row) => str(row.option_id));
  const variantsByProduct = groupRows(variantRows, (row) => str(row.product_id));
  const inventoryByProduct = groupRows(inventoryRows, (row) => str(row.product_id));

  const mappedProducts: Product[] = [];
  const productById = new Map<string, Product>();

  for (const row of productRows) {
    const id = str(row.id);
    if (!id) continue;
    const rawImages = sortImageRows(imagesByProduct.get(id) ?? [])
      .map((image) => str(image.url).trim())
      .filter(Boolean);
    if (rawImages.length === 0) continue;

    const links = (linksByProduct.get(id) ?? []).slice().sort((a, b) => {
      const primary = Number(bool(b.is_primary)) - Number(bool(a.is_primary));
      if (primary !== 0) return primary;
      return num(a.sort_order) - num(b.sort_order) || str(a.category_id).localeCompare(str(b.category_id));
    });
    const categoryIds = links
      .map((link) => str(link.category_id))
      .filter((categoryId) => categoryMap.has(categoryId));
    // A public item needs at least one valid visible category.
    if (categoryIds.length === 0) continue;
    const categoryId = categoryIds[0] as CategoryId;
    const categoryLabel = categoryMap.get(categoryId)?.name ?? categoryLabels[categoryId] ?? { en: categoryId };
    categoryLabels[categoryId] = categoryLabel;

    const inventory = inventoryByProduct.get(id) ?? [];
    const productInventory = inventory.find((item) => item.variant_id == null);
    const variantInventory = new Map(
      inventory.filter((item) => item.variant_id != null).map((item) => [str(item.variant_id), num(item.quantity)]),
    );
    const mode: 'product' | 'variant' = str(row.inventory_tracking_mode) === 'variant' ? 'variant' : 'product';

    const productOptions = (optionsByProduct.get(id) ?? [])
      .filter((option) => bool(option.active, true))
      .sort((a, b) => num(a.sort_order) - num(b.sort_order));
    const sizeOption = productOptions.find((option) => str(option.option_key) === 'size');
    const productModeSizes = sizeOption
      ? orderSizes((valuesByOption.get(str(sizeOption.id)) ?? [])
          .filter((value) => bool(value.active, true))
          .map((value) => str(value.value_code)))
      : [];

    const variants: ProductVariant[] = (variantsByProduct.get(id) ?? [])
      .map((variant) => ({
        id: str(variant.id),
        sku: str(variant.sku),
        optionValues: variant.option_values && typeof variant.option_values === 'object'
          ? Object.fromEntries(Object.entries(variant.option_values as Row).map(([key, value]) => [key, str(value)]))
          : {},
        price: variant.price == null ? null : num(variant.price),
        priceAdjustment: num(variant.price_adjustment),
        active: bool(variant.active, true),
        stock: variantInventory.get(str(variant.id)) ?? 0,
        sortOrder: num(variant.sort_order),
      }))
      .filter((variant) => variant.id)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.sku.localeCompare(b.sku));

    const activeVariants = variants.filter((variant) => variant.active);
    const variantSizes = orderSizes(
      activeVariants.map((variant) => variant.optionValues.size).filter(Boolean),
    ) as BirdSize[];
    const sizes = mode === 'variant' ? variantSizes : (productModeSizes as BirdSize[]);
    const stock = mode === 'variant'
      ? activeVariants.reduce((total, variant) => total + Math.max(0, variant.stock), 0)
      : Math.max(0, num(productInventory?.quantity));

    const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata as Row : {};
    const fitsSpecies = Array.isArray(metadata.fitsSpecies)
      ? (metadata.fitsSpecies as SpeciesFamily[])
      : undefined;
    const bundleAddOnIds = Array.isArray(metadata.bundleAddOnIds)
      ? (metadata.bundleAddOnIds as unknown[]).map(String)
      : undefined;

    const productType = itemTypeFromRow(row) as Product['productType'];
    const live = isLiveItemType(productType) && (metadata as Row).live
      ? normaliseLiveProfile((metadata as Row).live)
      : undefined;

    const product: Product = {
      id,
      sku: str(row.sku),
      name: localised(row.name_en, row.name_ar),
      category: categoryId,
      productType,
      ...(str(row.created_at) ? { createdAt: str(row.created_at) } : {}),
      ...(live ? { live } : {}),
      ...(str(row.species_group) ? { speciesGroup: str(row.species_group) as Product['speciesGroup'] } : {}),
      ...(str(row.accessory_group) ? { accessoryGroup: str(row.accessory_group) as Product['accessoryGroup'] } : {}),
      ...(str(row.brand).trim() ? { brand: str(row.brand).trim() } : {}),
      price: num(row.regular_price),
      ...(row.compare_at_price == null ? {} : { compareAt: num(row.compare_at_price) }),
      images: rawImages,
      shortDescription: localisedOptional(row.short_description_en, row.short_description_ar),
      description: localisedOptional(row.description_en, row.description_ar),
      specs: specsFromJson(row.specs_json),
      ...(sizes.length > 0 ? { sizes } : {}),
      rating: num(row.rating),
      reviewCount: num(row.review_count),
      stock,
      badges: badgesFromJson(row.badges_json),
      featured: bool(row.featured),
      curated: bool(row.curated),
      inventoryMode: mode,
      ...(mode === 'variant' ? { variants: activeVariants } : {}),
      ...(bundleAddOnIds && bundleAddOnIds.length > 0 ? { bundleAddOnIds } : {}),
      ...(fitsSpecies && fitsSpecies.length > 0 ? { fitsSpecies } : {}),
    };
    mappedProducts.push(product);
    productById.set(id, product);
  }

  const galleryPool: GalleryItem[] = [];
  const galleryRows = imageRows.slice().sort((a, b) => {
    const order = num(a.sort_order) - num(b.sort_order);
    if (order !== 0) return order;
    const created = str(a.created_at).localeCompare(str(b.created_at));
    if (created !== 0) return created;
    return str(a.id).localeCompare(str(b.id));
  });
  for (const row of galleryRows) {
    if (!bool(row.visible_in_gallery)) continue;
    const productId = str(row.product_id);
    const product = productById.get(productId);
    const image = str(row.url).trim();
    if (!product || !image) continue;
    galleryPool.push({ product, image, imageId: str(row.id) || undefined });
  }

  return { products: mappedProducts, categories, gallery: uniqueGalleryItems(galleryPool) };
}

async function loadCatalog(force = false): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    if (!state.loaded) {
      setState({
        loaded: true,
        loading: false,
        source: 'static',
        fallbackReason: 'not_configured',
        error: 'Supabase is not configured in this build.',
      });
    }
    return;
  }
  if (!force && state.loaded) return;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    setState({ loading: true, error: null, fallbackReason: null });
    try {
      const [productsRes, categoriesRes, linksRes, imagesRes, optionsRes, valuesRes, variantsRes, inventoryRes] =
        await Promise.all([
          supabase.from('products').select('*').eq('status', 'active').order('featured', { ascending: false }).order('created_at', { ascending: true }),
          supabase.from('categories').select('*').order('sort_order', { ascending: true }),
          supabase.from('product_categories').select('*'),
          supabase.from('product_images').select('*'),
          supabase.from('product_options').select('*'),
          supabase.from('product_option_values').select('*'),
          supabase.from('product_variants').select('*'),
          supabase.from('inventory').select('*'),
        ]);

      const firstError = productsRes.error || categoriesRes.error || linksRes.error ||
        imagesRes.error || optionsRes.error || valuesRes.error || variantsRes.error || inventoryRes.error;
      if (firstError) throw firstError;
      const rows = (productsRes.data ?? []) as Row[];
      if (rows.length === 0) {
        restoreStaticCatalog();
        setState({
          products: [],
          categories: mapRemoteCatalog(
            [],
            (categoriesRes.data ?? []) as Row[],
            [],
            [],
            [],
            [],
            [],
            [],
          ).categories,
          gallery: [],
          source: 'supabase',
          loading: false,
          loaded: true,
          fallbackReason: null,
          error: null,
        });
        return;
      }

      // Public policy filters these rows for anon. Explicitly reject rows that
      // are not active when an Admin session is reading the storefront.
      const activeRows = rows.filter((row) => str(row.status, 'active') === 'active');
      const mapped = mapRemoteCatalog(
        activeRows,
        (categoriesRes.data ?? []) as Row[],
        (linksRes.data ?? []) as Row[],
        (imagesRes.data ?? []) as Row[],
        (optionsRes.data ?? []) as Row[],
        (valuesRes.data ?? []) as Row[],
        (variantsRes.data ?? []) as Row[],
        (inventoryRes.data ?? []) as Row[],
      );

      if (mapped.products.length === 0) {
        restoreStaticCatalog();
        setState({
          products: [],
          categories: mapped.categories,
          gallery: [],
          source: 'supabase',
          loading: false,
          loaded: true,
          fallbackReason: 'mapping',
          error: 'Active products could not be shown. Each needs an active category and at least one image.',
        });
        return;
      }

      swapStaticCatalog(mapped.products, mapped.categories);
      syncCatalogBirds(mapped.products);
      setState({
        products: mapped.products,
        categories: mapped.categories,
        gallery: mapped.gallery,
        source: 'supabase',
        loading: false,
        loaded: true,
        error: null,
        fallbackReason: null,
      });
    } catch (error) {
      restoreStaticCatalog();
      setState({
        products: fallbackProducts,
        categories: fallbackCategories,
        gallery: fallbackGallery,
        source: 'static',
        loading: false,
        loaded: true,
        fallbackReason: 'error',
        error: error instanceof Error ? error.message : 'Catalogue could not be loaded.',
      });
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

export function ensureCatalogLoaded(): Promise<void> {
  return loadCatalog(false);
}

export function refreshCatalog(): Promise<void> {
  return loadCatalog(true);
}

export function readCatalog(): CatalogState {
  return state;
}

function subscribe(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

export function useCatalog(): CatalogState {
  useEffect(() => {
    void ensureCatalogLoaded();
    const retryWhenOnline = () => {
      if (state.error) void refreshCatalog();
    };
    window.addEventListener('online', retryWhenOnline);
    return () => window.removeEventListener('online', retryWhenOnline);
  }, []);
  return useSyncExternalStore(subscribe, readCatalog, readCatalog);
}

/** Exposed for tests and callers that need the pure static Gallery mapping. */
export { buildStaticGallery, mapRemoteCatalog };
