/**
 * Promo code and product discount rules — pure, dependency-free helpers.
 *
 * The same rules run in three places:
 *   * the cart and the products grid, for display;
 *   * the admin screens, for safe input;
 *   * `supabase/migrations/…promotions_and_discounts.sql`, which recomputes the
 *     discount from database prices before an order is accepted.
 *
 * Nothing here reads the network, storage or the DOM, so `node --test` covers
 * it directly. A client answer is only a preview: the database answer wins.
 */

/** Percent discounts are capped here, whatever an admin types. */
export const MAX_PERCENT = 90;

/** Product categories that are live animals. Promo codes skip them by default. */
export const ANIMAL_CATEGORIES = ['rare-parrots', 'aquarium-fish', 'tortoises'];

/** A shop-wide reference format: 3–24 plain characters. */
const CODE_PATTERN = /^[A-Z0-9_-]{3,24}$/;

export function normalizeCode(raw) {
  return String(raw ?? '').trim().toUpperCase();
}

export function isValidCode(raw) {
  return CODE_PATTERN.test(normalizeCode(raw));
}

export function isAnimalCategory(category) {
  return ANIMAL_CATEGORIES.includes(String(category ?? ''));
}

function parseTime(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

/** A start date in the future or an end date in the past makes a rule dead. */
export function promoWindow(promo, nowMs = Date.now()) {
  const start = parseTime(promo?.startsAt);
  const end = parseTime(promo?.endsAt);
  if (start !== null && nowMs < start) return 'not_started';
  if (end !== null && nowMs > end) return 'expired';
  return 'open';
}

export function usageLeft(promo) {
  const limit = Math.max(0, Math.floor(Number(promo?.usageLimit) || 0));
  if (limit === 0) return Infinity;
  return Math.max(0, limit - Math.max(0, Math.floor(Number(promo?.usedCount) || 0)));
}

/**
 * Whether one cart line may receive this discount.
 *
 * Exclusion always wins. Live animals, bundles and already discounted products
 * are out unless the rule explicitly allows them.
 */
export function lineEligible(promo, line) {
  if (!promo || !line) return false;
  const quantity = Math.max(0, Math.floor(Number(line.quantity) || 0));
  if (quantity === 0) return false;
  if (line.isBundle) return false;
  if (isAnimalCategory(line.category) && !promo.allowAnimals) return false;
  if (
    Number(line.unitPrice) < Number(line.regularPrice ?? line.unitPrice) &&
    !promo.allowDiscounted
  ) {
    return false;
  }

  const excluded = Array.isArray(promo.excludeProductIds) ? promo.excludeProductIds : [];
  if (excluded.includes(line.productId)) return false;

  if (promo.includeAll) return true;

  const products = Array.isArray(promo.includeProductIds) ? promo.includeProductIds : [];
  if (products.includes(line.productId)) return true;

  const categories = Array.isArray(promo.includeCategories) ? promo.includeCategories : [];
  return categories.includes(line.category);
}

/**
 * Evaluates a code against a bag. Returns the reason, the eligible subtotal and
 * the discount the database should also produce.
 */
export function evaluatePromo({ promo, lines = [], nowMs = Date.now() } = {}) {
  const empty = { eligibleSubtotal: 0, eligibleQuantity: 0, discount: 0, percent: 0, capped: false };
  if (!promo) return { valid: false, reason: 'not_found', ...empty };
  if (promo.archivedAt) return { valid: false, reason: 'archived', ...empty };
  if (!promo.active) return { valid: false, reason: 'inactive', ...empty };

  const window = promoWindow(promo, nowMs);
  if (window !== 'open') return { valid: false, reason: window, ...empty };
  if (usageLeft(promo) <= 0) return { valid: false, reason: 'usage_limit', ...empty };

  let eligibleSubtotal = 0;
  let eligibleQuantity = 0;
  for (const line of Array.isArray(lines) ? lines : []) {
    if (!lineEligible(promo, line)) continue;
    const quantity = Math.max(0, Math.floor(Number(line.quantity) || 0));
    const unitPrice = Math.max(0, Number(line.unitPrice) || 0);
    eligibleSubtotal += unitPrice * quantity;
    eligibleQuantity += quantity;
  }

  const percent = Math.min(MAX_PERCENT, Math.max(0, Number(promo.percent) || 0));
  const result = { ...empty, eligibleSubtotal: Math.round(eligibleSubtotal), eligibleQuantity, percent };
  if (eligibleSubtotal <= 0) return { valid: false, reason: 'not_eligible', ...result };

  const minQuantity = Math.max(1, Math.floor(Number(promo.minQuantity) || 1));
  if (eligibleQuantity < minQuantity) return { valid: false, reason: 'min_quantity', ...result };

  const minSubtotal = Math.max(0, Number(promo.minSubtotal) || 0);
  if (eligibleSubtotal < minSubtotal) return { valid: false, reason: 'min_subtotal', ...result };

  let discount = Math.round((eligibleSubtotal * percent) / 100);
  const cap = Math.max(0, Number(promo.maxDiscount) || 0);
  const capped = cap > 0 && discount > cap;
  if (capped) discount = cap;
  discount = Math.max(0, Math.min(Math.round(eligibleSubtotal), discount));

  return { valid: discount > 0, reason: discount > 0 ? 'ok' : 'not_eligible', ...result, discount, capped };
}

/**
 * The price a product sells at today.
 *
 * The regular price is never overwritten: a discount is a rule with a window,
 * and removing it puts the regular price back. Expired or inactive rules are
 * ignored here, so a stale offer can never show as live.
 */
export function productSalePrice(discount, regularPrice, nowMs = Date.now()) {
  const regular = Math.max(0, Number(regularPrice) || 0);
  const none = { finalPrice: regular, percent: 0, active: false, startsAt: null, endsAt: null };
  if (!discount || discount.active === false) return none;

  const start = parseTime(discount.startsAt);
  const end = parseTime(discount.endsAt);
  if (start !== null && nowMs < start) return none;
  if (end !== null && nowMs > end) return none;

  const sale = Number(discount.salePrice);
  const percent = Math.min(MAX_PERCENT, Math.max(0, Number(discount.percent) || 0));
  let finalPrice = Number.isFinite(sale) && sale > 0 ? sale : Math.round((regular * (100 - percent)) / 100);
  finalPrice = Math.max(0, Math.min(regular, finalPrice));
  if (finalPrice >= regular) return none;

  const shownPercent = Math.max(1, Math.round((1 - finalPrice / regular) * 100));
  return {
    finalPrice,
    percent: shownPercent,
    active: true,
    startsAt: discount.startsAt ?? null,
    endsAt: discount.endsAt ?? null,
  };
}

/**
 * Checks a rule before the owner saves it. Invalid input is refused, never
 * repaired silently.
 */
export function validatePromoDraft(rule) {
  const errors = {};
  if (!isValidCode(rule?.code)) errors.code = 'code';

  const percent = Number(rule?.percent);
  if (!Number.isFinite(percent) || percent <= 0 || percent > MAX_PERCENT) errors.percent = 'percent';

  const cap = Number(rule?.maxDiscount ?? 0);
  if (!Number.isFinite(cap) || cap < 0) errors.maxDiscount = 'maxDiscount';

  const minSubtotal = Number(rule?.minSubtotal ?? 0);
  if (!Number.isFinite(minSubtotal) || minSubtotal < 0) errors.minSubtotal = 'minSubtotal';

  const minQuantity = Number(rule?.minQuantity ?? 1);
  if (!Number.isFinite(minQuantity) || minQuantity < 1) errors.minQuantity = 'minQuantity';

  const limit = Number(rule?.usageLimit ?? 0);
  if (!Number.isFinite(limit) || limit < 0) errors.usageLimit = 'usageLimit';

  const start = parseTime(rule?.startsAt);
  const end = parseTime(rule?.endsAt);
  if (rule?.startsAt && start === null) errors.startsAt = 'startsAt';
  if (rule?.endsAt && end === null) errors.endsAt = 'endsAt';
  if (start !== null && end !== null && end <= start) errors.endsAt = 'endsAt';

  const includeAll = Boolean(rule?.includeAll);
  const products = Array.isArray(rule?.includeProductIds) ? rule.includeProductIds : [];
  const categories = Array.isArray(rule?.includeCategories) ? rule.includeCategories : [];
  if (!includeAll && products.length === 0 && categories.length === 0) errors.eligibility = 'eligibility';

  if (!String(rule?.label?.en ?? '').trim()) errors.labelEn = 'labelEn';
  if (!String(rule?.label?.ar ?? '').trim()) errors.labelAr = 'labelAr';

  return { ok: Object.keys(errors).length === 0, errors };
}
