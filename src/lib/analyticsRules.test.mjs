import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isVerifiedPaid,
  lowStockProducts,
  operationalSummary,
  popularProducts,
  revenueSummary,
  salesTrend,
} from './analyticsRules.mjs';

const paid = {
  reference: 'PN-26-0001',
  status: 'delivered',
  paymentStatus: 'paid',
  subtotal: 100,
  discountAmount: 10,
  deliveryFee: 25,
  total: 115,
  createdAt: '2026-12-10T10:00:00.000Z',
  lines: [
    { productId: 'p1', quantity: 2 },
    { productId: 'p2', quantity: 1 },
  ],
};

test('unpaid, cancelled and inconsistent orders never count as revenue', () => {
  assert.equal(isVerifiedPaid(paid), true);
  assert.equal(isVerifiedPaid({ ...paid, paymentStatus: 'unpaid' }), false);
  assert.equal(isVerifiedPaid({ ...paid, status: 'cancelled' }), false);
  assert.equal(isVerifiedPaid({ ...paid, total: 999 }), false);
  assert.equal(isVerifiedPaid({ ...paid, total: 0 }), false);
  assert.equal(isVerifiedPaid(null), false);

  const summary = revenueSummary([
    paid,
    { ...paid, reference: 'PN-26-0002', paymentStatus: 'unpaid' },
    { ...paid, reference: 'PN-26-0003', total: 5000 },
  ]);
  assert.equal(summary.paidCount, 1);
  assert.equal(summary.revenue, 115);
  assert.equal(summary.unpaidCount, 2);
  assert.equal(summary.averagePaid, 115);
});

test('the sales trend keeps zero days and only counts verified money', () => {
  const now = new Date('2026-12-12T12:00:00.000Z');
  const trend = salesTrend([paid, { ...paid, reference: 'x', total: 999 }], 3, now);
  assert.deepEqual(
    trend.map((row) => row.date),
    ['2026-12-10', '2026-12-11', '2026-12-12'],
  );
  assert.equal(trend[0].revenue, 115);
  assert.equal(trend[0].paidOrders, 1);
  assert.equal(trend[1].orders, 0);
  assert.equal(trend[1].revenue, 0);
});

test('popular products count pieces on paid orders only', () => {
  const result = popularProducts([paid, { ...paid, reference: 'y', paymentStatus: 'unpaid' }], 5);
  assert.deepEqual(result, [
    { productId: 'p1', quantity: 2 },
    { productId: 'p2', quantity: 1 },
  ]);
  assert.deepEqual(popularProducts([], 5), []);
});

test('operational summary separates pending work from revenue', () => {
  const summary = operationalSummary(
    [
      { status: 'draft' },
      { status: 'packed' },
      { status: 'delivered' },
      { status: 'cancelled' },
    ],
    [{ status: 'new' }, { status: 'closed' }],
    [{ status: 'pending' }, { status: 'approved' }],
  );
  assert.deepEqual(summary, {
    pendingOrders: 2,
    unconfirmedDrafts: 1,
    newInquiries: 1,
    pendingReviews: 1,
  });
});

test('low stock includes sold-out products first', () => {
  const result = lowStockProducts(
    [
      { id: 'a', name: { en: 'A' }, stock: 4 },
      { id: 'b', name: { en: 'B' }, stock: 0 },
      { id: 'c', name: { en: 'C' }, stock: 20 },
    ],
    5,
  );
  assert.deepEqual(
    result.map((item) => item.id),
    ['b', 'a'],
  );
  assert.equal(result[0].outOfStock, true);
  assert.equal(result[1].outOfStock, false);
});
