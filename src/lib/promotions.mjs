/**
 * Pure business rules for PawNest campaigns, promo codes, bundle deduplication,
 * order-backed purchase verification, and clinic map URL safety.
 *
 * Kept dependency-free in .mjs so Node unit tests (`npm test`) and the React
 * storefront execute the exact same logic.
 */

export function isCampaignExpired(campaignEndsAt, nowMs = Date.now()) {
  if (!campaignEndsAt) return false;
  const parsed = Date.parse(String(campaignEndsAt));
  if (!Number.isFinite(parsed)) return false;
  return nowMs > parsed;
}

export function normalizePromoCode(raw) {
  return String(raw ?? '').trim().toUpperCase();
}

export function validatePromoCode(rawCode, promoCodes, subtotal, nowMs = Date.now()) {
  const code = normalizePromoCode(rawCode);
  if (!code) {
    return { valid: false, reason: 'empty', discount: 0, promo: null };
  }
  const list = Array.isArray(promoCodes) ? promoCodes : [];
  const promo = list.find((item) => normalizePromoCode(item.code) === code);
  if (!promo) {
    return { valid: false, reason: 'not_found', discount: 0, promo: null };
  }
  if (!promo.active) {
    return { valid: false, reason: 'inactive', discount: 0, promo };
  }
  if (isCampaignExpired(promo.expiresAt, nowMs)) {
    return { valid: false, reason: 'expired', discount: 0, promo };
  }
  const minSubtotal = Number(promo.minSubtotal ?? 0);
  if (Number.isFinite(minSubtotal) && minSubtotal > 0 && subtotal < minSubtotal) {
    return { valid: false, reason: 'min_subtotal', discount: 0, promo };
  }

  const rawDiscount =
    promo.type === 'percent'
      ? Math.round((subtotal * Math.max(0, Math.min(90, Number(promo.value) || 0))) / 100)
      : Math.max(0, Number(promo.value) || 0);

  const discount = Math.max(0, Math.min(subtotal, rawDiscount));
  return { valid: true, reason: 'ok', discount, promo };
}

export function addBundleLineSafely(bundleCart, bundle, nowMs = Date.now()) {
  if (!bundle || !bundle.enabled) {
    return { next: bundleCart, status: 'disabled' };
  }
  if (isCampaignExpired(bundle.campaignEndsAt, nowMs)) {
    return { next: bundleCart, status: 'expired' };
  }
  const existing = (Array.isArray(bundleCart) ? bundleCart : []).find(
    (line) => line.bundleId === bundle.id,
  );
  if (existing) {
    return { next: bundleCart, status: 'duplicate' };
  }
  return {
    next: [...(Array.isArray(bundleCart) ? bundleCart : []), { bundleId: bundle.id, quantity: 1 }],
    status: 'added',
  };
}

const CONFIRMED_STATUSES = new Set(['confirmed', 'packed', 'shipped', 'delivered']);

/**
 * Only real confirmed orders grant a verified-purchase badge. Unconfirmed
 * drafts or non-existent references never produce a verified purchase claim.
 */
export function isConfirmedOrderMatch(orderRef, orders) {
  const needle = String(orderRef ?? '').trim().toUpperCase();
  if (!needle || !Array.isArray(orders)) return false;
  return orders.some(
    (order) =>
      order &&
      typeof order.reference === 'string' &&
      order.reference.toUpperCase() === needle &&
      CONFIRMED_STATUSES.has(order.status),
  );
}

export function sanitizeMapsUrl(rawUrl) {
  const value = String(rawUrl ?? '').trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return url.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}
