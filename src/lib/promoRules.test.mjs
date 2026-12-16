import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluatePromo,
  isValidCode,
  lineEligible,
  MAX_PERCENT,
  productSalePrice,
  promoWindow,
  usageLeft,
  validatePromoDraft,
} from './promoRules.mjs';

const NOW = Date.parse('2026-12-12T12:00:00Z');

function rule(overrides = {}) {
  return {
    id: 'promo-1',
    code: 'AHSA25',
    label: { en: 'Al Ahsa 25% off', ar: 'خصم الأحساء 25%' },
    percent: 25,
    maxDiscount: 0,
    minSubtotal: 150,
    minQuantity: 1,
    startsAt: null,
    endsAt: null,
    usageLimit: 0,
    usedCount: 0,
    active: true,
    archivedAt: null,
    notes: '',
    includeAll: true,
    includeProductIds: [],
    includeCategories: [],
    excludeProductIds: [],
    allowAnimals: false,
    allowDiscounted: false,
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

const cage = { productId: 'cage-1', quantity: 1, unitPrice: 1000, category: 'cages-habitats', regularPrice: 1000 };
const food = { productId: 'food-1', quantity: 2, unitPrice: 100, category: 'food-nutrition', regularPrice: 100 };
const parrot = { productId: 'bird-1', quantity: 1, unitPrice: 3000, category: 'rare-parrots', regularPrice: 3000 };
const bundle = { productId: 'royal-starter-bundle', quantity: 1, unitPrice: 2350, category: 'accessories', regularPrice: 2700, isBundle: true };

test('a plain bag gets the stated percentage of its eligible subtotal', () => {
  const result = evaluatePromo({ promo: rule({ percent: 15, minSubtotal: 0 }), lines: [cage], nowMs: NOW });
  assert.equal(result.valid, true);
  assert.equal(result.eligibleSubtotal, 1000);
  assert.equal(result.discount, 150);
  assert.equal(result.reason, 'ok');
});

test('the maximum discount cap wins over the percentage', () => {
  const result = evaluatePromo({
    promo: rule({ percent: 25, maxDiscount: 200, minSubtotal: 0 }),
    lines: [cage],
    nowMs: NOW,
  });
  assert.equal(result.discount, 200);
  assert.equal(result.capped, true);
  assert.equal(result.eligibleSubtotal, 1000);
});

test('live animals and bundles never earn the discount unless allowed', () => {
  const result = evaluatePromo({ promo: rule({ minSubtotal: 0 }), lines: [parrot, bundle, food], nowMs: NOW });
  assert.equal(result.eligibleSubtotal, 200);
  assert.equal(result.discount, 50);

  assert.equal(lineEligible(rule({ allowAnimals: true }), parrot), true);
  assert.equal(lineEligible(rule({ allowAnimals: true }), bundle), false);
});

test('an excluded product overrides an inclusive list', () => {
  const promo = rule({
    includeAll: false,
    includeProductIds: ['cage-1', 'food-1'],
    excludeProductIds: ['cage-1'],
    minSubtotal: 0,
  });
  assert.equal(lineEligible(promo, cage), false);
  assert.equal(lineEligible(promo, food), true);
  const result = evaluatePromo({ promo, lines: [cage, food], nowMs: NOW });
  assert.equal(result.eligibleSubtotal, 200);
});

test('an already discounted product is skipped by default', () => {
  const discounted = { ...cage, unitPrice: 850, regularPrice: 1000 };
  assert.equal(lineEligible(rule(), discounted), false);
  assert.equal(lineEligible(rule({ allowDiscounted: true }), discounted), true);
  assert.equal(lineEligible(rule({ allowDiscounted: true }), discounted) && evaluatePromo({ promo: rule({ allowDiscounted: true }), lines: [discounted], nowMs: NOW }).discount, 213);
});

test('the minimum subtotal and the minimum quantity are checked', () => {
  const cheap = { ...food, quantity: 1 };
  assert.equal(evaluatePromo({ promo: rule(), lines: [cheap], nowMs: NOW }).reason, 'min_subtotal');
  assert.equal(
    evaluatePromo({ promo: rule({ minSubtotal: 0, minQuantity: 3 }), lines: [food], nowMs: NOW }).reason,
    'min_quantity',
  );
  assert.equal(
    evaluatePromo({ promo: rule({ minSubtotal: 0, minQuantity: 2 }), lines: [food], nowMs: NOW }).valid,
    true,
  );
});

test('inactive, archived, future and expired codes are refused', () => {
  assert.equal(evaluatePromo({ promo: rule({ active: false }), lines: [cage], nowMs: NOW }).reason, 'inactive');
  assert.equal(evaluatePromo({ promo: rule({ archivedAt: NOW }), lines: [cage], nowMs: NOW }).reason, 'archived');
  assert.equal(
    evaluatePromo({ promo: rule({ startsAt: '2027-01-01T00:00:00Z' }), lines: [cage], nowMs: NOW }).reason,
    'not_started',
  );
  assert.equal(
    evaluatePromo({ promo: rule({ endsAt: '2026-12-01T00:00:00Z' }), lines: [cage], nowMs: NOW }).reason,
    'expired',
  );
  assert.equal(promoWindow(rule(), NOW), 'open');
});

test('the usage limit stops the code, and the count is what remains', () => {
  const spent = rule({ usageLimit: 5, usedCount: 5 });
  assert.equal(usageLeft(spent), 0);
  assert.equal(evaluatePromo({ promo: spent, lines: [cage], nowMs: NOW }).reason, 'usage_limit');
  assert.equal(usageLeft(rule({ usageLimit: 5, usedCount: 4 })), 1);
  assert.equal(usageLeft(rule({ usageLimit: 0, usedCount: 99 })), Infinity);
});

test('a bag with nothing eligible earns nothing', () => {
  const result = evaluatePromo({ promo: rule({ minSubtotal: 0 }), lines: [parrot], nowMs: NOW });
  assert.equal(result.valid, false);
  assert.equal(result.reason, 'not_eligible');
  assert.equal(result.discount, 0);
});

test('percent input above ninety is clamped, never trusted', () => {
  const result = evaluatePromo({ promo: rule({ percent: 500, minSubtotal: 0 }), lines: [cage], nowMs: NOW });
  assert.equal(MAX_PERCENT, 90);
  assert.equal(result.discount, 900);
  assert.equal(result.percent, 90);
});

test('a product sale price is derived from the regular price and its window', () => {
  const sale = productSalePrice({ percent: 15, startsAt: null, endsAt: null, active: true }, 1000, NOW);
  assert.equal(sale.finalPrice, 850);
  assert.equal(sale.percent, 15);
  assert.equal(sale.active, true);

  assert.equal(productSalePrice({ percent: 15, active: true, endsAt: '2026-12-01T00:00:00Z' }, 1000, NOW).active, false);
  assert.equal(productSalePrice({ percent: 15, active: true, startsAt: '2027-01-01T00:00:00Z' }, 1000, NOW).active, false);
  assert.equal(productSalePrice({ percent: 15, active: false }, 1000, NOW).finalPrice, 1000);
  assert.equal(productSalePrice({ percent: 15, salePrice: 1200, active: true }, 1000, NOW).finalPrice, 1000);
  assert.equal(productSalePrice(null, 1000, NOW).finalPrice, 1000);
});

test('a sale price equal to the regular price is not an offer', () => {
  const same = productSalePrice({ percent: 0, salePrice: 1000, active: true }, 1000, NOW);
  assert.equal(same.active, false);
  assert.equal(same.percent, 0);
});

test('admin input is rejected instead of repaired', () => {
  assert.equal(validatePromoDraft(rule()).ok, true);
  assert.equal(validatePromoDraft(rule({ percent: 0 })).errors.percent, 'percent');
  assert.equal(validatePromoDraft(rule({ percent: 100 })).errors.percent, 'percent');
  assert.equal(validatePromoDraft(rule({ code: 'x' })).errors.code, 'code');
  assert.equal(validatePromoDraft(rule({ maxDiscount: -5 })).errors.maxDiscount, 'maxDiscount');
  assert.equal(validatePromoDraft(rule({ minQuantity: 0 })).errors.minQuantity, 'minQuantity');
  assert.equal(
    validatePromoDraft(rule({ startsAt: '2027-02-01T00:00:00Z', endsAt: '2027-01-01T00:00:00Z' })).errors.endsAt,
    'endsAt',
  );
  assert.equal(
    validatePromoDraft(rule({ includeAll: false, includeProductIds: [], includeCategories: [] })).errors.eligibility,
    'eligibility',
  );
  assert.equal(validatePromoDraft(rule({ label: { en: '', ar: '' } })).errors.labelEn, 'labelEn');
  assert.equal(isValidCode('ahsa25'), true);
  assert.equal(isValidCode('a b'), false);
});
