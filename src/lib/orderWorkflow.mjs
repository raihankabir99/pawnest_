/**
 * Order workflow — pure helpers shared by the cart, the WhatsApp handoff, the
 * local store and the staff desk.
 *
 * Nothing here touches the DOM, `localStorage` or Supabase, so every rule below
 * is unit tested with `node --test`. The components own the copy; this module
 * owns the arithmetic, the allowed status moves and the message body.
 */

/** Every order status the storefront and the desk understand. */
export const ORDER_STATUSES = [
  'draft',
  'sent_whatsapp',
  'confirmed',
  'packed',
  'ready_for_pickup',
  'shipped',
  'delivered',
  'cancelled',
];

/**
 * Allowed moves from each status. `draft` is the pre-handoff record; a delivered
 * or cancelled order is final. A status may always stay where it is.
 */
export const ORDER_FLOW = {
  draft: ['sent_whatsapp', 'confirmed', 'cancelled'],
  sent_whatsapp: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['ready_for_pickup', 'shipped', 'cancelled'],
  ready_for_pickup: ['delivered', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

export const PAYMENT_STATUSES = ['unpaid', 'paid'];
export const FULFILMENT_METHODS = ['delivery', 'pickup'];

export function isOrderStatus(value) {
  return ORDER_STATUSES.includes(value);
}

export function isPaymentStatus(value) {
  return PAYMENT_STATUSES.includes(value);
}

export function isFulfilment(value) {
  return FULFILMENT_METHODS.includes(value);
}

/** Status moves offered to staff, in workflow order. */
export function nextStatuses(from) {
  return ORDER_FLOW[from] ?? [];
}

export function canTransition(from, to) {
  if (from === to) return true;
  return nextStatuses(from).includes(to);
}

/* ------------------------------------------------------------------ *
 * Order references
 *
 * A reference is `PN-YY-NNNN`. `BL-` drafts from before the rename stay
 * readable and their numbers stay used. The rules for taking the next number
 * after the shop's database refuses one live here, so they can be tested
 * without a browser, a store or Supabase.
 * ------------------------------------------------------------------ */

/** The prefix a new reference uses. */
export const ORDER_PREFIX = 'PN';

/** How many references one draft may try before the save reports a failure. */
export const MAX_REFERENCE_ATTEMPTS = 3;

const REFERENCE_PATTERN = /^(?:PN|BL)-(\d{2})-(\d{4})$/i;

/** The parts of a reference, or `null` when the text is not one. */
export function parseOrderReference(value) {
  const match = REFERENCE_PATTERN.exec(String(value ?? '').trim());
  if (!match) return null;
  return { prefix: match[0].slice(0, 2).toUpperCase(), year: Number(match[1]), number: Number(match[2]) };
}

/** The highest number in use, whatever the prefix. `0` when none is a reference. */
export function highestReferenceNumber(references) {
  if (!Array.isArray(references)) return 0;
  let highest = 0;
  for (const reference of references) {
    const parsed = parseOrderReference(reference);
    if (parsed && parsed.number > highest) highest = parsed.number;
  }
  return highest;
}

/**
 * The next free reference: one above the highest number in use. A shop that
 * started on `BL-26-0007` issues `PN-26-0008` rather than reusing a number.
 */
export function nextOrderReference(references = [], year = new Date().getFullYear()) {
  const next = highestReferenceNumber(references) + 1;
  return `${ORDER_PREFIX}-${String(year).slice(2)}-${String(next).padStart(4, '0')}`;
}

/**
 * What one save attempt should try next when the database already holds the
 * draft's reference.
 *
 * Pure: it reads the draft, the numbers in use and the attempts already made,
 * and returns a new attempt or `null`. The draft's `id` is copied unchanged, so
 * a renumber can never make a second order. `attemptsMade` includes the attempt
 * that was just refused.
 */
export function nextReferenceAttempt(
  draft,
  referencesInUse = [],
  { attemptsMade = 1, maxAttempts = MAX_REFERENCE_ATTEMPTS, year, renumberedFrom } = {},
) {
  if (!draft || !parseOrderReference(draft.reference)) return null;
  if (!Number.isFinite(attemptsMade) || attemptsMade >= maxAttempts) return null;

  const taken = Array.isArray(referencesInUse) ? referencesInUse.slice() : [];
  // The refused number is in use even if the caller forgot to list it.
  if (!taken.includes(draft.reference)) taken.push(draft.reference);

  const parsed = parseOrderReference(draft.reference);
  const nextYear = year ?? 2000 + parsed.year;
  return {
    id: draft.id,
    reference: nextOrderReference(taken, nextYear),
    attemptsMade: attemptsMade + 1,
    renumberedFrom: renumberedFrom ?? draft.reference,
  };
}

/* ------------------------------------------------------------------ *
 * Cart lines and product options
 * ------------------------------------------------------------------ */

/**
 * A chosen variant is a cart line of its own. The key is stable across a
 * refresh because it is derived from the product id and the sorted options.
 */
export function lineKey(line) {
  const productId = line?.productId ?? '';
  const options = line?.options ?? {};
  const parts = Object.keys(options)
    .filter((name) => options[name] !== undefined && options[name] !== '')
    .sort()
    .map((name) => `${name}=${options[name]}`);
  return parts.length > 0 ? `${productId}|${parts.join('&')}` : productId;
}

function sameOptions(left, right) {
  const normalise = (value) => Object.entries(value && typeof value === 'object' ? value : {})
    .filter(([, item]) => item !== undefined && item !== null && item !== '')
    .map(([name, item]) => [name, String(item)])
    .sort(([a], [b]) => String(a).localeCompare(String(b)));
  const a = normalise(left);
  const b = normalise(right);
  return a.length === b.length && a.every(([name, item], index) => name === b[index][0] && item === b[index][1]);
}

/**
 * Finds the price of one cart line in the server quote's `lines` array.
 * Matching by variant and options keeps two sizes of the same product apart,
 * even when each size has its own price.
 */
export function quoteLineUnitPrice(lines, line) {
  if (!Array.isArray(lines) || !line?.productId) return undefined;
  const candidates = lines.filter((entry) =>
    entry && entry.productId === line.productId && Number.isFinite(Number(entry.unitPrice)),
  );
  if (line.variantId) {
    const exact = candidates.find((entry) => entry.variantId === line.variantId);
    if (exact) return Number(exact.unitPrice);
  }
  const optionMatch = candidates.find((entry) => sameOptions(entry.options, line.options));
  return optionMatch ? Number(optionMatch.unitPrice) : undefined;
}

/**
 * Canonical order line sent to the database and the WhatsApp intake. The
 * database validates it and still computes its own key; the client key is kept
 * for tracing without being trusted for price or stock.
 */
export function databaseOrderLines(lines) {
  return (Array.isArray(lines) ? lines : []).map((line) => ({
    product_id: line.productId,
    ...(line.variantId ? { variant_id: line.variantId } : {}),
    key: line.key ?? lineKey(line),
    quantity: line.quantity,
    options: line.options ?? {},
  }));
}

export function databaseBundleLines(bundleLines) {
  return (Array.isArray(bundleLines) ? bundleLines : []).map((line) => ({
    bundleId: line.bundleId,
    quantity: line.quantity,
  }));
}

/** The options a product really offers — only `size` exists in the catalogue. */
export function availableOptions(product) {
  const sizes = Array.isArray(product?.sizes) ? product.sizes.filter(Boolean) : [];
  return sizes.length > 0 ? { size: sizes.slice() } : {};
}

/**
 * Keeps only options the product actually offers. A product without options
 * always resolves to `{}`, so nothing is invented for it.
 */
export function sanitizeOptions(product, options) {
  const allowed = availableOptions(product);
  const next = {};
  if (allowed.size && options && allowed.size.includes(options.size)) {
    next.size = options.size;
  }
  return next;
}

export function optionsValid(product, options) {
  const allowed = availableOptions(product);
  if (!options || Object.keys(options).length === 0) return true;
  return Object.keys(options).every((name) => {
    const list = allowed[name];
    return Array.isArray(list) && list.includes(options[name]);
  });
}

/** Replaces a line's identity so callers never forget to set the key. */
export function withLineIdentity(line) {
  return { ...line, key: lineKey(line) };
}

/**
 * Adds a product (and its chosen options) to the bag. Stock and the 20-unit cap
 * are unchanged from the original single-line behaviour; only the identity of
 * the line is now variant-aware.
 */
export function addLineToCart(cart, product, quantity = 1, options) {
  const lines = Array.isArray(cart) ? cart : [];
  if (!product) return { cart: lines, added: false };
  const safeQty = Math.max(1, Math.floor(Number.isFinite(quantity) ? quantity : 1));
  // A size the product really offers is kept; a product with no sizes simply
  // ignores it, so nothing fake is ever stored on the line.
  const offered = availableOptions(product);
  if (offered.size && options?.size && !offered.size.includes(options.size)) {
    return { cart: lines, added: false };
  }
  const chosen = sanitizeOptions(product, options);
  let variant = null;
  let availableStock = Number(product.stock);
  if (product.inventoryMode === 'variant') {
    if (!chosen.size) return { cart: lines, added: false };
    variant = (Array.isArray(product.variants) ? product.variants : []).find(
      (item) => item && item.active !== false && item.optionValues?.size === chosen.size,
    );
    if (!variant || Number(variant.stock) <= 0) return { cart: lines, added: false };
    availableStock = Number(variant.stock);
  }
  if (!Number.isFinite(availableStock) || availableStock <= 0) {
    return { cart: lines, added: false };
  }
  const maxAllowed = Math.min(availableStock, 20);
  const nextLine = withLineIdentity({
    productId: product.id,
    quantity: safeQty,
    ...(chosen.size ? { options: chosen } : {}),
    ...(variant ? { variantId: variant.id } : {}),
  });
  const index = lines.findIndex((line) => lineKey(line) === nextLine.key);

  if (index >= 0) {
    const existing = lines[index];
    const nextQuantity = Math.min(existing.quantity + safeQty, maxAllowed);
    if (nextQuantity === existing.quantity) return { cart: lines, added: false };
    const next = lines.slice();
    next[index] = {
      ...existing,
      quantity: nextQuantity,
      key: nextLine.key,
      ...(variant ? { variantId: variant.id } : {}),
    };
    return { cart: next, added: true };
  }

  return { cart: [...lines, { ...nextLine, quantity: Math.min(safeQty, maxAllowed) }], added: true };
}

export function setLineQuantity(cart, key, quantity) {
  const lines = Array.isArray(cart) ? cart : [];
  if (quantity <= 0) return lines.filter((line) => lineKey(line) !== key);
  return lines.map((line) => (lineKey(line) === key ? { ...line, quantity } : line));
}

export function removeLine(cart, key) {
  return (Array.isArray(cart) ? cart : []).filter((line) => lineKey(line) !== key);
}

/** Finds the line a legacy `productId` call means: the first one, if any. */
export function firstLineForProduct(cart, productId) {
  return (Array.isArray(cart) ? cart : []).find((line) => line.productId === productId);
}

/* ------------------------------------------------------------------ *
 * Checkout validation
 * ------------------------------------------------------------------ */

const SAUDI_MOBILE_CANONICAL = /^\+9665\d{8}$/;

/**
 * Normalizes valid Saudi mobile numbers (`05XXXXXXXX`, `9665XXXXXXXX`,
 * `+9665XXXXXXXX`) into the canonical E.164 representation `+9665XXXXXXXX`.
 * Malformed inputs (including double country codes like `9669665...` or
 * `+96605...` or stray internal `+` signs) are rejected by `isValidSaudiPhone`.
 */
export function normalisePhone(phone) {
  const raw = String(phone ?? '').trim();
  if (!raw) return '';
  if (/\+/.test(raw.slice(1))) return '';
  const stripped = raw.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(stripped)) return stripped;
  if (/^05\d{8}$/.test(stripped)) return `+966${stripped.slice(1)}`;
  if (/^9665\d{8}$/.test(stripped)) return `+${stripped}`;
  if (/^\+9665\d{8}$/.test(stripped)) return stripped;
  return stripped;
}

export function isValidSaudiPhone(phone) {
  return SAUDI_MOBILE_CANONICAL.test(normalisePhone(phone));
}

export function isPastDate(value, today = new Date()) {
  if (!value) return false;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return false;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return date.getTime() < start.getTime();
}

/**
 * Checks the whole checkout in one place. Delivery needs a zone and an address;
 * pickup needs a date and never needs a zone or a delivery fee.
 */
export function validateCheckout(input = {}) {
  const fulfilment = isFulfilment(input.fulfilment) ? input.fulfilment : 'delivery';
  const errors = {};
  if (String(input.name ?? '').trim().length < 2) errors.name = 'name';
  if (!isValidSaudiPhone(input.phone)) errors.phone = 'phone';

  if (fulfilment === 'delivery') {
    if (!input.zoneId) errors.zoneId = 'zoneId';
    if (String(input.city ?? '').trim().length < 2) errors.city = 'city';
    if (String(input.area ?? '').trim().length < 2) errors.area = 'area';
    if (String(input.address ?? '').trim().length < 8) errors.address = 'address';
  } else {
    if (!input.pickupDate) errors.pickupDate = 'pickupDate';
    else if (isPastDate(input.pickupDate, input.today ?? new Date())) errors.pickupDate = 'pickupDate';
  }

  return { ok: Object.keys(errors).length === 0, fulfilment, errors };
}

/**
 * Preview delivery fee: a number, or `null` when delivery has no usable zone.
 * Pickup is always free. The final fee always comes from `order_quote`.
 */
export function resolveDeliveryFee({ fulfilment, zone, subtotal }) {
  if (fulfilment === 'pickup') return 0;
  if (!zone || zone.active === false || typeof zone.fee !== 'number' || !Number.isFinite(zone.fee)) return null;
  if (!Number.isFinite(Number(zone.freeOver))) return null;
  return subtotal >= zone.freeOver ? 0 : zone.fee;
}

export function orderTotal({ subtotal, discount = 0, deliveryFee = 0 }) {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const safeDiscount = Math.min(safeSubtotal, Math.max(0, Number(discount) || 0));
  const safeFee = Math.max(0, Number(deliveryFee) || 0);
  return Math.max(0, safeSubtotal - safeDiscount + safeFee);
}

/** Order status and payment status are separate: confirming never pays. */
export function paymentStatusOf(order) {
  return isPaymentStatus(order?.paymentStatus) ? order.paymentStatus : 'unpaid';
}

/** The patch that records a staff action, with who did it and when. */
export function orderStatusPatch(order, status, meta = {}) {
  if (!isOrderStatus(status)) return null;
  const from = isOrderStatus(order?.status) ? order.status : 'draft';
  if (!canTransition(from, status)) return null;
  const at = meta.at ?? new Date().toISOString();
  const events = Array.isArray(order?.events) ? order.events.slice() : [];
  if (from !== status || events.length === 0) {
    events.push({ status, at, ...(meta.by ? { by: meta.by } : {}) });
  }
  const patch = { status, events };
  if (status === 'confirmed') {
    patch.confirmedAt = meta.at ?? new Date().toISOString();
    if (meta.by) patch.confirmedBy = meta.by;
  }
  return patch;
}

/**
 * The payment patch. Only staff call this, and the order status is untouched:
 * a paid order can still be packed, and a packed order can still be unpaid.
 */
export function paymentPatch(order, status, meta = {}) {
  if (!isPaymentStatus(status)) return null;
  const at = meta.at ?? new Date().toISOString();
  if (status === 'paid') {
    return {
      paymentStatus: 'paid',
      paidAt: at,
      ...(meta.by ? { paidBy: meta.by } : {}),
    };
  }
  return { paymentStatus: 'unpaid', paidAt: undefined, paidBy: undefined };
}

/* ------------------------------------------------------------------ *
 * WhatsApp message
 * ------------------------------------------------------------------ */

const COPY = {
  en: {
    greeting: 'Hello PawNest, I would like to place this order.',
    reference: 'Reference',
    name: 'Name',
    phone: 'Mobile',
    fulfilment: 'Fulfilment',
    delivery: 'Delivery',
    pickup: 'Store pickup',
    city: 'City',
    area: 'Area',
    address: 'Address',
    showroom: 'Showroom',
    pickupDate: 'Pickup date',
    pickupTime: 'Pickup time',
    items: 'Items',
    options: 'Option',
    subtotal: 'Subtotal',
    discount: 'Discount',
    deliveryFee: 'Delivery fee',
    total: 'Total',
    notes: 'Notes',
    payment: 'Payment: in person at the showroom. Staff will confirm the order on WhatsApp.',
    free: 'Free',
    each: 'each',
    qty: 'Qty',
  },
  ar: {
    greeting: 'مرحبًا PawNest، أرغب في تسجيل هذا الطلب.',
    reference: 'رقم الطلب',
    name: 'الاسم',
    phone: 'الجوال',
    fulfilment: 'طريقة الاستلام',
    delivery: 'توصيل',
    pickup: 'استلام من المعرض',
    city: 'المدينة',
    area: 'الحي',
    address: 'العنوان',
    showroom: 'المعرض',
    pickupDate: 'تاريخ الاستلام',
    pickupTime: 'وقت الاستلام',
    items: 'المنتجات',
    options: 'الخيار',
    subtotal: 'المجموع الفرعي',
    discount: 'الخصم',
    deliveryFee: 'رسوم التوصيل',
    total: 'الإجمالي',
    notes: 'ملاحظات',
    payment: 'الدفع: حضوريًا في المعرض. سيؤكد الفريق الطلب عبر واتساب.',
    free: 'مجاني',
    each: 'للوحدة',
    qty: 'الكمية',
  },
};

const SIZE_LABELS = {
  en: { small: 'Small', medium: 'Medium', large: 'Large' },
  ar: { small: 'صغير', medium: 'متوسط', large: 'كبير' },
};

const defaultMoney = (value) =>
  `${Number(value ?? 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} SAR`;

function optionLabel(options, lang) {
  if (!options || !options.size) return '';
  return SIZE_LABELS[lang]?.[options.size] ?? options.size;
}

/**
 * Builds the handoff message. `order` carries plain values — names already
 * resolved in the visitor's language — so the message is reproducible in a test
 * and identical in the cart and the desk.
 *
 * A wa.me link only opens WhatsApp. Nothing here claims the message was sent.
 */
export function buildOrderMessage(order, lang = 'en', money = defaultMoney) {
  const copy = COPY[lang] === COPY.ar ? COPY.ar : COPY.en;
  const label = lang === 'ar' ? 'ar' : 'en';
  const lines = [];
  lines.push('*PawNest · Al Hofuf*');
  lines.push(copy.greeting);
  lines.push('');
  lines.push(`${copy.reference}: ${order.reference ?? '—'}`);
  if (order.customer?.name) lines.push(`${copy.name}: ${order.customer.name}`);
  if (order.customer?.phone) {
    const formattedPhone = isValidSaudiPhone(order.customer.phone) ? normalisePhone(order.customer.phone) : order.customer.phone;
    lines.push(`${copy.phone}: ${formattedPhone}`);
  }
  lines.push('');
  lines.push(`${copy.fulfilment}: ${order.fulfilment === 'pickup' ? copy.pickup : copy.delivery}`);

  if (order.fulfilment === 'pickup') {
    if (order.pickup?.showroom) lines.push(`${copy.showroom}: ${order.pickup.showroom}`);
    if (order.pickup?.date) lines.push(`${copy.pickupDate}: ${order.pickup.date}`);
    if (order.pickup?.time) lines.push(`${copy.pickupTime}: ${order.pickup.time}`);
  } else if (order.delivery) {
    if (order.delivery.city) lines.push(`${copy.city}: ${order.delivery.city}`);
    if (order.delivery.area) lines.push(`${copy.area}: ${order.delivery.area}`);
    if (order.delivery.address) lines.push(`${copy.address}: ${order.delivery.address}`);
  }

  const items = Array.isArray(order.lines) ? order.lines : [];
  if (items.length > 0) {
    lines.push('');
    lines.push(`${copy.items}:`);
    items.forEach((item, index) => {
      const option = optionLabel(item.options, lang);
      const price = money(item.unitPrice);
      lines.push(
        `${index + 1}. ${item.name}${option ? ` — ${copy.options}: ${option}` : ''}`,
      );
      lines.push(`   ${copy.qty} ${item.quantity} × ${price} = ${money(item.unitPrice * item.quantity)}`);
    });
  }

  const bundles = Array.isArray(order.bundles) ? order.bundles : [];
  for (const bundle of bundles) {
    lines.push(`${bundle.quantity ?? 1} × ${bundle.name} — ${money(bundle.price * (bundle.quantity ?? 1))}`);
  }

  lines.push('');
  lines.push(`${copy.subtotal}: ${money(order.subtotal)}`);
  if (order.discount > 0) {
    lines.push(`${copy.discount}${order.promoCode ? ` (${order.promoCode})` : ''}: -${money(order.discount)}`);
  }
  if (order.fulfilment === 'pickup' || order.deliveryFee === 0) {
    lines.push(`${copy.deliveryFee}: ${copy.free}`);
  } else if (order.deliveryFee > 0) {
    lines.push(`${copy.deliveryFee}: ${money(order.deliveryFee)}`);
  }
  lines.push(`${copy.total}: ${money(order.total)}`);

  if (order.notes) {
    lines.push('');
    lines.push(`${copy.notes}: ${order.notes}`);
  }

  lines.push('');
  lines.push(copy.payment);

  return lines.join('\n');
}

/** Totals must match the recorded lines; the desk shows a warning when not. */
export function totalsAreConsistent(order) {
  const subtotal = Number(order?.subtotal) || 0;
  const discount = Number(order?.discountAmount) || 0;
  const deliveryFee = Number(order?.deliveryFee) || 0;
  const expected = orderTotal({ subtotal, discount, deliveryFee });
  const recorded = Number(order?.total);
  if (!Number.isFinite(recorded)) return false;
  return Math.abs(expected - recorded) < 0.01;
}
