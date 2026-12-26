/**
 * Pure helpers for mobile/tablet Home Hero multi-image selection, ordering,
 * deduplication, overlay tone resolution, focal framing, and fallback safety.
 *
 * Shared by Hero.tsx, storefrontConfig.ts, MobileHeroImagesEditor.tsx, and
 * Node unit tests (no DOM, React, or Supabase dependencies).
 */

export const BIRDS_LEGACY_MOBILE_FRAMES = Object.freeze([
  '/images/hero-macaw-mobile.jpg',
  '/images/hero-cockatoo-mobile.jpg',
]);

/** Known light-ivory mobile portraits that receive the light overlay by default. */
export const MOBILE_HERO_LIGHT_IMAGES = new Set([
  '/images/hero-macaw-mobile.jpg',
  '/images/hero-cockatoo-mobile.jpg',
  '/images/hero-aquarium-mobile.jpg',
  '/images/hero-tortoise-mobile.jpg',
  '/images/hero-accessories-mobile.jpg',
  // Newly appended mobile/tablet portraits
  '/images/hero-scarlet-macaw-palm-mobile.jpg',
  '/images/hero-blue-gold-macaw-mobile.jpg',
  '/images/hero-aquarium-fish-mobile.jpg',
  '/images/hero-accessories-perch-mobile.jpg',
  '/images/hero-tortoise-palm-mobile.jpg',
  '/images/hero-cockatoo-palm-mobile.jpg',
  '/images/hero-aquarium-discus-mobile.jpg',
]);

/** Known dark/underwater mobile portraits that receive the dark emerald overlay by default. */
export const MOBILE_HERO_DARK_IMAGES = new Set([
  '/images/hero-aquarium-coral-mobile.jpg',
]);

/** Exact preserved focal positions for original portraits + tuned defaults for new ones. */
export const MOBILE_HERO_OBJECT_CLASS = Object.freeze({
  '/images/hero-macaw-mobile.jpg': 'object-[50%_50%] sm:object-[48%_50%]',
  '/images/hero-cockatoo-mobile.jpg': 'object-[50%_50%] sm:object-[52%_50%]',
  '/images/hero-aquarium-mobile.jpg': 'object-[50%_50%] sm:object-[50%_55%]',
  '/images/hero-tortoise-mobile.jpg': 'object-[50%_50%] sm:object-[50%_62%]',
  '/images/hero-accessories-mobile.jpg': 'object-[50%_50%] sm:object-[50%_55%]',
  // Previously appended Macaw portraits — framing preserved untouched
  '/images/hero-scarlet-macaw-palm-mobile.jpg': 'object-[56%_58%] sm:object-[54%_55%]',
  '/images/hero-blue-gold-macaw-mobile.jpg': 'object-[56%_58%] sm:object-[54%_55%]',
  // Tuned Aquarium & Accessories framing so subjects stay visible and clear of headline/CTAs
  '/images/hero-aquarium-fish-mobile.jpg': 'object-[54%_74%] sm:object-[52%_60%] md:object-[52%_64%]',
  '/images/hero-accessories-perch-mobile.jpg': 'object-[58%_48%] sm:object-[50%_26%] md:object-[50%_33%]',
  // Newly appended Tortoise & Coral Aquarium portraits
  '/images/hero-tortoise-palm-mobile.jpg': 'object-[64%_72%] sm:object-[62%_58%]',
  '/images/hero-aquarium-coral-mobile.jpg': 'object-[56%_56%] sm:object-[54%_58%]',
  // Newly appended Cockatoo palm & Discus portraits
  '/images/hero-cockatoo-palm-mobile.jpg': 'object-[56%_58%] sm:object-[54%_55%]',
  '/images/hero-aquarium-discus-mobile.jpg': 'object-[50%_70%] sm:object-[50%_60%] md:object-[50%_64%]',
});

export const MOBILE_HERO_LIGHT_SCRIM_CLASS = Object.freeze({
  default:
    'bg-[linear-gradient(to_bottom,rgba(243,240,230,0.92)_0%,rgba(243,240,230,0.30)_48%,rgba(243,240,230,0.82)_100%)]',
  // Keep top ivory mist crisp for H1/copy while lifting the heavy lower wash over the fish
  '/images/hero-aquarium-fish-mobile.jpg':
    'bg-[linear-gradient(to_bottom,rgba(243,240,230,0.90)_0%,rgba(243,240,230,0.36)_46%,rgba(243,240,230,0.22)_70%,rgba(243,240,230,0.52)_100%)]',
  '/images/hero-aquarium-discus-mobile.jpg':
    'bg-[linear-gradient(to_bottom,rgba(243,240,230,0.90)_0%,rgba(243,240,230,0.36)_46%,rgba(243,240,230,0.22)_70%,rgba(243,240,230,0.52)_100%)]',
  // Cushion the left-side description column over the wooden perch while keeping center/right accessories clear
  '/images/hero-accessories-perch-mobile.jpg':
    'bg-[linear-gradient(to_right,rgba(243,240,230,0.78)_0%,rgba(243,240,230,0.48)_48%,rgba(243,240,230,0.10)_82%),linear-gradient(to_bottom,rgba(243,240,230,0.92)_0%,rgba(243,240,230,0.38)_44%,rgba(243,240,230,0.68)_100%)]',
});

export const MOBILE_HERO_FOCAL_CLASS = Object.freeze({
  center: 'object-center',
  'lower-right': 'object-[70%_68%] sm:object-[66%_62%]',
  'lower-left': 'object-[30%_68%] sm:object-[34%_62%]',
  'lower-center': 'object-[50%_74%] sm:object-[50%_68%]',
  'upper-center': 'object-[50%_24%] sm:object-[50%_28%]',
  'subject-right': 'object-[74%_50%] sm:object-[68%_50%]',
  'subject-left': 'object-[26%_50%] sm:object-[32%_50%]',
});

export const MOBILE_HERO_FOCAL_OPTIONS = Object.freeze([
  { value: '', en: 'Auto (default)', ar: 'تلقائي (افتراضي)' },
  { value: 'center', en: 'Center', ar: 'الوسط' },
  { value: 'lower-right', en: 'Lower right', ar: 'أسفل اليمين' },
  { value: 'lower-left', en: 'Lower left', ar: 'أسفل اليسار' },
  { value: 'lower-center', en: 'Lower center', ar: 'أسفل الوسط' },
  { value: 'upper-center', en: 'Upper center', ar: 'أعلى الوسط' },
  { value: 'subject-right', en: 'Right focus', ar: 'تركيز لليمين' },
  { value: 'subject-left', en: 'Left focus', ar: 'تركيز لليسار' },
]);

export function isValidHeroImageSrc(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  );
}

/** Filters invalid/empty entries and removes duplicates while keeping first-seen order. */
export function dedupeValidMobileImages(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!isValidHeroImageSrc(item)) continue;
    const trimmed = item.trim();
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/** Sanitizes per-image metadata map, dropping unknown/empty keys and invalid values. */
export function sanitizeMobileImageMeta(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const validTones = new Set(['light', 'dark']);
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    const src = String(key || '').trim();
    if (!src || !value || typeof value !== 'object') continue;
    const entry = {};
    if (validTones.has(value.tone)) entry.tone = value.tone;
    if (typeof value.focal === 'string' && Object.hasOwn(MOBILE_HERO_FOCAL_CLASS, value.focal)) {
      entry.focal = value.focal;
    }
    if (entry.tone || entry.focal) out[src] = entry;
  }
  return out;
}

/**
 * Resolves the ordered mobile/tablet image frames for a single Hero slide.
 * Backward compatible:
 * - Uses `slide.mobileImages` when present and non-empty (deduplicated).
 * - Otherwise falls back to legacy `slide.mobileImage` (preserving Birds Macaw/Cockatoo rotation).
 * - Otherwise falls back to `slide.image`.
 */
export function resolveSlideMobileFrames(slide) {
  if (!slide || typeof slide !== 'object') return [];

  const configuredList = dedupeValidMobileImages(slide.mobileImages);
  if (configuredList.length > 0) {
    return configuredList;
  }

  if (isValidHeroImageSrc(slide.mobileImage)) {
    const legacy = slide.mobileImage.trim();
    if (slide.id === 'slide-birds' && legacy === BIRDS_LEGACY_MOBILE_FRAMES[0]) {
      return [...BIRDS_LEGACY_MOBILE_FRAMES];
    }
    return [legacy];
  }

  if (isValidHeroImageSrc(slide.image)) {
    return [slide.image.trim()];
  }

  return [];
}

/** Deduplicated ordered list of mobile candidates plus the slide's desktop/default image as final fallback. */
export function getMobileFallbackCandidates(frames, desktopImage) {
  const candidates = dedupeValidMobileImages(frames);
  if (isValidHeroImageSrc(desktopImage)) {
    const fallback = desktopImage.trim();
    if (!candidates.includes(fallback)) candidates.push(fallback);
  }
  return candidates;
}

/**
 * Picks the active overlay tone (`'light'` ivory or `'dark'` emerald) for a mobile Hero image.
 * Priority: explicit per-image Admin override -> known light portrait -> desktop fallback keeps `'dark'`
 * -> newly uploaded custom mobile portrait defaults to `'light'`.
 */
export function resolveMobileImageTone(src, slide, options = {}) {
  const defaultCustomTone = options.defaultCustomTone === 'dark' ? 'dark' : 'light';
  const trimmed = typeof src === 'string' ? src.trim() : '';
  if (!trimmed) return 'dark';

  const override = slide?.mobileImageMeta?.[trimmed]?.tone;
  if (override === 'light' || override === 'dark') return override;

  if (MOBILE_HERO_LIGHT_IMAGES.has(trimmed)) return 'light';
  if (MOBILE_HERO_DARK_IMAGES.has(trimmed)) return 'dark';

  const desktopSrc = typeof slide?.image === 'string' ? slide.image.trim() : '';
  if (desktopSrc && trimmed === desktopSrc) return 'dark';

  return defaultCustomTone;
}

/** Picks the CSS object-position classes for a mobile Hero image. */
export function resolveMobileImageObjectClass(src, slide) {
  const trimmed = typeof src === 'string' ? src.trim() : '';
  if (!trimmed) return 'object-center';

  const focal = slide?.mobileImageMeta?.[trimmed]?.focal;
  if (focal && Object.hasOwn(MOBILE_HERO_FOCAL_CLASS, focal)) {
    return MOBILE_HERO_FOCAL_CLASS[focal];
  }

  return MOBILE_HERO_OBJECT_CLASS[trimmed] ?? 'object-center';
}

/** Picks the light-ivory mobile scrim class tuned for the active portrait's contrast. */
export function resolveMobileLightScrimClass(src) {
  const trimmed = typeof src === 'string' ? src.trim() : '';
  return MOBILE_HERO_LIGHT_SCRIM_CLASS[trimmed] ?? MOBILE_HERO_LIGHT_SCRIM_CLASS.default;
}

/** Immutable helper: appends a valid unique URL to a slide's mobileImages array. */
export function appendMobileImage(list, url) {
  const current = dedupeValidMobileImages(list);
  if (!isValidHeroImageSrc(url)) return { list: current, added: false, duplicate: false };
  const trimmed = url.trim();
  if (current.includes(trimmed)) return { list: current, added: false, duplicate: true };
  return { list: [...current, trimmed], added: true, duplicate: false };
}

/** Immutable helper: removes the image at `index`. */
export function removeMobileImageAt(list, index) {
  const current = Array.isArray(list) ? [...list] : [];
  if (index < 0 || index >= current.length) return current;
  return current.filter((_, itemIndex) => itemIndex !== index);
}

/** Immutable helper: reorders an image up (-1) or down (+1). */
export function moveMobileImage(list, index, direction) {
  const current = Array.isArray(list) ? [...list] : [];
  const target = index + direction;
  if (index < 0 || index >= current.length || target < 0 || target >= current.length) return current;
  [current[index], current[target]] = [current[target], current[index]];
  return current;
}

/** Builds the initial editable mobile list for Admin without dropping legacy mobileImage. */
export function getEditableMobileImages(slide) {
  if (!slide || typeof slide !== 'object') return [];
  if (Array.isArray(slide.mobileImages)) {
    const cleaned = dedupeValidMobileImages(slide.mobileImages);
    if (cleaned.length > 0) return cleaned;
  }
  if (isValidHeroImageSrc(slide.mobileImage)) {
    return [slide.mobileImage.trim()];
  }
  return [];
}
