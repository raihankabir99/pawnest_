/**
 * Order snapshot and authoritative-message helpers.
 *
 * Pure module shared by the cart and `node --test`:
 *   - the commercial snapshot hash freezes what the customer is buying;
 *   - a changed bag or promo needs an explicit new checkout attempt;
 *   - the WhatsApp message is built from the saved server row, never from the
 *     local preview or the earlier quote.
 */

const normalizeOptions = (options) => {
  if (!options || typeof options !== 'object') return {};
  return Object.keys(options)
    .filter((key) => options[key] !== undefined && options[key] !== null && options[key] !== '')
    .sort()
    .reduce((acc, key) => {
      acc[key] = String(options[key]);
      return acc;
    }, {});
};

function sortedLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .map((line) => ({
      productId: String(line?.productId ?? line?.product_id ?? ''),
      ...(line?.variantId || line?.variant_id ? { variantId: String(line.variantId ?? line.variant_id) } : {}),
      options: normalizeOptions(line?.options),
      quantity: Math.max(1, Math.trunc(Number(line?.quantity) || 1)),
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

function sortedBundles(bundles) {
  return (Array.isArray(bundles) ? bundles : [])
    .map((line) => ({
      bundleId: String(line?.bundleId ?? line?.bundle_id ?? ''),
      quantity: Math.max(1, Math.trunc(Number(line?.quantity) || 1)),
    }))
    .sort((a, b) => a.bundleId.localeCompare(b.bundleId));
}

/** The commercial part of an order: items, promo, fulfilment and zone. */
export function commercialSnapshot(order) {
  return {
    lines: sortedLines(order?.lines),
    bundles: sortedBundles(order?.bundleLines ?? order?.bundles ?? []),
    promoCode: String(order?.promoCode ?? order?.promo_code ?? '').trim().toUpperCase() || null,
    fulfilment: order?.fulfilment === 'pickup' ? 'pickup' : 'delivery',
    zoneId: String(order?.zoneId ?? order?.zone_id ?? ''),
  };
}

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** Deterministic hash of the commercial snapshot. */
export function commercialSnapshotHash(order) {
  return fnv1a(JSON.stringify(commercialSnapshot(order)));
}

export function snapshotsMatch(left, right) {
  return commercialSnapshotHash(left) === commercialSnapshotHash(right);
}

function money(value) {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Compares the quoted numbers with the authoritative saved order. Returns
 * `null` when they match, or a reason code when WhatsApp must stay blocked.
 */
export function authoritativeMismatch(quoted, authoritative) {
  if (!authoritative || typeof authoritative !== 'object') return 'authoritative_missing';
  const tolerance = 0.01;
  const pairs = [
    ['subtotal', money(quoted?.subtotal), money(authoritative.subtotal ?? authoritative.subtotal)],
    [
      'discount',
      money(quoted?.discount),
      money(authoritative.discountAmount ?? authoritative.discount_amount ?? authoritative.discount),
    ],
    [
      'delivery_fee',
      money(quoted?.deliveryFee),
      money(authoritative.deliveryFee ?? authoritative.delivery_fee),
    ],
    ['total', money(quoted?.total), money(authoritative.total)],
  ];
  for (const [name, left, right] of pairs) {
    if (Math.abs(left - right) > tolerance) return `${name}_changed`;
  }
  const quotedPromo = String(quoted?.promoCode ?? '').trim().toUpperCase() || null;
  const savedPromo =
    String(authoritative.promoCode ?? authoritative.promo_code ?? '').trim().toUpperCase() || null;
  if (quotedPromo !== savedPromo) return 'promo_changed';
  return null;
}

const text = (value) => (typeof value === 'string' ? value : '');

/**
 * Builds the message input from a saved order or server row. All money,
 * items, quantities, reference and details come from the saved record. Only
 * the localized product name comes from the frozen price snapshot when the row
 * carries one.
 */
export function messageInputFromAuthoritativeOrder(order, { lang = 'en' } = {}) {
  const arabic = lang === 'ar';
  const snapshot = Array.isArray(order?.priceSnapshot)
    ? order.priceSnapshot
    : Array.isArray(order?.price_snapshot)
      ? order.price_snapshot
      : [];
  const lines = [];
  const bundles = [];
  for (const entry of snapshot) {
    if (!entry || typeof entry !== 'object') continue;
    const type = entry.lineType ?? entry.line_type ?? 'product';
    const name = arabic
      ? text(entry.productNameAr ?? entry.product_name_ar) || text(entry.productNameEn ?? entry.product_name_en)
      : text(entry.productNameEn ?? entry.product_name_en) || text(entry.productNameAr ?? entry.product_name_ar);
    if (type === 'bundle') {
      bundles.push({
        name: name || text(entry.bundleId),
        quantity: Number(entry.quantity) || 1,
        price: money(entry.unitPrice ?? entry.unit_price),
      });
      continue;
    }
    if (type === 'bundle_component') continue;
    const variant = arabic
      ? text(entry.variantNameAr ?? entry.variant_name_ar)
      : text(entry.variantNameEn ?? entry.variant_name_en);
    const options = entry.options && typeof entry.options === 'object' ? entry.options : {};
    lines.push({
      name: name || text(entry.productId ?? entry.product_id) || 'Item',
      quantity: Math.max(1, Number(entry.quantity) || 1),
      unitPrice: money(entry.unitPrice ?? entry.unit_price),
      ...(options.size ? { options: { size: options.size } } : variant ? {} : {}),
    });
  }

  const fulfilment = (order?.fulfilment ?? order?.fulfilment_method) === 'pickup' ? 'pickup' : 'delivery';
  const deliverySource = order?.delivery;
  const pickupSource = order?.pickup;
  const delivery =
    fulfilment === 'delivery'
      ? {
          city: text(deliverySource?.city ?? order?.delivery_city),
          area: text(deliverySource?.area ?? order?.delivery_area),
          address: text(deliverySource?.address ?? order?.delivery_address),
        }
      : undefined;
  const pickup =
    fulfilment === 'pickup'
      ? {
          showroom: text(pickupSource?.showroom ?? order?.pickup_showroom),
          date: text(pickupSource?.date ?? order?.pickup_date),
          ...(text(pickupSource?.time ?? order?.pickup_time)
            ? { time: text(pickupSource?.time ?? order?.pickup_time) }
            : {}),
        }
      : undefined;

  return {
    reference: text(order?.reference ?? order?.reference_code),
    customer: {
      name: text(order?.customer?.fullName ?? order?.customer?.name ?? order?.customer_name),
      phone: text(order?.customer?.phone ?? order?.customer_phone),
    },
    fulfilment,
    ...(delivery ? { delivery } : {}),
    ...(pickup ? { pickup } : {}),
    lines,
    ...(bundles.length > 0 ? { bundles } : {}),
    subtotal: money(order?.subtotal),
    discount: money(order?.discountAmount ?? order?.discount_amount ?? order?.discount),
    promoCode: text(order?.promoCode ?? order?.promo_code) || undefined,
    deliveryFee: money(order?.deliveryFee ?? order?.delivery_fee),
    total: money(order?.total),
    notes: text(order?.customer?.notes ?? order?.notes) || undefined,
  };
}
