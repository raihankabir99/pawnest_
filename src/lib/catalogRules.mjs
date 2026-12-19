/**
 * Pure rules shared by the Admin Product Manager and the catalogue tests.
 * No DOM, network or Supabase access.
 */

export const ALLOWED_IMAGE_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export const IMAGE_EXTENSIONS = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
});

/** Matches the catalog-images bucket limit in Migration 1: 5 MiB. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function validateImageFile(file) {
  if (!file || typeof file !== 'object') {
    return { ok: false, error: 'No image file was selected.' };
  }
  const type = String(file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.includes(type)) {
    return { ok: false, error: 'Only JPEG, PNG, WebP or AVIF images are allowed.' };
  }
  const size = Number(file.size);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: 'The image file is empty or unreadable.' };
  }
  if (size > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'The image is larger than the 5 MB limit.' };
  }
  return { ok: true, type, size };
}

export function imageExtension(type) {
  return IMAGE_EXTENSIONS[String(type || '').toLowerCase()] || 'jpg';
}

/** Product ids and slugs must match the database check constraint. */
export function slugifyProductId(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function isValidProductId(value) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(value || '')) &&
    String(value || '').length >= 2 &&
    String(value || '').length <= 100;
}

export function isValidSku(value) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(String(value || '').trim());
}

/** Optional product brand: trim only, keep the original spelling and case. */
export function normaliseProductBrand(value) {
  const text = String(value ?? '').trim();
  return text || null;
}

/**
 * Gallery tiles are unique by full image URL. The first occurrence wins, so
 * the same approved file can never paint two tiles.
 */
export function uniqueGalleryItems(items) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    const url = typeof item?.image === 'string' ? item.image.trim() : '';
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(item);
  }
  return out;
}

/** Sorts database image rows: primary first, then the Admin order. */
export function sortImageRows(rows) {
  return (Array.isArray(rows) ? rows.slice() : []).sort((a, b) => {
    const primary = Number(Boolean(b?.is_primary)) - Number(Boolean(a?.is_primary));
    if (primary !== 0) return primary;
    const order = (Number(a?.sort_order) || 0) - (Number(b?.sort_order) || 0);
    if (order !== 0) return order;
    return String(a?.created_at || '').localeCompare(String(b?.created_at || ''));
  });
}

const SIZE_ORDER = { small: 1, medium: 2, large: 3 };

export function orderSizes(values) {
  return [...new Set(
    (Array.isArray(values) ? values : [])
      .map((value) => String(value || '').toLowerCase())
      .filter((value) => value in SIZE_ORDER),
  )].sort((a, b) => SIZE_ORDER[a] - SIZE_ORDER[b]);
}
