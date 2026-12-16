/**
 * Business analytics rules.
 *
 * Only a verified-paid order counts as revenue. An order counts as paid when
 * the desk recorded `paid`, the order is not cancelled, and its total still
 * matches subtotal − discount + delivery. Anything else is reported as unpaid
 * or unverified, never as money.
 */

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export function isVerifiedPaid(order) {
  if (!order || order.paymentStatus !== 'paid') return false;
  if (order.status === 'cancelled') return false;
  const subtotal = Number(order.subtotal) || 0;
  const discount = Number(order.discountAmount) || 0;
  const delivery = Number(order.deliveryFee) || 0;
  const total = Number(order.total) || 0;
  if (total <= 0) return false;
  return Math.abs(subtotal - discount + delivery - total) < 0.01;
}

export function revenueSummary(orders) {
  const list = Array.isArray(orders) ? orders : [];
  const paid = list.filter(isVerifiedPaid);
  const revenue = round2(paid.reduce((sum, order) => sum + (Number(order.total) || 0), 0));
  return {
    orderCount: list.length,
    paidCount: paid.length,
    unpaidCount: list.length - paid.length,
    revenue,
    averagePaid: paid.length > 0 ? round2(revenue / paid.length) : 0,
  };
}

/** One row per local day, newest last. Days without an order keep a zero row. */
export function salesTrend(orders, days = 14, now = new Date()) {
  const size = Math.max(1, Math.min(90, Number(days) || 14));
  const keys = [];
  for (let offset = size - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getTime());
    date.setDate(date.getDate() - offset);
    keys.push(date.toISOString().slice(0, 10));
  }
  const index = new Map(keys.map((key) => [key, { date: key, revenue: 0, paidOrders: 0, orders: 0 }]));
  for (const order of Array.isArray(orders) ? orders : []) {
    const key = String(order.createdAt ?? '').slice(0, 10);
    const row = index.get(key);
    if (!row) continue;
    row.orders += 1;
    if (isVerifiedPaid(order)) {
      row.revenue = round2(row.revenue + (Number(order.total) || 0));
      row.paidOrders += 1;
    }
  }
  return keys.map((key) => index.get(key));
}

/** Pieces sold per product on verified-paid orders. */
export function popularProducts(orders, limit = 5) {
  const counts = new Map();
  for (const order of Array.isArray(orders) ? orders : []) {
    if (!isVerifiedPaid(order)) continue;
    for (const line of Array.isArray(order.lines) ? order.lines : []) {
      const id = typeof line?.productId === 'string' ? line.productId : '';
      if (!id) continue;
      const quantity = Math.max(1, Number(line.quantity) || 1);
      counts.set(id, (counts.get(id) ?? 0) + quantity);
    }
  }
  return [...counts.entries()]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => b.quantity - a.quantity || a.productId.localeCompare(b.productId))
    .slice(0, Math.max(1, Number(limit) || 5));
}

/** Counts the desk must act on. No number here is treated as revenue. */
export function operationalSummary(orders, inquiries, reviews) {
  const list = Array.isArray(orders) ? orders : [];
  const pendingStatuses = new Set(['draft', 'sent_whatsapp', 'confirmed', 'packed', 'ready_for_pickup', 'shipped']);
  return {
    pendingOrders: list.filter((order) => pendingStatuses.has(order.status)).length,
    unconfirmedDrafts: list.filter((order) => order.status === 'draft' || order.status === 'sent_whatsapp').length,
    newInquiries: (Array.isArray(inquiries) ? inquiries : []).filter((item) => item.status === 'new').length,
    pendingReviews: (Array.isArray(reviews) ? reviews : []).filter((item) => item.status === 'pending').length,
  };
}

export function lowStockProducts(products, threshold = 5) {
  const max = Number.isFinite(Number(threshold)) ? Number(threshold) : 5;
  return (Array.isArray(products) ? products : [])
    .filter((product) => Number(product.stock) <= max)
    .map((product) => ({
      id: product.id,
      name: product.name,
      stock: Number(product.stock) || 0,
      outOfStock: (Number(product.stock) || 0) <= 0,
    }))
    .sort((a, b) => a.stock - b.stock);
}
