/**
 * Pure business rules for PawNest campaigns, promo codes, bundle deduplication,
 * and order-backed purchase verification.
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

export function bundleIsVisible(bundle) {
  return Boolean(bundle) && bundle.visible !== false;
}

/**
 * Public card visibility only. Disabled or hidden bundles stay in settings so
 * the owner can manage them, but they can never be added to a bag.
 */
export function bundleCanBeAdded(bundle, nowMs = Date.now()) {
  if (!bundle) return 'disabled';
  if (bundle.enabled === false) return 'disabled';
  if (bundle.visible === false) return 'hidden';
  if (isCampaignExpired(bundle.campaignEndsAt, nowMs)) return 'expired';
  return 'ok';
}

export function addBundleLineSafely(bundleCart, bundle, nowMs = Date.now()) {
  const check = bundleCanBeAdded(bundle, nowMs);
  if (check !== 'ok') {
    return { next: bundleCart, status: check };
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
/**
 * Normalises included items without matching on English text. Explicit empty
 * arrays stay empty; fallback is used only when the stored value is missing.
 */
export function normaliseBundleIncludes(raw, fallback = []) {
  const source = Array.isArray(raw) ? raw : Array.isArray(fallback) ? fallback : [];
  const seen = new Set();
  return source.map((value, index) => {
    const base = value && typeof value === 'object' ? { ...value } : { en: String(value ?? '') };
    const en = typeof base.en === 'string' ? base.en : '';
    let id = typeof base.id === 'string' && base.id.trim() ? base.id.trim() : `bundle-item-${index + 1}`;
    if (seen.has(id)) {
      let suffix = index + 1;
      while (seen.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
    }
    seen.add(id);
    return { ...base, id, en };
  });
}

/** Moves one included item by one position. Display order is array order. */
export function moveBundleInclude(items, index, direction) {
  const list = Array.isArray(items) ? [...items] : [];
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list;
  const [item] = list.splice(index, 1);
  list.splice(target, 0, item);
  return list;
}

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
