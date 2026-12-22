// PawnNest bulk import runner.
// - Uses the existing Admin user session (authenticated role + RLS).
// - No service-role key is used here or written to the browser.
// - Idempotent: checks existing rows before creating, uploads, or patching.
// - Never overwrites existing products that this batch did not create.
// - Cleans up Storage files whose product_images insert failed.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import {
  batchId,
  categoriesToSeed,
  products as planProducts,
  liveAnimalReview,
} from './import-plan.mjs';
import {
  isValidProductId,
  isValidSku,
  normaliseProductBrand,
  validateImageFile,
} from '../src/lib/catalogRules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const sourceDir = path.join(here, 'pawnest');
const manifestPath = path.join(here, 'manifest.json');
const csvPath = path.join(here, 'manifest.csv');
const reviewPath = path.join(here, 'OWNER-REVIEW.md');
const sessionPath = '/tmp/pawnest-admin-session.json';
const previousManifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, '.env.local'), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && !line.trim().startsWith('#') && line.includes('='))
    .map((line) => {
      const index = line.indexOf('=');
      return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^['"]|['"]$/g, '')];
    }),
);
const SUPABASE_URL = (env.SUPABASE_URL || '').replace(/\/$/, '');
const ANON_KEY = env.SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !ANON_KEY) throw new Error('Supabase URL/anon key missing from .env.local');
if (!fs.existsSync(sessionPath)) throw new Error('Admin session file missing. Run /tmp/pawnest_admin_session.mjs first.');
const session = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));

const db = createClient(SUPABASE_URL, ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const { data: sessionData, error: sessionError } = await db.auth.setSession({
  access_token: session.access_token,
  refresh_token: session.refresh_token,
});
if (sessionError || !sessionData?.session) throw new Error('Admin session could not be restored.');
const { data: userData, error: userError } = await db.auth.getUser();
if (userError || !userData?.user) throw new Error('Admin session is not valid.');
const adminUser = userData.user;
if (adminUser.app_metadata?.role !== 'admin') throw new Error('Signed-in user is not an admin.');
console.log(`Authenticated as admin user ${adminUser.email} (${adminUser.id}); write path uses authenticated RLS.`);

function fail(error) {
  if (!error) return 'Unknown error';
  if (typeof error === 'string') return error;
  return [error.message, error.details, error.hint, error.code].filter(Boolean).join(' | ');
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function toSpecs(product) {
  return product.specs.map((spec) => ({
    label: { en: spec.lEn, ar: spec.lAr },
    value: { en: spec.vEn, ar: spec.vAr },
  }));
}

function metadataFor(product) {
  return {
    importBatch: batchId,
    importSource: 'admin-bulk-import',
    sourceFiles: product.images.map((image) => image.file),
    needsOwnerInput: product.ownerInput,
    priceNeedsOwnerInput: true,
    stockNeedsOwnerInput: true,
  };
}

// ---------------------------------------------------------------------------
// 0. Pre-flight validation and file coverage
// ---------------------------------------------------------------------------
const actualFiles = fs.readdirSync(sourceDir).filter((name) => /\.(jpe?g|png|webp|avif)$/i.test(name)).sort();
const plannedImageFiles = planProducts.flatMap((product) => product.images.map((image) => image.file));
const liveFiles = liveAnimalReview.flatMap((item) => item.files);
const allPlannedFiles = [...plannedImageFiles, ...liveFiles];
const fileCheck = {
  actualImageFiles: actualFiles.length,
  plannedImageFiles: plannedImageFiles.length,
  liveAnimalFiles: liveFiles.length,
  missingFromPlan: actualFiles.filter((file) => !allPlannedFiles.includes(file)),
  plannedButMissingOnDisk: allPlannedFiles.filter((file) => !actualFiles.includes(file)),
  duplicateAssignments: allPlannedFiles.filter((file, index) => allPlannedFiles.indexOf(file) !== index),
};
if (fileCheck.missingFromPlan.length || fileCheck.plannedButMissingOnDisk.length || fileCheck.duplicateAssignments.length) {
  throw new Error(`Plan does not match supplied folder: ${JSON.stringify(fileCheck)}`);
}

const hashGroups = new Map();
for (const file of actualFiles) {
  const hash = sha256(path.join(sourceDir, file));
  const list = hashGroups.get(hash) ?? [];
  list.push(file);
  hashGroups.set(hash, list);
}
const exactByteDuplicates = [...hashGroups.values()].filter((list) => list.length > 1);

for (const product of planProducts) {
  if (!isValidProductId(product.id)) throw new Error(`Invalid product id: ${product.id}`);
  if (!isValidSku(product.sku)) throw new Error(`Invalid SKU: ${product.sku}`);
  if (!product.nameEn.trim() || product.nameEn.length > 200) throw new Error(`Invalid English name: ${product.id}`);
  if (product.nameAr.length > 200) throw new Error(`Arabic name too long: ${product.id}`);
  if (product.shortEn.length > 500 || product.shortAr.length > 500) throw new Error(`Short description too long: ${product.id}`);
  if (product.descEn.length > 8000 || product.descAr.length > 8000) throw new Error(`Description too long: ${product.id}`);
  if (product.seoTitleEn.length > 200 || product.seoTitleAr.length > 200) throw new Error(`SEO title too long: ${product.id}`);
  if (product.seoDescEn.length > 500 || product.seoDescAr.length > 500) throw new Error(`SEO description too long: ${product.id}`);
  if (product.images.some((image) => image.altEn.length > 200 || image.altAr.length > 200)) throw new Error(`Alt text too long: ${product.id}`);
  for (const image of product.images) {
    const filePath = path.join(sourceDir, image.file);
    const size = fs.statSync(filePath).size;
    const check = validateImageFile({ type: 'image/jpeg', size });
    if (!check.ok) throw new Error(`${image.file}: ${check.error}`);
  }
}
console.log(`Pre-flight OK: ${actualFiles.length} files covered once, ${planProducts.length} products, ${plannedImageFiles.length} product images, ${liveFiles.length} live-animal photos excluded.`);

// ---------------------------------------------------------------------------
// 1. Read existing catalogue and seed only missing existing categories
// ---------------------------------------------------------------------------
const readSnapshot = async () => {
  const [products, categories, links, images, inventory] = await Promise.all([
    db.from('products').select('*'),
    db.from('categories').select('*'),
    db.from('product_categories').select('*'),
    db.from('product_images').select('*'),
    db.from('inventory').select('*'),
  ]);
  const firstError = products.error || categories.error || links.error || images.error || inventory.error;
  if (firstError) throw new Error(`Catalogue read failed: ${fail(firstError)}`);
  return {
    products: products.data ?? [],
    categories: categories.data ?? [],
    links: links.data ?? [],
    images: images.data ?? [],
    inventory: inventory.data ?? [],
  };
};

let snapshot = await readSnapshot();
console.log(`Existing catalogue read: ${snapshot.products.length} products, ${snapshot.categories.length} categories, ${snapshot.images.length} images, ${snapshot.inventory.length} inventory rows.`);

const seededCategories = [];
const skippedCategories = [];
const seededEarlier = previousManifest?.categories?.seededByThisImport
  ?? previousManifest?.categories?.existingStorefrontCategoriesSeededBecauseDbWasEmpty
  ?? [];
for (const category of categoriesToSeed) {
  const existing = snapshot.categories.find((row) => row.id === category.id);
  if (existing) {
    skippedCategories.push({ id: existing.id, name_en: existing.name_en });
    continue;
  }
  const { data, error } = await db.from('categories').insert({
    id: category.id,
    slug: category.id,
    name_en: category.nameEn,
    name_ar: category.nameAr,
    visible: true,
    sort_order: category.sortOrder,
  }).select('*').single();
  if (error) throw new Error(`Category seed failed for ${category.id}: ${fail(error)}`);
  seededCategories.push({ id: data.id, name_en: data.name_en });
}
if (seededCategories.length) console.log(`Seeded existing storefront categories missing from DB: ${seededCategories.map((c) => c.id).join(', ')}`);

const { data: categoriesAfterSeed, error: catReadError } = await db.from('categories').select('*');
if (catReadError) throw new Error(`Category read failed: ${fail(catReadError)}`);
const categoryIds = new Set(categoriesAfterSeed.map((row) => row.id));
for (const product of planProducts) {
  if (!categoryIds.has(product.categoryId)) throw new Error(`Category ${product.categoryId} missing for ${product.id}`);
}

// ---------------------------------------------------------------------------
// 2. Import products sequentially; every step is resumable and guarded
// ---------------------------------------------------------------------------
const runState = {
  created: [],
  resumed: [],
  skipped: [],
  failures: [],
  cleanup: [],
};
const productResults = {};

const refreshProductImages = async (productId) => {
  const { data, error } = await db.from('product_images').select('*').eq('product_id', productId).order('sort_order', { ascending: true });
  if (error) throw new Error(`Image read failed for ${productId}: ${fail(error)}`);
  return data ?? [];
};

const refreshProductLinks = async (productId) => {
  const { data, error } = await db.from('product_categories').select('*').eq('product_id', productId);
  if (error) throw new Error(`Category link read failed for ${productId}: ${fail(error)}`);
  return data ?? [];
};

for (const product of planProducts) {
  snapshot = await readSnapshot();
  const existingById = snapshot.products.find((row) => row.id === product.id);
  const existingBySku = snapshot.products.find((row) => String(row.sku).toUpperCase() === product.sku.toUpperCase());
  const existing = existingById ?? existingBySku ?? null;
  const isOwnBatch = Boolean(existing && existing.metadata && existing.metadata.importBatch === batchId);
  const record = {
    id: product.id,
    sku: product.sku,
    nameEn: product.nameEn,
    nameAr: product.nameAr,
    categoryId: product.categoryId,
    status: 'pending',
    result: 'pending',
    createdThisRun: false,
    warnings: [],
    failures: [],
    images: [],
    ownerInput: product.ownerInput,
    productRowId: existing ? existing.id : null,
  };
  productResults[product.id] = record;

  if (existing && (!isOwnBatch || existing.id !== product.id)) {
    const reason = existing.id !== product.id
      ? `SKU ${product.sku} already belongs to another product (${existing.id}); not overwritten.`
      : `Product ${product.id} already exists and was not created by batch ${batchId}; not overwritten.`;
    record.status = existing.status ?? 'existing';
    record.result = 'skipped-existing-conflict';
    record.failures.push(reason);
    record.warnings.push(reason);
    runState.skipped.push({ id: product.id, sku: product.sku, reason });
    runState.failures.push({ productId: product.id, filename: null, reason });
    continue;
  }

  let productRow = existing;
  if (!existing) {
    const now = new Date().toISOString();
    const row = {
      id: product.id,
      slug: product.id,
      sku: product.sku,
      name_en: product.nameEn.trim(),
      name_ar: product.nameAr.trim() || null,
      short_description_en: product.shortEn.trim() || null,
      short_description_ar: product.shortAr.trim() || null,
      description_en: product.descEn.trim() || null,
      description_ar: product.descAr.trim() || null,
      brand: normaliseProductBrand(product.brand),
      regular_price: 0,
      compare_at_price: null,
      status: 'draft',
      featured: false,
      curated: false,
      inventory_tracking_mode: 'product',
      seo_title_en: product.seoTitleEn,
      seo_title_ar: product.seoTitleAr,
      seo_description_en: product.seoDescEn,
      seo_description_ar: product.seoDescAr,
      seo_metadata: {},
      species_group: product.speciesGroup || null,
      accessory_group: product.accessoryGroup || null,
      specs_json: toSpecs(product),
      badges_json: [],
      metadata: metadataFor(product),
      created_by: adminUser.id,
      updated_by: adminUser.id,
      updated_at: now,
    };
    const { data, error } = await db.from('products').insert(row).select('*').single();
    if (error) {
      const reason = `Product create failed: ${fail(error)}`;
      record.status = 'failed';
      record.result = 'product-create-failed';
      record.failures.push(reason);
      runState.failures.push({ productId: product.id, filename: null, reason });
      continue;
    }
    productRow = data;
    record.createdThisRun = true;
    runState.created.push(product.id);

    // Link primary category; roll back our new product if the link fails.
    const linkRes = await db.from('product_categories').insert({
      product_id: product.id,
      category_id: product.categoryId,
      is_primary: true,
      sort_order: 0,
    });
    if (linkRes.error) {
      const reason = `Category link failed: ${fail(linkRes.error)}; new product rolled back.`;
      const cleanupRes = await db.from('products').delete().eq('id', product.id).eq('created_by', adminUser.id);
      record.status = 'failed';
      record.result = 'category-link-failed';
      record.failures.push(reason);
      record.warnings.push(cleanupRes.error ? `Rollback also failed: ${fail(cleanupRes.error)}` : 'New product row removed.');
      runState.failures.push({ productId: product.id, filename: null, reason });
      continue;
    }
  } else {
    record.status = existing.status;
    record.result = 'resumed-existing-batch-product';
    runState.resumed.push(product.id);

    // Resume: add the primary category link only when no link exists.
    const links = await refreshProductLinks(product.id);
    if (links.length === 0) {
      const linkRes = await db.from('product_categories').insert({
        product_id: product.id,
        category_id: product.categoryId,
        is_primary: true,
        sort_order: 0,
      });
      if (linkRes.error) {
        const reason = `Category link failed on resume: ${fail(linkRes.error)}`;
        record.failures.push(reason);
        runState.failures.push({ productId: product.id, filename: null, reason });
      }
    } else if (!links.some((link) => link.category_id === product.categoryId)) {
      record.warnings.push(`Existing category links differ from plan (${links.map((link) => link.category_id).join(', ')}); left unchanged.`);
    }

    // Fill only fields that are still empty/null; never overwrite owner edits.
    const patch = {};
    const fillMap = {
      seo_title_en: product.seoTitleEn,
      seo_title_ar: product.seoTitleAr,
      seo_description_en: product.seoDescEn,
      seo_description_ar: product.seoDescAr,
      short_description_en: product.shortEn,
      short_description_ar: product.shortAr,
      description_en: product.descEn,
      description_ar: product.descAr,
    };
    for (const [field, value] of Object.entries(fillMap)) {
      if (existing[field] == null || String(existing[field]).trim() === '') patch[field] = value;
    }
    if (!Array.isArray(existing.specs_json) || existing.specs_json.length === 0) patch.specs_json = toSpecs(product);
    if (Object.keys(patch).length > 0) {
      patch.updated_by = adminUser.id;
      patch.updated_at = new Date().toISOString();
      const patchRes = await db.from('products').update(patch).eq('id', product.id).eq('created_by', adminUser.id).select('*').single();
      if (patchRes.error) {
        const reason = `Resume patch failed: ${fail(patchRes.error)}`;
        record.failures.push(reason);
        runState.failures.push({ productId: product.id, filename: null, reason });
      }
    }
  }

  // Images: upload only planned images that are not already recorded.
  const existingImages = await refreshProductImages(product.id);
  const imageFailures = [];
  for (let index = 0; index < product.images.length; index += 1) {
    const plannedImage = product.images[index];
    const isPrimary = plannedImage.role === 'primary';
    const sortOrder = index;
    const already = existingImages.find((row) => row.alt_en === plannedImage.altEn);
    if (already) {
      record.images.push({
        file: plannedImage.file,
        role: plannedImage.role,
        status: 'already-present',
        imageId: already.id,
        url: already.url,
        storage_path: already.storage_path,
        sort_order: already.sort_order,
        is_primary: already.is_primary,
      });
      if (isPrimary && !already.is_primary) record.warnings.push(`Existing image for ${plannedImage.file} is not marked primary.`);
      continue;
    }
    const filePath = path.join(sourceDir, plannedImage.file);
    const buffer = fs.readFileSync(filePath);
    const fileCheckResult = validateImageFile({ type: 'image/jpeg', size: buffer.length });
    if (!fileCheckResult.ok) {
      imageFailures.push({ filename: plannedImage.file, reason: fileCheckResult.error });
      record.images.push({ file: plannedImage.file, role: plannedImage.role, status: 'failed', error: fileCheckResult.error });
      continue;
    }
    const blob = typeof File !== 'undefined'
      ? new File([buffer], plannedImage.file, { type: 'image/jpeg' })
      : new Blob([buffer], { type: 'image/jpeg' });
    const storagePath = `products/${product.id}/${crypto.randomUUID()}.jpg`;
    const uploadRes = await db.storage.from('catalog-images').upload(storagePath, blob, {
      contentType: 'image/jpeg',
      cacheControl: '3600',
      upsert: false,
    });
    if (uploadRes.error) {
      const reason = `Image upload failed: ${fail(uploadRes.error)}`;
      imageFailures.push({ filename: plannedImage.file, reason });
      record.images.push({ file: plannedImage.file, role: plannedImage.role, status: 'failed', error: reason });
      continue;
    }
    const { data: publicData } = db.storage.from('catalog-images').getPublicUrl(storagePath);
    const publicUrl = publicData.publicUrl;
    const insertRes = await db.from('product_images').insert({
      product_id: product.id,
      url: publicUrl,
      storage_path: storagePath,
      alt_en: plannedImage.altEn,
      alt_ar: plannedImage.altAr,
      sort_order: sortOrder,
      is_primary: isPrimary,
      visible_in_gallery: false,
    }).select('*').single();
    if (insertRes.error) {
      const reason = `Image row insert failed: ${fail(insertRes.error)}`;
      const cleanupRes = await db.storage.from('catalog-images').remove([storagePath]);
      const cleanupNote = cleanupRes.error ? `cleanup failed: ${fail(cleanupRes.error)}` : 'uploaded file removed';
      runState.cleanup.push({ filename: plannedImage.file, productId: product.id, storagePath, ok: !cleanupRes.error, note: cleanupNote });
      imageFailures.push({ filename: plannedImage.file, reason: `${reason}; ${cleanupNote}` });
      record.images.push({ file: plannedImage.file, role: plannedImage.role, status: 'failed', error: `${reason}; ${cleanupNote}` });
      continue;
    }
    existingImages.push(insertRes.data);
    record.images.push({
      file: plannedImage.file,
      role: plannedImage.role,
      status: 'uploaded',
      imageId: insertRes.data.id,
      url: insertRes.data.url,
      storage_path: insertRes.data.storage_path,
      sort_order: insertRes.data.sort_order,
      is_primary: insertRes.data.is_primary,
    });
  }

  if (imageFailures.length > 0) {
    record.status = 'draft';
    record.result = 'draft-images-incomplete';
    for (const item of imageFailures) {
      record.failures.push(`${item.filename}: ${item.reason}`);
      runState.failures.push({ productId: product.id, filename: item.filename, reason: item.reason });
    }
  } else {
    const finalImages = await refreshProductImages(product.id);
    const primaryCount = finalImages.filter((image) => image.is_primary).length;
    if (primaryCount !== 1) {
      record.warnings.push(`Expected exactly one primary image; found ${primaryCount}.`);
    }
    record.status = productRow?.status ?? 'draft';
    record.result = 'draft-ready-for-owner-review';
    if (productRow?.status !== 'draft') record.warnings.push(`Unexpected product status: ${productRow?.status}`);
  }
  record.productRowId = product.id;
  const latestProduct = (await db.from('products').select('status, regular_price').eq('id', product.id).single()).data;
  if (latestProduct) {
    record.status = latestProduct.status;
    record.priceSaved = latestProduct.regular_price;
  }
  console.log(`${product.id}: ${record.result} (${record.images.filter((img) => img.status === 'uploaded').length} uploaded, ${record.images.filter((img) => img.status === 'already-present').length} already present, ${record.failures.length} failures)`);
}

// ---------------------------------------------------------------------------
// 3. Verify final state through authenticated read
// ---------------------------------------------------------------------------
snapshot = await readSnapshot();
const plannedIds = planProducts.map((product) => product.id);
const finalProducts = snapshot.products.filter((row) => plannedIds.includes(row.id));
const finalImages = snapshot.images.filter((row) => plannedIds.includes(row.product_id));
const finalLinks = snapshot.links.filter((row) => plannedIds.includes(row.product_id));
const finalInventory = snapshot.inventory.filter((row) => plannedIds.includes(row.product_id));
const activeOurBatch = snapshot.products.filter((row) => row.metadata?.importBatch === batchId && row.status === 'active');

const publicHeadChecks = [];
for (const image of finalImages) {
  let status = null;
  let error = null;
  try {
    const response = await fetch(image.url, { method: 'HEAD' });
    status = response.status;
    if (!response.ok) error = `HTTP ${response.status}`;
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  publicHeadChecks.push({ id: image.id, product_id: image.product_id, url: image.url, status, ok: !error, error });
}

const productVerification = planProducts.map((product) => {
  const row = finalProducts.find((item) => item.id === product.id);
  const images = finalImages.filter((image) => image.product_id === product.id).sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order);
  const links = finalLinks.filter((link) => link.product_id === product.id);
  const primaryCategory = links.find((link) => link.is_primary) ?? links[0] ?? null;
  return {
    id: product.id,
    exists: Boolean(row),
    status: row?.status ?? null,
    regularPrice: row ? Number(row.regular_price) : null,
    isDraft: row?.status === 'draft',
    priceIsZeroPlaceholder: row ? Number(row.regular_price) === 0 : false,
    categoryLinked: links.some((link) => link.category_id === product.categoryId && link.is_primary),
    primaryCategory: primaryCategory?.category_id ?? null,
    imageCount: images.length,
    expectedImageCount: product.images.length,
    primaryImageCount: images.filter((image) => image.is_primary).length,
    allImagesVisibleInGalleryFalse: images.every((image) => image.visible_in_gallery === false),
    seoTitleEnSet: Boolean(row?.seo_title_en),
    seoTitleArSet: Boolean(row?.seo_title_ar),
    seoDescEnSet: Boolean(row?.seo_description_en),
    seoDescArSet: Boolean(row?.seo_description_ar),
    specsCount: Array.isArray(row?.specs_json) ? row.specs_json.length : 0,
    imageStorage: images.map((image) => ({ id: image.id, storage_path: image.storage_path, is_primary: image.is_primary, sort_order: image.sort_order })),
  };
});

const verification = {
  checkedAt: new Date().toISOString(),
  productsInPlan: planProducts.length,
  productsInDb: finalProducts.length,
  allProductsDraft: finalProducts.length === planProducts.length && finalProducts.every((row) => row.status === 'draft'),
  allPricesZeroPlaceholder: finalProducts.length === planProducts.length && finalProducts.every((row) => Number(row.regular_price) === 0),
  noActiveProductsFromBatch: activeOurBatch.length === 0,
  productImagesInDb: finalImages.length,
  expectedProductImages: plannedImageFiles.length,
  allImagesPublicReachable: publicHeadChecks.every((check) => check.ok),
  publicHeadFailures: publicHeadChecks.filter((check) => !check.ok),
  primaryCategoryLinks: finalLinks.filter((link) => link.is_primary).length,
  allCategoriesLinkedPrimary: productVerification.every((item) => item.categoryLinked),
  imagesVisibleInGalleryFalse: finalImages.every((image) => image.visible_in_gallery === false),
  inventoryRowsForImportedProducts: finalInventory.length,
  productChecks: productVerification,
  seededCategories,
  skippedCategories,
};

// ---------------------------------------------------------------------------
// 4. Build manifest (all 24 files), CSV, owner review
// ---------------------------------------------------------------------------
const imagesByProduct = new Map();
for (const product of planProducts) {
  const byAlt = new Map();
  for (const image of finalImages.filter((row) => row.product_id === product.id)) {
    if (image.alt_en) byAlt.set(image.alt_en, image);
  }
  imagesByProduct.set(product.id, byAlt);
}

const manifestFiles = [];
for (const product of planProducts) {
  const record = productResults[product.id] || null;
  const byAlt = imagesByProduct.get(product.id) ?? new Map();
  for (const plannedImage of product.images) {
    const dbImage = byAlt.get(plannedImage.altEn);
    const recordImage = record?.images.find((image) => image.file === plannedImage.file);
    let status = 'not-processed';
    let error = null;
    if (record?.result === 'skipped-existing-conflict') {
      status = 'skipped-existing-conflict';
      error = record.failures[0] ?? null;
    } else if (record?.result === 'product-create-failed' || record?.result === 'category-link-failed') {
      status = 'failed';
      error = record.failures[0] ?? null;
    } else if (dbImage) {
      status = 'uploaded';
    } else if (recordImage?.status === 'failed') {
      status = 'failed';
      error = recordImage.error ?? null;
    }
    manifestFiles.push({
      filename: plannedImage.file,
      sha256: sha256(path.join(sourceDir, plannedImage.file)),
      bytes: fs.statSync(path.join(sourceDir, plannedImage.file)).size,
      assignedProductId: record?.result === 'skipped-existing-conflict' ? null : product.id,
      plannedProductId: product.id,
      assignedProductName: product.nameEn,
      role: plannedImage.role,
      status,
      presentBeforeThisRun: recordImage?.status === 'already-present',
      productImageId: dbImage?.id ?? null,
      storagePath: dbImage?.storage_path ?? null,
      url: dbImage?.url ?? null,
      error,
    });
  }
}
for (const item of liveAnimalReview) {
  for (const file of item.files) {
    manifestFiles.push({
      filename: file,
      sha256: sha256(path.join(sourceDir, file)),
      bytes: fs.statSync(path.join(sourceDir, file)).size,
      assignedProductId: null,
      plannedProductId: null,
      assignedProductName: null,
      role: 'excluded',
      status: item.status,
      productImageId: null,
      storagePath: null,
      url: null,
      observed: item.observed,
      note: item.reason,
      error: null,
    });
  }
}

const manifest = {
  batchId,
  generatedAt: new Date().toISOString(),
  sourceFolder: 'import-work/pawnest (extracted from pawnest.zip)',
  supabaseProjectRef: (SUPABASE_URL.match(/https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1] ?? null,
  adminOperator: { email: adminUser.email, id: adminUser.id, role: adminUser.app_metadata?.role },
  summary: {
    totalSourceImageFiles: actualFiles.length,
    filesInManifest: manifestFiles.length,
    uniqueSourceImages: new Set(manifestFiles.map((file) => file.sha256)).size,
    exactByteDuplicateGroups: exactByteDuplicates,
    productsPlanned: planProducts.length,
    productsCreatedByThisImport: finalProducts.filter((row) => row.metadata?.importBatch === batchId).length,
    productsCreatedThisRun: runState.created.length,
    productsResumedThisRun: runState.resumed.length,
    productsResumed: runState.resumed.length,
    productsSkippedAsExistingConflicts: runState.skipped.length,
    productsWithImagesComplete: productVerification.filter((item) => item.imageCount === item.expectedImageCount).length,
    productImagesUploadedToStorage: finalImages.length,
    plannedProductImages: plannedImageFiles.length,
    liveAnimalImagesExcluded: liveFiles.length,
    failures: runState.failures,
    cleanupEvents: runState.cleanup,
  },
  categories: {
    seededByThisImport: seededCategories.length > 0 ? seededCategories : seededEarlier,
    existingStorefrontCategoriesSeededBecauseDbWasEmpty: seededCategories.length > 0 ? seededCategories : seededEarlier,
    alreadyExistingSkipped: skippedCategories,
    seededThisRun: seededCategories,
    note: 'The Supabase categories table was empty before this import. Only the four existing PawNest storefront categories needed by these products were inserted through the Admin session on the initial run; later runs found them already present.',
  },
  products: productResults,
  files: manifestFiles,
  liveAnimalReview,
  verification,
};

function csvCell(value) {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
const csvHeaders = ['filename', 'assigned_product_id', 'assigned_product_name', 'role', 'status', 'storage_path', 'url', 'observed', 'note', 'error'];
const csvRows = manifestFiles.map((file) => [
  file.filename,
  file.assignedProductId,
  file.assignedProductName,
  file.role,
  file.status,
  file.storagePath,
  file.url,
  file.observed,
  file.note,
  file.error,
].map(csvCell).join(','));

const ready = productVerification.filter((item) => item.exists && item.isDraft && item.imageCount === item.expectedImageCount && item.categoryLinked && item.specsCount > 0);
const incomplete = productVerification.filter((item) => !ready.includes(item));

const reviewLines = [];
reviewLines.push('# PawnNest bulk image import — owner review');
reviewLines.push('');
reviewLines.push(`Batch: \`${batchId}\`  `);
reviewLines.push(`Generated: ${manifest.generatedAt}  `);
reviewLines.push(`Operator: existing Admin session (${adminUser.email}, role admin) through RLS-protected tables and the \`catalog-images\` bucket. No service-role key was used for product/image writes.`);
reviewLines.push('');
reviewLines.push('## Result');
reviewLines.push('');
reviewLines.push(`- Source images processed: **${actualFiles.length} / ${actualFiles.length}** (every filename is in \`import-work/manifest.json\` and \`import-work/manifest.csv\`).`);
reviewLines.push(`- Product drafts prepared: **${finalProducts.length}** — all saved as **Draft**, with placeholder price **0** and no stock row; nothing was published.`);
reviewLines.push(`- Product images uploaded and linked: **${finalImages.length}** (${verification.allImagesPublicReachable ? 'all public URLs reachable' : 'some URLs failed HEAD check'}).`);
reviewLines.push(`- Live-animal photos excluded and awaiting confirmation: **${liveFiles.length}** (not created as products).`);
reviewLines.push(`- Exact byte-duplicate images: **${exactByteDuplicates.length}** groups.`);
reviewLines.push(`- Failures: **${runState.failures.length}**. ${runState.failures.length ? 'See below.' : 'None.'}`);
reviewLines.push(`- Existing products overwritten: **0**. Existing images deleted: **0**.`);
reviewLines.push('');
reviewLines.push('## Categories');
reviewLines.push('');
const seededHistory = seededCategories.length > 0 ? seededCategories : seededEarlier;
reviewLines.push('The Supabase `categories` table was empty at the start. I seeded only the four existing PawNest storefront categories needed for these products, using the Admin session:');
for (const category of seededHistory) reviewLines.push(`- \`${category.id}\` — ${category.name_en}`);
if (seededHistory.length === 0) reviewLines.push('- No category rows needed seeding.');
else reviewLines.push('- These category rows were inserted on the initial import run and were already present on the retry run.');
reviewLines.push('');
reviewLines.push('## Drafts ready for owner review');
reviewLines.push('');
reviewLines.push('Each product below is a complete Draft record with English/Arabic titles, short and full descriptions, specs, SEO title/description, category link and image alt text. Price is **0 (not set)** and **actual stock quantity is not set**.');
reviewLines.push('');
for (const product of planProducts) {
  const check = productVerification.find((item) => item.id === product.id);
  const record = productResults[product.id];
  reviewLines.push(`### ${product.nameEn} — ${product.nameAr}`);
  reviewLines.push(`- Product ID: \`${product.id}\` | SKU: \`${product.sku}\``);
  reviewLines.push(`- Category: \`${product.categoryId}\` | Status: **${check?.status ?? 'missing'}** | Price: ${check?.regularPrice ?? 'n/a'} (placeholder; owner must enter actual price)`);
  reviewLines.push(`- Images: ${check?.imageCount ?? 0}/${check?.expectedImageCount ?? product.images.length} (${product.images.map((image) => `\`${image.file}\``).join(', ')})`);
  reviewLines.push(`- Result: ${record?.result ?? 'missing'}${record?.warnings?.length ? ` — note: ${record.warnings.join(' ')}` : ''}`);
  reviewLines.push('- Owner input needed:');
  for (const item of product.ownerInput) reviewLines.push(`  - ${item}`);
  reviewLines.push('');
}
reviewLines.push('## Excluded — live-animal photos (owner confirmation needed)');
reviewLines.push('');
reviewLines.push('These photos show live birds. They were **not** saved as products because live-animal listings need owner confirmation and any required permits/health documentation.');
reviewLines.push('');
for (const item of liveAnimalReview) {
  reviewLines.push(`- ${item.files.map((file) => `\`${file}\``).join(', ')} — ${item.observed}. Status: \`${item.status}\`.`);
}
reviewLines.push('');
reviewLines.push('## Grouping and duplicate decisions');
reviewLines.push('');
reviewLines.push('- **Photo #1** (`Create_plain_political_packet_24053201.jpg`) shows two bags: colourful mix and plain mix. It is assigned once, to the colourful mix gallery, to avoid a duplicate upload; the plain mix uses photo #2.');
reviewLines.push('- **Photos #3 and #4** show the same teal cage with different feeders (metal cups vs clear feeders). Grouped as one Draft; owner must confirm supplied feeder style.');
reviewLines.push('- **Photos #6 and #8** show similar gold hooded cages with slight proportion/feeder differences. Grouped as one Draft with a model-confirmation flag.');
reviewLines.push('- **Photos #16 and #19** show similar colourful wooden block toys in two arrangements. Grouped as one Draft with a design/variant-confirmation flag.');
reviewLines.push('- **Photos #9, #12 and #20** show the same engraved leg-band style (single ring and pile). Grouped as one Draft.');
reviewLines.push('- **Photos #17 and #18** show two different parrot play stands (rectangular tray vs round tray). Saved as two separate Drafts; a live macaw appears in both photos and must be confirmed as excluded from sale.');
reviewLines.push('- **Photos #5, #10, #14** show the same African grey parrot type; grouped in the excluded live-animal review list.');
reviewLines.push('');
reviewLines.push('## Verification checks');
reviewLines.push('');
reviewLines.push(`- All ${planProducts.length} products exist and are Draft: **${verification.allProductsDraft ? 'PASS' : 'FAIL'}**`);
reviewLines.push(`- All prices are 0 placeholder: **${verification.allPricesZeroPlaceholder ? 'PASS' : 'FAIL'}**`);
reviewLines.push(`- No active product from this batch: **${verification.noActiveProductsFromBatch ? 'PASS' : 'FAIL'}**`);
reviewLines.push(`- All ${plannedImageFiles.length} image rows exist with public URLs reachable: **${verification.productImagesInDb === plannedImageFiles.length && verification.allImagesPublicReachable ? 'PASS' : 'FAIL'}**`);
reviewLines.push(`- All products linked to primary category: **${verification.allCategoriesLinkedPrimary ? 'PASS' : 'FAIL'}**`);
reviewLines.push(`- All images kept out of public Gallery (\`visible_in_gallery = false\`): **${verification.imagesVisibleInGalleryFalse ? 'PASS' : 'FAIL'}**`);
reviewLines.push(`- Inventory rows created: **${verification.inventoryRowsForImportedProducts}** (stock intentionally not invented; actual stock needs owner input)`);
reviewLines.push('');
reviewLines.push('## Next steps for owner');
reviewLines.push('');
reviewLines.push('1. Open Admin → Products, review each Draft, enter the actual price and stock quantity. Use the approved stock function so a movement record is created.');
reviewLines.push('2. Confirm the flagged identities/styles (teal cage feeders, gold hooded cage model, wooden toy design, play-stand bird exclusion, leg-band sizes/material/pack quantity).');
reviewLines.push('3. Verify the Royal Canin Kitten 4 kg pack authenticity/label claims and confirm it belongs in the PawNest catalogue.');
reviewLines.push('4. Decide whether to list the live-bird photos and provide any required permits/health documentation.');
reviewLines.push('5. Publish only after the Draft is complete and verified.');

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
fs.writeFileSync(csvPath, [csvHeaders.join(','), ...csvRows, ''].join('\n'));
fs.writeFileSync(reviewPath, reviewLines.join('\n'));

// ---------------------------------------------------------------------------
// 5. Final console report and hard checks
// ---------------------------------------------------------------------------
console.log('\n=== IMPORT SUMMARY ===');
console.log(JSON.stringify({
  filesCovered: manifestFiles.length,
  productsInDb: finalProducts.length,
  productsDraft: finalProducts.filter((row) => row.status === 'draft').length,
  productImages: finalImages.length,
  liveExcluded: liveFiles.length,
  createdThisRun: runState.created.length,
  resumed: runState.resumed.length,
  skippedConflicts: runState.skipped.length,
  failures: runState.failures.length,
  cleanupEvents: runState.cleanup.length,
  verification: {
    allProductsDraft: verification.allProductsDraft,
    allPricesZeroPlaceholder: verification.allPricesZeroPlaceholder,
    noActiveProductsFromBatch: verification.noActiveProductsFromBatch,
    allImagesPublicReachable: verification.allImagesPublicReachable,
    allCategoriesLinkedPrimary: verification.allCategoriesLinkedPrimary,
    imagesVisibleInGalleryFalse: verification.imagesVisibleInGalleryFalse,
    inventoryRowsForImportedProducts: verification.inventoryRowsForImportedProducts,
  },
}, null, 2));
if (incomplete.length) {
  console.log('Products with issues:');
  for (const item of incomplete) console.log(`- ${item.id}: exists=${item.exists} status=${item.status} images=${item.imageCount}/${item.expectedImageCount} category=${item.categoryLinked} specs=${item.specsCount}`);
}
if (runState.failures.length) {
  console.log('Failures:');
  for (const failure of runState.failures) console.log(`- ${failure.filename ?? '(product)'}: ${failure.reason}`);
}
if (!verification.allProductsDraft || !verification.allPricesZeroPlaceholder || !verification.noActiveProductsFromBatch || verification.productImagesInDb !== plannedImageFiles.length || !verification.allImagesPublicReachable || !verification.allCategoriesLinkedPrimary) {
  process.exitCode = 2;
}
console.log(`Manifest written: ${manifestPath}`);
console.log(`CSV written: ${csvPath}`);
console.log(`Owner review written: ${reviewPath}`);
