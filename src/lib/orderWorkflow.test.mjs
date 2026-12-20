import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addLineToCart,
  buildOrderMessage,
  canTransition,
  isPastDate,
  lineKey,
  MAX_REFERENCE_ATTEMPTS,
  nextReferenceAttempt,
  nextStatuses,
  optionsValid,
  orderStatusPatch,
  orderTotal,
  paymentPatch,
  paymentStatusOf,
  resolveDeliveryFee,
  sanitizeOptions,
  setLineQuantity,
  removeLine,
  totalsAreConsistent,
  validateCheckout,
} from './orderWorkflow.mjs';

const habitat = { id: 'habitat-1', stock: 4, sizes: ['medium', 'large'] };
const food = { id: 'food-1', stock: 30 };

test('a chosen size is its own cart line, a plain product keeps its id', () => {
  const plain = { productId: 'food-1', quantity: 1 };
  const medium = { productId: 'habitat-1', quantity: 1, options: { size: 'medium' } };
  const large = { productId: 'habitat-1', quantity: 1, options: { size: 'large' } };

  assert.equal(lineKey(plain), 'food-1');
  assert.notEqual(lineKey(medium), lineKey(large));
  assert.equal(lineKey(medium), 'habitat-1|size=medium');
});

test('two sizes of the same product stay separate; the same size merges', () => {
  let cart = addLineToCart([], habitat, 1, { size: 'medium' }).cart;
  cart = addLineToCart(cart, habitat, 1, { size: 'large' }).cart;
  assert.equal(cart.length, 2);

  cart = addLineToCart(cart, habitat, 2, { size: 'medium' }).cart;
  assert.equal(cart.length, 2);
  assert.equal(cart[0].quantity, 3);
  assert.equal(cart[1].quantity, 1);
});

test('stock and the 20 unit cap still apply per line', () => {
  const result = addLineToCart([], habitat, 50, { size: 'medium' });
  assert.equal(result.added, true);
  assert.equal(result.cart[0].quantity, 4);

  const empty = addLineToCart([], { id: 'out', stock: 0 }, 1);
  assert.equal(empty.added, false);
  assert.equal(empty.cart.length, 0);
});

test('an option the product does not offer is refused', () => {
  assert.equal(optionsValid(food, { size: 'large' }), false);
  assert.deepEqual(sanitizeOptions(food, { size: 'large' }), {});
  assert.deepEqual(sanitizeOptions(habitat, { size: 'large' }), { size: 'large' });

  const refused = addLineToCart([], habitat, 1, { size: 'small' });
  assert.equal(refused.added, false);
  assert.equal(refused.cart.length, 0);
});

test('a product without sizes never gets an option', () => {
  const { cart } = addLineToCart([], food, 1, { size: 'medium' });
  assert.equal(cart.length, 1);
  assert.equal(cart[0].options, undefined);
  assert.equal(lineKey(cart[0]), 'food-1');
});

test('line quantity and removal work by key, not by product', () => {
  let cart = addLineToCart([], habitat, 1, { size: 'medium' }).cart;
  cart = addLineToCart(cart, habitat, 1, { size: 'large' }).cart;

  cart = setLineQuantity(cart, 'habitat-1|size=large', 5);
  assert.equal(cart.find((line) => line.options?.size === 'large').quantity, 5);
  assert.equal(cart.find((line) => line.options?.size === 'medium').quantity, 1);

  cart = removeLine(cart, 'habitat-1|size=large');
  assert.equal(cart.length, 1);
  assert.equal(cart[0].options.size, 'medium');
});

test('delivery needs zone, city, area and a full address', () => {
  const base = { fulfilment: 'delivery', name: 'Noura', phone: '0551234567' };
  const missing = validateCheckout(base);
  assert.equal(missing.ok, false);
  assert.deepEqual(Object.keys(missing.errors).sort(), ['address', 'area', 'city', 'zoneId']);

  const complete = validateCheckout({
    ...base,
    zoneId: 'al-ahsa',
    city: 'Al Hofuf',
    area: 'Al Mazrouyah',
    address: 'Abu Bakr As Siddiq Rd, villa 12',
  });
  assert.equal(complete.ok, true);
});

test('pickup never needs a zone or an address, but needs a valid date', () => {
  const base = { fulfilment: 'pickup', name: 'Noura', phone: '0551234567' };
  const noDate = validateCheckout(base);
  assert.equal(noDate.ok, false);
  assert.deepEqual(Object.keys(noDate.errors), ['pickupDate']);
  assert.equal(noDate.errors.zoneId, undefined);
  assert.equal(noDate.errors.address, undefined);

  const today = new Date('2026-12-12T10:00:00');
  const ok = validateCheckout({ ...base, pickupDate: '2026-12-13', today });
  assert.equal(ok.ok, true);

  const past = validateCheckout({ ...base, pickupDate: '2026-12-10', today });
  assert.equal(past.ok, false);
  assert.equal(past.errors.pickupDate, 'pickupDate');
});

test('the mobile number rule matches the existing submission rule', () => {
  assert.equal(validateCheckout({ fulfilment: 'pickup', name: 'A', phone: '0551234567' }).errors.name, 'name');
  assert.equal(validateCheckout({ fulfilment: 'pickup', name: 'Noura', phone: '551234' }).errors.phone, 'phone');
  assert.equal(
    validateCheckout({ fulfilment: 'pickup', name: 'Noura', phone: '+966 55 123 4567', pickupDate: '2999-01-01' })
      .errors.phone,
    undefined,
  );
});

test('pickup has no delivery fee and free-over thresholds still apply', () => {
  const zone = { fee: 25, freeOver: 500 };
  assert.equal(resolveDeliveryFee({ fulfilment: 'pickup', zone, subtotal: 100 }), 0);
  assert.equal(resolveDeliveryFee({ fulfilment: 'delivery', zone, subtotal: 100 }), 25);
  assert.equal(resolveDeliveryFee({ fulfilment: 'delivery', zone, subtotal: 500 }), 0);
  assert.equal(resolveDeliveryFee({ fulfilment: 'delivery', zone: null, subtotal: 100 }), null);
  assert.equal(resolveDeliveryFee({ fulfilment: 'delivery', zone: { fee: 25, freeOver: 500, active: false }, subtotal: 100 }), null);
});

test('the total is subtotal minus discount plus delivery, never negative', () => {
  assert.equal(orderTotal({ subtotal: 300, discount: 75, deliveryFee: 25 }), 250);
  assert.equal(orderTotal({ subtotal: 100, discount: 500, deliveryFee: 0 }), 0);
  assert.equal(orderTotal({ subtotal: 0 }), 0);
});

test('status moves follow the workflow', () => {
  assert.deepEqual(nextStatuses('draft'), ['sent_whatsapp', 'confirmed', 'cancelled']);
  assert.equal(canTransition('packed', 'ready_for_pickup'), true);
  assert.equal(canTransition('confirmed', 'delivered'), false);
  assert.equal(canTransition('delivered', 'packed'), false);
  assert.equal(canTransition('draft', 'draft'), true);
  assert.equal(orderStatusPatch({ status: 'delivered' }, 'packed'), null);
});

test('confirming an order records who and when, and never pays it', () => {
  const patch = orderStatusPatch(
    { status: 'draft', events: [] },
    'confirmed',
    { by: 'desk@pawnest.sa', at: '2026-12-12T09:00:00.000Z' },
  );
  assert.equal(patch.status, 'confirmed');
  assert.equal(patch.confirmedBy, 'desk@pawnest.sa');
  assert.equal(patch.paymentStatus, undefined);
  assert.deepEqual(patch.events, [
    { status: 'confirmed', at: '2026-12-12T09:00:00.000Z', by: 'desk@pawnest.sa' },
  ]);
});

test('payment is its own field and keeps the payer', () => {
  const paid = paymentPatch({ paymentStatus: 'unpaid' }, 'paid', {
    by: 'desk@pawnest.sa',
    at: '2026-12-12T10:00:00.000Z',
  });
  assert.deepEqual(paid, {
    paymentStatus: 'paid',
    paidAt: '2026-12-12T10:00:00.000Z',
    paidBy: 'desk@pawnest.sa',
  });

  const unpaid = paymentPatch({ paymentStatus: 'paid' }, 'unpaid');
  assert.equal(unpaid.paymentStatus, 'unpaid');
  assert.equal(unpaid.paidAt, undefined);
  assert.equal(paymentPatch({}, 'refunded'), null);
  assert.equal(paymentStatusOf({}), 'unpaid');
  assert.equal(paymentStatusOf({ paymentStatus: 'paid' }), 'paid');
});

test('totals are checked against the recorded lines', () => {
  assert.equal(
    totalsAreConsistent({ subtotal: 300, discountAmount: 25, deliveryFee: 0, total: 275 }),
    true,
  );
  assert.equal(
    totalsAreConsistent({ subtotal: 300, discountAmount: 25, deliveryFee: 25, total: 275 }),
    false,
  );
});

test('a pickup order message carries the showroom, the date and no delivery fee', () => {
  const message = buildOrderMessage(
    {
      reference: 'PN-26-0042',
      customer: { name: 'Noura', phone: '0551234567' },
      fulfilment: 'pickup',
      pickup: { showroom: 'Abu Bakr As Siddiq Rd, Al Hofuf', date: '2026-12-14', time: 'evening' },
      lines: [{ name: 'Royal Habitat', quantity: 2, unitPrice: 450, options: { size: 'medium' } }],
      subtotal: 900,
      discount: 0,
      deliveryFee: 0,
      total: 900,
      notes: 'Call before I arrive',
    },
    'en',
    (value) => `${value} SAR`,
  );

  assert.match(message, /PN-26-0042/);
  assert.match(message, /Store pickup/);
  assert.match(message, /2026-12-14/);
  assert.match(message, /Option: Medium/);
  assert.match(message, /2 × 450 SAR = 900 SAR/);
  assert.match(message, /Total: 900 SAR/);
  assert.match(message, /Delivery fee: Free/);
  assert.match(message, /Payment: in person/);
  assert.doesNotMatch(message, /sent successfully/i);
  assert.doesNotMatch(message, /\\n/);
});

test('the Arabic message keeps Arabic characters and Arabic labels', () => {
  const message = buildOrderMessage(
    {
      reference: 'PN-26-0043',
      customer: { name: 'نورة', phone: '0551234567' },
      fulfilment: 'delivery',
      delivery: { city: 'الهفوف', area: 'المزروعية', address: 'شارع أبو بكر الصديق، فيلا 12' },
      lines: [{ name: 'بيت ملكي', quantity: 1, unitPrice: 450, options: { size: 'large' } }],
      subtotal: 450,
      discount: 50,
      promoCode: 'AHSA25',
      deliveryFee: 25,
      total: 425,
      notes: 'التوصيل بعد العصر',
    },
    'ar',
    (value) => `${value} ر.س`,
  );

  assert.match(message, /مرحبًا PawNest/);
  assert.match(message, /رقم الطلب: PN-26-0043/);
  assert.match(message, /الخيار: كبير/);
  assert.match(message, /الهفوف/);
  assert.match(message, /الإجمالي: 425 ر.س/);
  assert.match(message, /ملاحظات: التوصيل بعد العصر/);
});

test('an empty optional field never leaves a blank line in the message', () => {
  const message = buildOrderMessage(
    {
      reference: 'PN-26-0044',
      customer: { name: 'Sara', phone: '0551234567' },
      fulfilment: 'delivery',
      delivery: { city: '', area: '', address: '' },
      lines: [],
      subtotal: 0,
      total: 0,
    },
    'en',
  );
  assert.doesNotMatch(message, /City:/);
  assert.doesNotMatch(message, /Address:/);
  assert.doesNotMatch(message, /Items:/);
});

test('a date helper reads today as not past', () => {
  const today = new Date('2026-12-12T15:00:00');
  assert.equal(isPastDate('2026-12-12', today), false);
  assert.equal(isPastDate('2026-12-11', today), true);
  assert.equal(isPastDate('', today), false);
});

/* ------------------------------------------------------------------ *
 * Reference renumbering
 * ------------------------------------------------------------------ */

test('a taken reference moves the draft to the next free number', () => {
  const draft = { id: 'order-1', reference: 'PN-26-0004' };
  const attempt = nextReferenceAttempt(draft, [
    'PN-26-0001',
    'PN-26-0002',
    'PN-26-0003',
    'PN-26-0004',
  ]);

  assert.equal(attempt.reference, 'PN-26-0005');
  assert.equal(attempt.renumberedFrom, 'PN-26-0004');
  assert.equal(attempt.attemptsMade, 2);
  assert.equal(nextReferenceAttempt(draft, [], { year: 2027 }).reference, 'PN-27-0005');
});

test('the next number follows the highest number in use, never a gap', () => {
  const attempt = nextReferenceAttempt({ id: 'order-1', reference: 'PN-26-0002' }, [
    'PN-26-0002',
    'PN-26-0009',
  ]);
  assert.equal(attempt.reference, 'PN-26-0010');
});

test('an old BL draft continues the PN sequence without reusing a number', () => {
  const attempt = nextReferenceAttempt({ id: 'order-1', reference: 'BL-26-0007' }, ['BL-26-0007']);
  assert.equal(attempt.reference, 'PN-26-0008');
});

test('the draft may try three references and then stops', () => {
  const draft = { id: 'order-1', reference: 'PN-26-0004' };
  assert.equal(MAX_REFERENCE_ATTEMPTS, 3);
  assert.ok(nextReferenceAttempt(draft, [], { attemptsMade: 1 }));
  assert.ok(nextReferenceAttempt(draft, [], { attemptsMade: 2 }));
  assert.equal(nextReferenceAttempt(draft, [], { attemptsMade: 3 }), null);
  assert.equal(nextReferenceAttempt(draft, [], { attemptsMade: 9 }), null);
});

test('a renumber never changes the draft id, however often it happens', () => {
  let draft = { id: 'order-42', reference: 'PN-26-0001' };
  let attemptsMade = 1;
  const numbers = [];
  for (;;) {
    const attempt = nextReferenceAttempt(draft, [draft.reference], { attemptsMade });
    if (!attempt) break;
    assert.equal(attempt.id, 'order-42');
    numbers.push(attempt.reference);
    draft = { id: attempt.id, reference: attempt.reference };
    attemptsMade = attempt.attemptsMade;
  }

  assert.deepEqual(numbers, ['PN-26-0002', 'PN-26-0003']);
  assert.equal(attemptsMade, MAX_REFERENCE_ATTEMPTS);
});

test('text that is not a reference is never renumbered', () => {
  assert.equal(nextReferenceAttempt({ id: 'order-1', reference: 'ORDER-1' }, []), null);
  assert.equal(nextReferenceAttempt(null, []), null);
});
