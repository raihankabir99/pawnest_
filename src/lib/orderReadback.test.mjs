import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mergeOrderRecords,
  orderRecordFromRow,
  parseOrderItems,
} from './orderReadback.mjs';

const baseRow = {
  id: '11111111-1111-4111-8111-111111111111',
  reference_code: 'PN-26-0101',
  customer_name: 'Noura',
  customer_phone: '+966551234567',
  delivery_zone: 'Al Hofuf',
  subtotal: 500,
  delivery_fee: 25,
  discount_amount: 50,
  promo_code: 'AHSA25',
  promo_percent: 25,
  eligible_subtotal: 500,
  total: 475,
  status: 'confirmed',
  payment_status: 'unpaid',
  fulfilment_method: 'delivery',
  delivery_city: 'Al Hofuf',
  delivery_area: 'Al Mazrouyah',
  delivery_address: 'Abu Bakr As Siddiq Rd, villa 12',
  created_at: '2026-12-16T08:00:00.000Z',
};

test('readback accepts canonical product_id lines and keeps variant, options and key', () => {
  const parsed = parseOrderItems({
    lines: [
      {
        product_id: 'ahsa-domed-salon-cage',
        variant_id: '00000000-0000-0000-0000-000000000001',
        key: 'ahsa-domed-salon-cage|size=small',
        quantity: 2,
        options: { size: 'small' },
      },
      { product_id: 'cold-pressed-grey-pellets', quantity: 1, options: {} },
    ],
    bundleLines: [{ bundleId: 'royal-starter-bundle', quantity: 1 }],
    promoCode: 'AHSA25',
    discountAmount: 50,
    deliveryFee: 25,
    total: 475,
    zoneId: 'al-ahsa',
    zoneName: { en: 'Al Ahsa' },
  });

  assert.deepEqual(parsed.lines, [
    {
      productId: 'ahsa-domed-salon-cage',
      variantId: '00000000-0000-0000-0000-000000000001',
      quantity: 2,
      options: { size: 'small' },
      key: 'ahsa-domed-salon-cage|size=small',
    },
    {
      productId: 'cold-pressed-grey-pellets',
      quantity: 1,
      key: 'cold-pressed-grey-pellets',
    },
  ]);
  assert.deepEqual(parsed.bundleLines, [{ bundleId: 'royal-starter-bundle', quantity: 1 }]);
  assert.equal(parsed.promoCode, 'AHSA25');
  assert.equal(parsed.zoneId, 'al-ahsa');
  assert.equal(parsed.zoneName, 'Al Ahsa');
});

test('readback still accepts legacy camelCase arrays and objects', () => {
  const fromArray = parseOrderItems([
    { productId: 'legacy-1', quantity: 3, options: { size: 'large' }, key: 'legacy-key' },
  ]);
  assert.deepEqual(fromArray.lines, [
    {
      productId: 'legacy-1',
      quantity: 3,
      options: { size: 'large' },
      key: 'legacy-key',
    },
  ]);

  const fromObject = parseOrderItems({
    lines: [{ productId: 'legacy-2', quantity: 2 }],
    bundleLines: [{ bundleId: 'bundle-1', quantity: 1 }],
  });
  assert.equal(fromObject.lines[0].productId, 'legacy-2');
  assert.equal(fromObject.lines[0].quantity, 2);
  assert.deepEqual(fromObject.bundleLines, [{ bundleId: 'bundle-1', quantity: 1 }]);
});

test('orderFromRow preserves frozen price_snapshot, promo columns and status history', () => {
  const snapshot = [
    {
      lineKey: 'ahsa-domed-salon-cage||{"size":"small"}',
      lineType: 'product',
      productId: 'ahsa-domed-salon-cage',
      variantId: null,
      options: { size: 'small' },
      quantity: 2,
      unitPrice: 225,
      regularPrice: 250,
    },
    {
      lineKey: 'bundle:royal-starter-bundle',
      lineType: 'bundle',
      bundleId: 'royal-starter-bundle',
      productId: null,
      quantity: 1,
      unitPrice: 2350,
    },
  ];
  const order = orderRecordFromRow({
    ...baseRow,
    items_json: {
      lines: [
        {
          product_id: 'ahsa-domed-salon-cage',
          key: 'ahsa-domed-salon-cage|size=small',
          quantity: 2,
          options: { size: 'small' },
        },
      ],
      bundleLines: [{ bundleId: 'royal-starter-bundle', quantity: 1 }],
      zoneId: 'al-ahsa',
      zoneName: { en: 'Al Ahsa' },
    },
    price_snapshot: snapshot,
    status_history: [
      { status: 'confirmed', at: '2026-12-16T09:00:00.000Z', by: 'admin@pawnest.sa' },
    ],
  });

  assert.deepEqual(order.priceSnapshot, snapshot);
  assert.equal(order.promoCode, 'AHSA25');
  assert.equal(order.discountAmount, 50);
  assert.equal(order.promoPercent, 25);
  assert.equal(order.eligibleSubtotal, 500);
  assert.equal(order.total, 475);
  assert.deepEqual(order.bundleLines, [{ bundleId: 'royal-starter-bundle', quantity: 1 }]);
  assert.equal(order.lines[0].productId, 'ahsa-domed-salon-cage');
  assert.equal(order.lines[0].options.size, 'small');
  assert.equal(order.lines[0].key, 'ahsa-domed-salon-cage|size=small');
  assert.deepEqual(order.events, [
    { status: 'confirmed', at: '2026-12-16T09:00:00.000Z', by: 'admin@pawnest.sa' },
  ]);
});

test('a bad items_json parse falls back to price_snapshot for lines and bundles', () => {
  const order = orderRecordFromRow({
    ...baseRow,
    items_json: { line_items: 'wrong field name' },
    price_snapshot: [
      {
        lineKey: 'food-1',
        lineType: 'product',
        productId: 'food-1',
        variantId: null,
        options: {},
        quantity: 4,
        unitPrice: 40,
      },
      {
        lineKey: 'bundle:royal-starter-bundle',
        lineType: 'bundle',
        bundleId: 'royal-starter-bundle',
        productId: null,
        quantity: 1,
        unitPrice: 2350,
      },
      {
        lineKey: 'bundle:royal-starter-bundle:food-1',
        lineType: 'bundle_component',
        bundleId: 'royal-starter-bundle',
        productId: 'food-1',
        quantity: 1,
        unitPrice: 0,
      },
    ],
  });

  assert.deepEqual(order.lines, [
    { productId: 'food-1', quantity: 4, key: 'food-1' },
  ]);
  assert.deepEqual(order.bundleLines, [{ bundleId: 'royal-starter-bundle', quantity: 1 }]);
});

test('invalid items_json never throws', () => {
  const order = orderRecordFromRow({ ...baseRow, items_json: '{not-json' });
  assert.deepEqual(order.lines, []);
  assert.equal(order.bundleLines, undefined);
});

test('mergeCloudOrders keeps valid local lines when a remote row parses empty', () => {
  const local = {
    id: 'order-local',
    remoteId: baseRow.id,
    reference: baseRow.reference_code,
    lines: [
      { productId: 'product-a', variantId: 'variant-a', quantity: 2, options: { size: 'small' }, key: 'k-a' },
    ],
    bundleLines: [{ bundleId: 'royal-starter-bundle', quantity: 1 }],
    promoCode: 'AHSA25',
    discountAmount: 50,
    priceSnapshot: [{ productId: 'product-a', quantity: 2, unitPrice: 100 }],
    status: 'confirmed',
    paymentStatus: 'paid',
    paidAt: '2026-12-16T10:00:00.000Z',
    paidBy: 'admin@pawnest.sa',
  };
  const remote = orderRecordFromRow({
    ...baseRow,
    items_json: { lines: [] },
    status: 'shipped',
    payment_status: 'unpaid',
  });

  const [merged] = mergeOrderRecords([local], [remote]);
  assert.deepEqual(merged.lines, local.lines);
  assert.deepEqual(merged.bundleLines, local.bundleLines);
  assert.deepEqual(merged.priceSnapshot, local.priceSnapshot);
  assert.equal(merged.promoCode, 'AHSA25');
  assert.equal(merged.discountAmount, 50);
  assert.equal(merged.status, 'shipped');
  assert.equal(merged.paymentStatus, 'paid');
  assert.equal(merged.paidAt, local.paidAt);
  assert.equal(merged.paidBy, local.paidBy);
});

test('mergeCloudOrders matches a local draft by reference and adopts the remote id', () => {
  const local = {
    id: 'order-local-2',
    reference: 'PN-26-0101',
    lines: [{ productId: 'local-product', quantity: 1, key: 'local-product' }],
    status: 'draft',
    paymentStatus: 'unpaid',
  };
  const remote = orderRecordFromRow({
    ...baseRow,
    items_json: {
      lines: [{ product_id: 'server-product', quantity: 3, key: 'server-product' }],
    },
    status: 'confirmed',
  });

  const merged = mergeOrderRecords([local], [remote]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].remoteId, baseRow.id);
  assert.equal(merged[0].status, 'confirmed');
  assert.deepEqual(merged[0].lines, [
    { productId: 'server-product', quantity: 3, key: 'server-product' },
  ]);
});

test('remote rows with no local match are appended unchanged', () => {
  const remote = orderRecordFromRow({
    ...baseRow,
    items_json: {
      lines: [{ product_id: 'server-product', quantity: 1 }],
    },
  });
  const merged = mergeOrderRecords([], [remote]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].remoteId, baseRow.id);
  assert.equal(merged[0].lines[0].productId, 'server-product');
});
