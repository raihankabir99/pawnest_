/**
 * Owner-only catalogue writes.
 *
 * Every request uses the signed-in Admin session. RLS on the server enforces
 * `is_admin()`; this module never uses a service-role key. Image files go to
 * the existing `catalog-images` bucket and stock changes go through the
 * approved inventory functions only.
 */
import { supabase, isSupabaseConfigured } from './supabase';
import { uuid } from './ids';
import {
  imageExtension,
  isValidProductId,
  isValidSku,
  normaliseProductBrand,
  slugifyProductId,
  validateImageFile,
} from './catalogRules.mjs';
import type { BirdSize, CatalogueItemType } from '../types';
import {
  BIRD_FAMILIES,
  isLiveItemType,
  itemTypeFromRow,
  normaliseItemType,
  normaliseLiveProfile,
  speciesGroupForItemType,
} from './liveCatalogue.mjs';

type Row = Record<string, unknown>;

export interface AdminCategoryRow {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string | null;
  visible: boolean;
  sort_order: number;
  archived_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AdminProductRow {
  id: string;
  slug: string;
  sku: string;
  name_en: string;
  name_ar: string | null;
  short_description_en: string | null;
  short_description_ar: string | null;
  description_en: string | null;
  description_ar: string | null;
  brand: string | null;
  product_type: string | null;
  metadata?: unknown;
  regular_price: number;
  compare_at_price: number | null;
  status: 'draft' | 'active' | 'archived';
  featured: boolean;
  curated: boolean;
  inventory_tracking_mode: 'product' | 'variant';
  species_group: string | null;
  accessory_group: string | null;
  specs_json?: unknown;
  badges_json?: unknown;
  archived_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AdminProductCategoryRow {
  product_id: string;
  category_id: string;
  is_primary: boolean;
  sort_order: number;
}

export interface AdminImageRow {
  id: string;
  product_id: string;
  url: string;
  storage_path: string | null;
  alt_en: string | null;
  alt_ar: string | null;
  sort_order: number;
  is_primary: boolean;
  visible_in_gallery?: boolean;
  created_at?: string;
}

export interface AdminOptionRow {
  id: string;
  product_id: string;
  option_key: string;
  name_en: string;
  name_ar: string | null;
  required: boolean;
  sort_order: number;
  active: boolean;
}

export interface AdminOptionValueRow {
  id: string;
  option_id: string;
  value_code: string;
  label_en: string;
  label_ar: string | null;
  sort_order: number;
  active: boolean;
}

export interface AdminVariantRow {
  id: string;
  product_id: string;
  sku: string;
  name_en: string | null;
  name_ar: string | null;
  option_values: Record<string, string>;
  price: number | null;
  price_adjustment: number;
  active: boolean;
  sort_order: number;
}

export interface AdminInventoryRow {
  id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  low_stock_threshold: number;
}

export interface AdminCatalogSnapshot {
  products: AdminProductRow[];
  categories: AdminCategoryRow[];
  productCategories: AdminProductCategoryRow[];
  images: AdminImageRow[];
  options: AdminOptionRow[];
  optionValues: AdminOptionValueRow[];
  variants: AdminVariantRow[];
  inventory: AdminInventoryRow[];
  galleryFieldSupported: boolean;
}

export interface LivePetInput {
  species: string;
  family: string;
  latinName: string;
  ageLabel: string;
  size: string;
  sizeText: string;
  availability: string;
  vocal: string;
  temperament: string;
  lifespan: string;
  origin: string;
  temperamentNote: string;
  diet: string;
  care: string;
  health: string;
  minHabitat: string;
  tier: string;
  noiseLevel: string;
  talkLevel: string;
  traits: string;
}

export interface ProductInput {
  itemType: CatalogueItemType;
  live: LivePetInput;
  id: string;
  sku: string;
  nameEn: string;
  nameAr: string;
  shortEn: string;
  shortAr: string;
  descEn: string;
  descAr: string;
  brand: string;
  categoryId: string;
  price: number;
  compareAt: number | null;
  status: 'draft' | 'active' | 'archived';
  featured: boolean;
  curated: boolean;
  inventoryMode: 'product' | 'variant';
  speciesGroup: string;
  accessoryGroup: string;
}

function client() {
  if (!supabase || !isSupabaseConfigured) throw new Error('Supabase is not configured in this build.');
  return supabase;
}

async function requireUser() {
  const db = client();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) throw new Error('Sign in with an Admin account first.');
  return data.user;
}

function errorMessage(error: unknown): string {
  if (!error) return 'Unknown error';
  if (typeof error === 'string') return error;
  const record = error as { message?: string; details?: string; hint?: string };
  return record.message || record.details || record.hint || 'Unknown error';
}

function isMissingColumn(error: unknown, column: string): boolean {
  const record = error as { code?: string; message?: string } | null;
  return record?.code === 'PGRST204' || new RegExp(column, 'i').test(record?.message ?? '');
}

/** Reads the complete catalogue for the Admin screen. RLS limits rows to staff. */
export async function fetchAdminCatalog(): Promise<AdminCatalogSnapshot> {
  const db = client();
  const [products, categories, links, images, options, values, variants, inventory, galleryProbe] =
    await Promise.all([
      db.from('products').select('*').order('updated_at', { ascending: false }),
      db.from('categories').select('*').order('sort_order', { ascending: true }).order('name_en', { ascending: true }),
      db.from('product_categories').select('*'),
      db.from('product_images').select('*').order('sort_order', { ascending: true }),
      db.from('product_options').select('*').order('sort_order', { ascending: true }),
      db.from('product_option_values').select('*').order('sort_order', { ascending: true }),
      db.from('product_variants').select('*').order('sort_order', { ascending: true }),
      db.from('inventory').select('*'),
      db.from('product_images').select('id, visible_in_gallery').limit(1),
    ]);
  const firstError = products.error || categories.error || links.error || images.error ||
    options.error || values.error || variants.error || inventory.error;
  if (firstError) throw new Error(errorMessage(firstError));

  return {
    products: (products.data ?? []) as AdminProductRow[],
    categories: (categories.data ?? []) as AdminCategoryRow[],
    productCategories: (links.data ?? []) as AdminProductCategoryRow[],
    images: (images.data ?? []) as AdminImageRow[],
    options: (options.data ?? []) as AdminOptionRow[],
    optionValues: (values.data ?? []) as AdminOptionValueRow[],
    variants: (variants.data ?? []) as AdminVariantRow[],
    inventory: (inventory.data ?? []) as AdminInventoryRow[],
    galleryFieldSupported: !galleryProbe.error,
  };
}

export function suggestedProductId(name: string): string {
  return slugifyProductId(name);
}

/** Reads the saved item type and live profile back into an Admin form. */
export function itemTypeForAdmin(row: Pick<AdminProductRow, 'product_type' | 'species_group'>): CatalogueItemType {
  return itemTypeFromRow({ product_type: row.product_type, species_group: row.species_group }) as CatalogueItemType;
}

export async function saveProduct(input: ProductInput, isNew: boolean): Promise<AdminProductRow> {
  const db = client();
  const user = await requireUser();
  const id = isNew ? slugifyProductId(input.id || input.nameEn) : input.id;
  if (!isValidProductId(id)) throw new Error('Product ID must use lowercase letters, numbers and single hyphens.');
  const sku = input.sku.trim();
  if (!isValidSku(sku)) throw new Error('SKU must be 2–64 letters, numbers, dots, hyphens or underscores.');
  if (!input.nameEn.trim()) throw new Error('English product name is required.');
  if (!input.categoryId) throw new Error('Choose a category.');
  const price = Number(input.price);
  if (!Number.isFinite(price) || price < 0) throw new Error('Regular price must be 0 or more.');
  const compareAt = input.compareAt == null || Number.isNaN(Number(input.compareAt))
    ? null
    : Number(input.compareAt);
  if (compareAt != null && compareAt < price) throw new Error('Compare-at price must be at least the regular price.');

  const { data: category, error: categoryError } = await db
    .from('categories')
    .select('id')
    .eq('id', input.categoryId)
    .single();
  if (categoryError || !category) throw new Error('Choose an existing category.');

  const itemType = normaliseItemType(input.itemType);
  const liveType = isLiveItemType(itemType);
  const inventoryMode: 'product' | 'variant' = liveType ? 'product' : input.inventoryMode;
  if (itemType === 'bird' && !BIRD_FAMILIES.includes(String(input.live?.family ?? '').trim())) {
    throw new Error('Choose a bird species / family.');
  }
  if (liveType && price < 0) throw new Error('Price must be 0 or more.');

  let current: Row | null = null;
  if (!isNew) {
    const { data: currentRow, error: currentError } = await db
      .from('products')
      .select('inventory_tracking_mode, status, metadata')
      .eq('id', id)
      .single();
    if (currentError) throw new Error(errorMessage(currentError));
    current = currentRow as Row;
    if (current.inventory_tracking_mode !== inventoryMode) {
      // A mode change is refused while the product is published. If this same
      // save unpublishes it, store that first so the owner does not have to
      // save twice.
      if (current.status === 'active' && input.status !== 'active') {
        const { error: statusError } = await db
          .from('products')
          .update({ status: input.status, updated_by: user.id, updated_at: new Date().toISOString() })
          .eq('id', id);
        if (statusError) throw new Error(errorMessage(statusError));
      }
      const { error: modeError } = await db.rpc('set_product_inventory_mode', {
        p_product_id: id,
        p_mode: inventoryMode,
      });
      if (modeError) throw new Error(errorMessage(modeError));
    }
  }

  const metadata: Row = current && current.metadata && typeof current.metadata === 'object'
    ? { ...(current.metadata as Row) }
    : {};
  if (liveType) {
    const liveInput = input.live ?? ({} as LivePetInput);
    metadata.live = normaliseLiveProfile({
      ...liveInput,
      traits: String(liveInput.traits ?? '')
        .split(/[,\n]/)
        .map((trait) => trait.trim())
        .filter(Boolean),
    });
  } else {
    delete metadata.live;
  }

  const row: Row = {
    slug: id,
    sku,
    name_en: input.nameEn.trim(),
    name_ar: input.nameAr.trim() || null,
    short_description_en: input.shortEn.trim() || null,
    short_description_ar: input.shortAr.trim() || null,
    description_en: input.descEn.trim() || null,
    description_ar: input.descAr.trim() || null,
    brand: normaliseProductBrand(input.brand),
    product_type: itemType,
    regular_price: price,
    compare_at_price: compareAt,
    status: input.status,
    featured: Boolean(input.featured),
    curated: Boolean(input.curated),
    species_group: liveType ? speciesGroupForItemType(itemType) : (input.speciesGroup || null),
    accessory_group: liveType ? null : (input.accessoryGroup || null),
    metadata,
    updated_by: user.id,
    updated_at: new Date().toISOString(),
  };
  if (isNew) {
    row.id = id;
    row.inventory_tracking_mode = inventoryMode;
    row.created_by = user.id;
    row.specs_json = [];
    row.badges_json = [];
  }

  let saved: Row;
  if (isNew) {
    const { data, error } = await db.from('products').insert(row).select('*').single();
    if (error) throw new Error(errorMessage(error));
    saved = data as Row;
  } else {
    const { data, error } = await db.from('products').update(row).eq('id', id).select('*').single();
    if (error) throw new Error(errorMessage(error));
    saved = data as Row;
  }

  const { error: clearError } = await db.from('product_categories').delete().eq('product_id', id);
  if (clearError) throw new Error(errorMessage(clearError));
  const { error: linkError } = await db.from('product_categories').insert({
    product_id: id,
    category_id: input.categoryId,
    is_primary: true,
    sort_order: 0,
  });
  if (linkError) throw new Error(errorMessage(linkError));

  return saved as unknown as AdminProductRow;
}

export async function setProductStatus(id: string, status: AdminProductRow['status']): Promise<void> {
  const db = client();
  const user = await requireUser();
  const { error } = await db
    .from('products')
    .update({ status, updated_by: user.id, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function updateProductBrand(id: string, brand: string): Promise<void> {
  const db = client();
  const user = await requireUser();
  const { error } = await db
    .from('products')
    .update({ brand: normaliseProductBrand(brand), updated_by: user.id, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

/**
 * Checks whether another image row still points at a Storage object.
 * Fails safe: when the check fails, the file is kept.
 */
async function storagePathStillReferenced(path: string): Promise<{ referenced: boolean; warning?: string }> {
  const { data, error } = await client()
    .from('product_images')
    .select('id')
    .eq('storage_path', path)
    .limit(1);
  if (error) {
    return {
      referenced: true,
      warning: `Could not verify whether the image file is shared, so it was kept: ${errorMessage(error)}`,
    };
  }
  return { referenced: Array.isArray(data) && data.length > 0 };
}

export async function deleteProduct(id: string): Promise<{ removedFiles: number; warning?: string }> {
  const db = client();
  const { data: images, error: imageError } = await db
    .from('product_images')
    .select('storage_path')
    .eq('product_id', id);
  if (imageError) throw new Error(errorMessage(imageError));
  const paths = ((images ?? []) as Row[]).map((row) => row.storage_path).filter((path): path is string => typeof path === 'string' && path.length > 0);
  const { error } = await db.from('products').delete().eq('id', id);
  if (error) {
    if (/foreign key|violates/i.test(error.message)) {
      throw new Error('This product is used by an order or inventory record. Archive it instead.');
    }
    throw new Error(errorMessage(error));
  }
  let removed = 0;
  const warnings: string[] = [];
  for (const path of paths) {
    const check = await storagePathStillReferenced(path);
    if (check.referenced) {
      warnings.push(check.warning ?? `Product deleted, but image file ${path} is still used by another product and was kept.`);
      continue;
    }
    const { error: storageError } = await db.storage.from('catalog-images').remove([path]);
    if (storageError) warnings.push(`Product deleted, but one image file could not be removed: ${errorMessage(storageError)}`);
    else removed += 1;
  }
  return { removedFiles: removed, ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}) };
}

/* ------------------------------------------------------------------ *\
 * Categories
 * \* ------------------------------------------------------------------ */

export async function saveCategory(input: {
  id?: string;
  nameEn: string;
  nameAr: string;
  visible: boolean;
  sortOrder: number;
}): Promise<AdminCategoryRow> {
  const db = client();
  const nameEn = input.nameEn.trim();
  if (!nameEn) throw new Error('English category name is required.');
  const id = input.id || slugifyProductId(nameEn);
  if (!isValidProductId(id)) throw new Error('Category ID must use lowercase letters, numbers and single hyphens.');
  const row = {
    id,
    slug: id,
    name_en: nameEn,
    name_ar: input.nameAr.trim() || null,
    visible: Boolean(input.visible),
    sort_order: Number.isFinite(Number(input.sortOrder)) ? Number(input.sortOrder) : 0,
  };
  const { data, error } = await db.from('categories').upsert(row, { onConflict: 'id' }).select('*').single();
  if (error) throw new Error(errorMessage(error));
  return data as AdminCategoryRow;
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<void> {
  const db = client();
  const { error } = await db
    .from('categories')
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteCategory(id: string): Promise<void> {
  const db = client();
  const { error } = await db.from('categories').delete().eq('id', id);
  if (error) {
    if (/foreign key|violates/i.test(error.message)) throw new Error('This category is used by products or sub-categories. Archive it instead.');
    throw new Error(errorMessage(error));
  }
}

/* ------------------------------------------------------------------ *\
 * Images
 * \* ------------------------------------------------------------------ */

function publicImageUrl(path: string): string {
  return client().storage.from('catalog-images').getPublicUrl(path).data.publicUrl;
}

function imagePathFor(productId: string, type: string): string {
  return `products/${productId}/${uuid()}.${imageExtension(type)}`;
}

export async function uploadProductImage(
  productId: string,
  file: File,
  options: { altEn?: string; altAr?: string; sortOrder?: number; isPrimary?: boolean; galleryFieldSupported?: boolean } = {},
): Promise<AdminImageRow> {
  const check = validateImageFile(file);
  if (!check.ok) throw new Error(check.error);
  const db = client();
  const path = imagePathFor(productId, check.type);
  const { error: uploadError } = await db.storage.from('catalog-images').upload(path, file, {
    contentType: check.type,
    cacheControl: '3600',
    upsert: false,
  });
  if (uploadError) throw new Error(errorMessage(uploadError));
  const row: Row = {
    product_id: productId,
    url: publicImageUrl(path),
    storage_path: path,
    alt_en: options.altEn?.trim() || null,
    alt_ar: options.altAr?.trim() || null,
    sort_order: options.sortOrder ?? 0,
    is_primary: Boolean(options.isPrimary),
  };
  if (options.galleryFieldSupported) row.visible_in_gallery = false;
  let result = await db.from('product_images').insert(row).select('*').single();
  if (result.error && options.galleryFieldSupported && isMissingColumn(result.error, 'visible_in_gallery')) {
    delete row.visible_in_gallery;
    result = await db.from('product_images').insert(row).select('*').single();
  }
  if (result.error) {
    await db.storage.from('catalog-images').remove([path]);
    throw new Error(errorMessage(result.error));
  }
  return result.data as AdminImageRow;
}

export async function replaceProductImage(image: AdminImageRow, file: File): Promise<AdminImageRow> {
  const check = validateImageFile(file);
  if (!check.ok) throw new Error(check.error);
  const db = client();
  const newPath = imagePathFor(image.product_id, check.type);
  const { error: uploadError } = await db.storage.from('catalog-images').upload(newPath, file, {
    contentType: check.type,
    cacheControl: '3600',
    upsert: false,
  });
  if (uploadError) throw new Error(errorMessage(uploadError));
  const { data, error } = await db
    .from('product_images')
    .update({ url: publicImageUrl(newPath), storage_path: newPath })
    .eq('id', image.id)
    .select('*')
    .single();
  if (error) {
    await db.storage.from('catalog-images').remove([newPath]);
    throw new Error(errorMessage(error));
  }
  if (image.storage_path && image.storage_path !== newPath) {
    const check = await storagePathStillReferenced(image.storage_path);
    if (!check.referenced) {
      await db.storage.from('catalog-images').remove([image.storage_path]);
    }
  }
  return data as AdminImageRow;
}

export async function updateProductImageMeta(
  id: string,
  patch: { altEn?: string; altAr?: string },
): Promise<void> {
  const db = client();
  const { error } = await db
    .from('product_images')
    .update({
      ...(patch.altEn !== undefined ? { alt_en: patch.altEn.trim() || null } : {}),
      ...(patch.altAr !== undefined ? { alt_ar: patch.altAr.trim() || null } : {}),
    })
    .eq('id', id);
  if (error) throw new Error(errorMessage(error));
}

export async function setPrimaryImage(productId: string, imageId: string): Promise<void> {
  const db = client();
  const { error: clearError } = await db
    .from('product_images')
    .update({ is_primary: false })
    .eq('product_id', productId);
  if (clearError) throw new Error(errorMessage(clearError));
  const { error } = await db.from('product_images').update({ is_primary: true }).eq('id', imageId);
  if (error) throw new Error(errorMessage(error));
}

export async function reorderProductImages(productId: string, orderedIds: string[]): Promise<void> {
  const db = client();
  for (let index = 0; index < orderedIds.length; index += 1) {
    const { error } = await db
      .from('product_images')
      .update({ sort_order: index })
      .eq('id', orderedIds[index])
      .eq('product_id', productId);
    if (error) throw new Error(errorMessage(error));
  }
}

export async function deleteProductImage(image: AdminImageRow): Promise<{ warning?: string }> {
  const db = client();
  const { error } = await db.from('product_images').delete().eq('id', image.id);
  if (error) throw new Error(errorMessage(error));
  if (!image.storage_path) return {};
  const check = await storagePathStillReferenced(image.storage_path);
  if (check.referenced) {
    return {
      warning: check.warning ?? 'Image record deleted, but the file is still used by another product and was kept.',
    };
  }
  const { error: storageError } = await db.storage.from('catalog-images').remove([image.storage_path]);
  if (storageError) {
    return { warning: `Image record deleted, but the file could not be removed: ${errorMessage(storageError)}` };
  }
  return {};
}

export async function setGalleryVisibility(imageId: string, visible: boolean): Promise<void> {
  const db = client();
  const { error } = await db
    .from('product_images')
    .update({ visible_in_gallery: visible })
    .eq('id', imageId);
  if (error) {
    if (isMissingColumn(error, 'visible_in_gallery')) {
      throw new Error('The Gallery migration is not applied. Approve and apply 20261217090000_catalog_gallery_and_admin.sql first.');
    }
    throw new Error(errorMessage(error));
  }
}

/* ------------------------------------------------------------------ *\
 * Variants and inventory
 * \* ------------------------------------------------------------------ */

const SIZE_LABELS: Record<BirdSize, { en: string; ar: string; order: number }> = {
  small: { en: 'Small', ar: 'صغير', order: 1 },
  medium: { en: 'Medium', ar: 'متوسط', order: 2 },
  large: { en: 'Large', ar: 'كبير', order: 3 },
};

async function ensureSizeOption(productId: string): Promise<{ optionId: string; values: Map<string, string> }> {
  const db = client();
  const { data: option, error: optionError } = await db
    .from('product_options')
    .upsert({
      product_id: productId,
      option_key: 'size',
      name_en: 'Size',
      name_ar: 'المقاس',
      required: true,
      sort_order: 0,
      active: true,
    }, { onConflict: 'product_id,option_key' })
    .select('*')
    .single();
  if (optionError) throw new Error(errorMessage(optionError));
  const optionId = String((option as Row).id);
  const rows = (Object.keys(SIZE_LABELS) as BirdSize[]).map((size) => ({
    option_id: optionId,
    value_code: size,
    label_en: SIZE_LABELS[size].en,
    label_ar: SIZE_LABELS[size].ar,
    sort_order: SIZE_LABELS[size].order,
    active: true,
  }));
  const { data: values, error: valuesError } = await db
    .from('product_option_values')
    .upsert(rows, { onConflict: 'option_id,value_code' })
    .select('*');
  if (valuesError) throw new Error(errorMessage(valuesError));
  const map = new Map<string, string>();
  for (const value of (values ?? []) as Row[]) map.set(String(value.value_code), String(value.id));
  return { optionId, values: map };
}

export async function addSizeVariant(productId: string, size: BirdSize, sku: string): Promise<AdminVariantRow> {
  if (!(size in SIZE_LABELS)) throw new Error('Choose a size.');
  const cleanSku = sku.trim();
  if (!isValidSku(cleanSku)) throw new Error('Variant SKU must be 2–64 letters, numbers, dots, hyphens or underscores.');
  const db = client();
  await ensureSizeOption(productId);
  const { data, error } = await db
    .from('product_variants')
    .insert({
      product_id: productId,
      sku: cleanSku,
      name_en: `Size: ${SIZE_LABELS[size].en}`,
      name_ar: `المقاس: ${SIZE_LABELS[size].ar}`,
      option_values: { size },
      price_adjustment: 0,
      active: true,
      sort_order: SIZE_LABELS[size].order,
    })
    .select('*')
    .single();
  if (error) throw new Error(errorMessage(error));
  return data as AdminVariantRow;
}

export async function setVariantActive(variantId: string, active: boolean): Promise<void> {
  const db = client();
  const { error } = await db.from('product_variants').update({ active }).eq('id', variantId);
  if (error) throw new Error(errorMessage(error));
}

export async function deleteVariant(variantId: string): Promise<void> {
  const db = client();
  const { error } = await db.from('product_variants').delete().eq('id', variantId);
  if (error) {
    if (/foreign key|violates/i.test(error.message)) throw new Error('This variant is used by an order. Deactivate it instead.');
    throw new Error(errorMessage(error));
  }
}

export async function adjustStock(
  productId: string,
  variantId: string | null,
  delta: number,
  reason: string,
): Promise<{ newQuantity: number; previousQuantity: number; movementType: string }> {
  if (!Number.isInteger(delta) || delta === 0) throw new Error('Enter a non-zero whole-number stock change.');
  if (reason.trim().length < 2) throw new Error('Enter a reason for the stock change.');
  const db = client();
  const { data, error } = await db.rpc('inventory_adjust_stock', {
    p_product_id: productId,
    p_variant_id: variantId,
    p_delta: delta,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(errorMessage(error));
  const result = (data ?? {}) as Row;
  return {
    newQuantity: Number(result.new_quantity) || 0,
    previousQuantity: Number(result.previous_quantity) || 0,
    movementType: String(result.movement_type || ''),
  };
}
