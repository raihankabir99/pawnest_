/**
 * Pure order readback helpers shared by the desk cache and the merge layer.
 *
 * Supabase rows use canonical snake_case line fields while older drafts use
 * camelCase. These helpers accept both, keep every historical snapshot field,
 * and never let an empty/partial remote parse erase a valid local order.
 *
 * No browser, React or Supabase dependency lives here, so the same rules can
 * be unit tested with `node --test`.
 */
import { lineKey } from './orderWorkflow.mjs';
import { recordDatabaseId } from './orderIdentity.mjs';

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const nonEmptyText = (value) => (typeof value === 'string' && value.trim() ? value : undefined);

const positiveNumber = (value, fallback = 0) => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const positiveQuantity = (value) => {
  const parsed = Math.floor(positiveNumber(value, 1));
  return parsed >= 1 ? parsed : 1;
};

const optionsFrom = (value) => {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter(([, item]) => item !== undefined && item !== null);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

const zoneNameFrom = (value, fallback = '') => {
  if (typeof value === 'string' && value.trim()) return value;
  if (isRecord(value) && typeof value.en === 'string' && value.en.trim()) return value.en;
  return fallback;
};

/** Parses one stored product line, accepting canonical and legacy field names. */
export function lineFromStoredItem(item) {
  if (!isRecord(item)) return null;
  const productId = nonEmptyText(item.product_id) ?? nonEmptyText(item.productId);
  if (!productId) return null;
  const variantId = nonEmptyText(item.variant_id) ?? nonEmptyText(item.variantId);
  const options = optionsFrom(item.options);
  const quantity = positiveQuantity(item.quantity);
  const key = nonEmptyText(item.key) ?? lineKey({ productId, options });
  return {
    productId,
    ...(variantId ? { variantId } : {}),
    quantity,
    ...(options ? { options } : {}),
    key,
  };
}

function bundleFromStoredItem(item) {
  if (!isRecord(item)) return null;
  const bundleId = nonEmptyText(item.bundleId) ?? nonEmptyText(item.bundle_id);
  if (!bundleId) return null;
  return { bundleId, quantity: positiveQuantity(item.quantity) };
}

function parseItemsJson(items) {
  if (typeof items === 'string') {
    try {
      return JSON.parse(items);
    } catch {
      return null;
    }
  }
  return items;
}

function priceSnapshotFrom(value) {
  if (!Array.isArray(value)) return undefined;
  const entries = value.filter(isRecord);
  return entries.length > 0 ? entries : undefined;
}

function linesFromSnapshot(snapshot) {
  if (!Array.isArray(snapshot)) return [];
  return snapshot
    .filter(isRecord)
    .filter((entry) => {
      const type = entry.lineType ?? entry.line_type;
      return type !== 'bundle' && type !== 'bundle_component';
    })
    .map((entry) => lineFromStoredItem(entry))
    .filter(Boolean);
}

function bundlesFromSnapshot(snapshot) {
  if (!Array.isArray(snapshot)) return [];
  return snapshot
    .filter(isRecord)
    .filter((entry) => (entry.lineType ?? entry.line_type) === 'bundle')
    .map((entry) => bundleFromStoredItem(entry))
    .filter(Boolean);
}

/**
 * Normalises `order_drafts.items_json`. It accepts:
 *   - a legacy array of camelCase lines,
 *   - the current object `{ lines, bundleLines, promo... }`,
 *   - canonical snake_case line fields written by databaseOrderLines().
 */
export function parseOrderItems(items) {
  const parsed = parseItemsJson(items);
  const fallback = {
    lines: [],
    bundleLines: [],
    promoCode: undefined,
    discountAmount: undefined,
    promoPercent: undefined,
    eligibleSubtotal: undefined,
    priceSnapshot: undefined,
    deliveryFee: 0,
    total: 0,
    zoneId: '',
    zoneName: '',
  };

  if (Array.isArray(parsed)) {
    return {
      ...fallback,
      lines: parsed.map((item) => lineFromStoredItem(item)).filter(Boolean),
    };
  }
  if (!isRecord(parsed)) return fallback;

  const lines = Array.isArray(parsed.lines)
    ? parsed.lines.map((item) => lineFromStoredItem(item)).filter(Boolean)
    : [];
  const bundleLines = Array.isArray(parsed.bundleLines)
    ? parsed.bundleLines.map((item) => bundleFromStoredItem(item)).filter(Boolean)
    : [];
  const discountAmount = positiveNumber(parsed.discountAmount);
  const promoPercent = positiveNumber(parsed.promoPercent);
  const eligibleSubtotal = positiveNumber(parsed.eligibleSubtotal);

  return {
    lines,
    bundleLines,
    promoCode: nonEmptyText(parsed.promoCode),
    discountAmount: discountAmount > 0 ? discountAmount : undefined,
    promoPercent: promoPercent > 0 ? promoPercent : undefined,
    eligibleSubtotal: eligibleSubtotal > 0 ? eligibleSubtotal : undefined,
    priceSnapshot: priceSnapshotFrom(parsed.priceSnapshot ?? parsed.price_snapshot),
    deliveryFee: positiveNumber(parsed.deliveryFee ?? parsed.delivery_fee),
    total: positiveNumber(parsed.total),
    zoneId: nonEmptyText(parsed.zoneId ?? parsed.zone_id) ?? '',
    zoneName: zoneNameFrom(parsed.zoneName ?? parsed.zone_name),
  };
}

const ORDER_STATUSES = new Set([
  'draft',
  'sent_whatsapp',
  'confirmed',
  'packed',
  'ready_for_pickup',
  'shipped',
  'delivered',
  'cancelled',
]);
const PAYMENT_STATUSES = new Set(['unpaid', 'paid']);

function text(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function number(value, fallback = 0) {
  return positiveNumber(value, fallback);
}

function eventsFrom(value) {
  if (!Array.isArray(value)) return undefined;
  const events = value
    .filter(isRecord)
    .map((entry) => {
      const status = nonEmptyText(entry.status);
      const at = nonEmptyText(entry.at);
      if (!status || !at) return null;
      return {
        status,
        at,
        ...(nonEmptyText(entry.by) ? { by: entry.by } : {}),
      };
    })
    .filter(Boolean);
  return events.length > 0 ? events : undefined;
}

/** Maps one `order_drafts` row to the local StoredOrder contract. */
export function orderRecordFromRow(row) {
  if (!isRecord(row)) {
    throw new TypeError('order row must be an object');
  }
  const items = parseOrderItems(row.items_json);
  const snapshot = priceSnapshotFrom(row.price_snapshot) ?? items.priceSnapshot;
  const snapshotLines = linesFromSnapshot(snapshot);
  const snapshotBundles = bundlesFromSnapshot(snapshot);
  const lines = items.lines.length > 0 ? items.lines : snapshotLines;
  const bundleLines = items.bundleLines.length > 0 ? items.bundleLines : snapshotBundles;

  const status = text(row.status, 'draft');
  const subtotal = number(row.subtotal);
  const zoneName = text(row.delivery_zone) || items.zoneName || 'Delivery';
  const fulfilment = text(row.fulfilment_method, 'delivery') === 'pickup' ? 'pickup' : 'delivery';
  const payment = text(row.payment_status, 'unpaid');
  const deliveryCity = text(row.delivery_city);
  const deliveryArea = text(row.delivery_area);
  const deliveryAddress = text(row.delivery_address);
  const pickupDate = text(row.pickup_date);
  const rowDiscount = number(row.discount_amount);
  const discountAmount = rowDiscount > 0 ? rowDiscount : items.discountAmount;
  const rowPromoPercent = number(row.promo_percent);
  const promoPercent = rowPromoPercent > 0 ? rowPromoPercent : items.promoPercent;
  const rowEligible = number(row.eligible_subtotal);
  const eligibleSubtotal = rowEligible > 0 ? rowEligible : items.eligibleSubtotal;
  const promoCode = text(row.promo_code) || items.promoCode;
  const events = eventsFrom(row.status_history);

  const databaseId = recordDatabaseId({ id: text(row.id), remoteId: text(row.id) });
  const version = Number.isFinite(Number(row.version)) ? Number(row.version) : undefined;
  const paymentHistory = Array.isArray(row.payment_history)
    ? row.payment_history.filter((entry) => isRecord(entry))
    : undefined;
  return {
    id: text(row.id) || `order-${Date.now()}`,
    remoteId: text(row.id) || undefined,
    ...(databaseId ? { databaseId } : {}),
    ...(version !== undefined ? { version } : {}),
    ...(paymentHistory && paymentHistory.length > 0 ? { paymentHistory } : {}),
    reference: text(row.reference_code),
    createdAt: text(row.created_at, new Date().toISOString()),
    ...(text(row.updated_at) ? { updatedAt: text(row.updated_at) } : {}),
    lines,
    ...(bundleLines.length > 0 ? { bundleLines } : {}),
    ...(promoCode ? { promoCode } : {}),
    ...(discountAmount ? { discountAmount } : {}),
    ...(promoPercent ? { promoPercent } : {}),
    ...(eligibleSubtotal ? { eligibleSubtotal } : {}),
    ...(snapshot ? { priceSnapshot: snapshot } : {}),
    ...(events ? { events } : {}),
    subtotal,
    deliveryFee: number(row.delivery_fee, items.deliveryFee),
    total: number(row.total, items.total || Math.max(0, subtotal - (discountAmount ?? 0) + items.deliveryFee)),
    zoneId: items.zoneId || zoneName,
    zoneName: { en: zoneName },
    fulfilment,
    ...(fulfilment === 'delivery' && (deliveryCity || deliveryArea || deliveryAddress)
      ? { delivery: { city: deliveryCity, area: deliveryArea, address: deliveryAddress } }
      : {}),
    ...(fulfilment === 'pickup' && (pickupDate || text(row.pickup_showroom))
      ? {
          pickup: {
            showroom: text(row.pickup_showroom),
            date: pickupDate,
            ...(text(row.pickup_time) ? { time: text(row.pickup_time) } : {}),
          },
        }
      : {}),
    paymentStatus: PAYMENT_STATUSES.has(payment) ? payment : 'unpaid',
    ...(text(row.paid_at) ? { paidAt: text(row.paid_at) } : {}),
    ...(text(row.paid_by) ? { paidBy: text(row.paid_by) } : {}),
    ...(text(row.confirmed_at) ? { confirmedAt: text(row.confirmed_at) } : {}),
    ...(text(row.confirmed_by) ? { confirmedBy: text(row.confirmed_by) } : {}),
    status: ORDER_STATUSES.has(status) ? status : 'draft',
    customer: {
      fullName: text(row.customer_name),
      phone: text(row.customer_phone),
      city: deliveryCity,
      ...(text(row.notes) ? { notes: text(row.notes) } : {}),
    },
    sourcePage: text(row.source_page) || undefined,
  };
}

const hasEntries = (value) => Array.isArray(value) && value.length > 0;

function mergeOneOrder(existing, remote) {
  const merged = { ...existing, ...remote };

  // A parse mismatch or a legacy row must never erase a valid local snapshot.
  if (!hasEntries(remote.lines) && hasEntries(existing.lines)) merged.lines = existing.lines;
  if (!hasEntries(remote.bundleLines) && hasEntries(existing.bundleLines)) {
    merged.bundleLines = existing.bundleLines;
  }
  if (!hasEntries(remote.priceSnapshot) && hasEntries(existing.priceSnapshot)) {
    merged.priceSnapshot = existing.priceSnapshot;
  }
  if (!remote.promoCode && existing.promoCode) merged.promoCode = existing.promoCode;
  if (!(positiveNumber(remote.discountAmount) > 0) && positiveNumber(existing.discountAmount) > 0) {
    merged.discountAmount = existing.discountAmount;
  }
  if (!(positiveNumber(remote.promoPercent) > 0) && positiveNumber(existing.promoPercent) > 0) {
    merged.promoPercent = existing.promoPercent;
  }
  if (!(positiveNumber(remote.eligibleSubtotal) > 0) && positiveNumber(existing.eligibleSubtotal) > 0) {
    merged.eligibleSubtotal = existing.eligibleSubtotal;
  }

  // A locally recorded payment is never erased by a remote row that has not
  // caught up yet.
  if (existing.paymentStatus === 'paid' && remote.paymentStatus !== 'paid') {
    merged.paymentStatus = 'paid';
    merged.paidAt = existing.paidAt;
    merged.paidBy = existing.paidBy;
  }
  // Preserve client-only guest ownership token when merging minimized guest server rows.
  if (!merged.guestAccessToken && existing.guestAccessToken) {
    merged.guestAccessToken = existing.guestAccessToken;
  }
  return merged;
}

/**
 * Merges pulled remote orders into the local list. Matching uses remote id,
 * then reference (so a local draft that has not stored its remote id yet is
 * still merged instead of duplicated). Remote fields win, except valid local
 * line/snapshot data and a local paid record.
 */
export function mergeOrderRecords(localOrders, remoteOrders) {
  const local = Array.isArray(localOrders) ? localOrders : [];
  const remote = Array.isArray(remoteOrders) ? remoteOrders : [];
  const byKey = new Map();
  for (const order of local) {
    if (!order) continue;
    byKey.set(order.remoteId ?? order.reference, order);
  }

  for (const order of remote) {
    if (!order) continue;
    const key = order.remoteId ?? order.reference;
    let existingKey;
    let existing;
    if (byKey.has(key)) {
      existingKey = key;
      existing = byKey.get(key);
    } else if (order.reference) {
      for (const [candidateKey, candidate] of byKey) {
        if (candidate.reference === order.reference) {
          existingKey = candidateKey;
          existing = candidate;
          break;
        }
      }
    }
    const merged = existing ? mergeOneOrder(existing, order) : order;
    if (existingKey !== undefined && existingKey !== key) byKey.delete(existingKey);
    byKey.set(key, merged);
  }

  return [...byKey.values()];
}

/**
 * Merges an authoritative saved server row into the local record. The local
 * lookup id and database UUID stay stable; items, totals, reference, version
 * and server timestamps come from the saved row.
 */
export function authoritativeOrderFromRow(localOrder, row) {
  const current = isRecord(localOrder) ? localOrder : {};
  const remote = orderRecordFromRow(row);
  const merged = mergeOneOrder(current, remote);
  return {
    ...merged,
    id: current.id ?? merged.id,
    ...(current.databaseId ? { databaseId: current.databaseId } : {}),
    ...(current.guestAccessToken ? { guestAccessToken: current.guestAccessToken } : {}),
    remoteId: merged.remoteId ?? current.databaseId ?? current.remoteId,
    syncState: 'server_persisted',
  };
}
