import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addBundleLineSafely,
  isCampaignExpired,
  isConfirmedOrderMatch,
  normalizePromoCode,
  sanitizeMapsUrl,
  validatePromoCode,
} from './promotions.mjs';

const PROMO_RULES = [
  {
    code: 'AHSA25',
    label: { en: 'Al Ahsa Boutique 25% Savings' },
    type: 'percent',
    value: 25,
    minSubtotal: 150,
    active: true,
    expiresAt: null,
  },
  {
    code: 'OLDCODE',
    label: { en: 'Expired Code' },
    type: 'fixed',
    value: 100,
    minSubtotal: 0,
    active: true,
    expiresAt: '2020-01-01T00:00:00.000Z',
  },
  {
    code: 'PAUSED10',
    label: { en: 'Inactive Code' },
    type: 'percent',
    value: 10,
    minSubtotal: 0,
    active: false,
    expiresAt: null,
  },
];

const ROYAL_BUNDLE = {
  id: 'royal-starter-bundle',
  enabled: true,
  price: 2350,
  compareAt: 2700,
  campaignEndsAt: null,
};

test('normalizePromoCode trims and uppercases consistently', () => {
  assert.equal(normalizePromoCode('  ahsa25 '), 'AHSA25');
  assert.equal(normalizePromoCode(null), '');
});

test('validatePromoCode enforces AHSA25 calculation, minimum subtotal, inactive, and expiry', () => {
  const valid = validatePromoCode('ahsa25', PROMO_RULES, 400);
  assert.equal(valid.valid, true);
  assert.equal(valid.reason, 'ok');
  assert.equal(valid.discount, 100);

  const tooLow = validatePromoCode('AHSA25', PROMO_RULES, 120);
  assert.equal(tooLow.valid, false);
  assert.equal(tooLow.reason, 'min_subtotal');
  assert.equal(tooLow.discount, 0);

  const expired = validatePromoCode('OLDCODE', PROMO_RULES, 500, Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(expired.valid, false);
  assert.equal(expired.reason, 'expired');

  const inactive = validatePromoCode('PAUSED10', PROMO_RULES, 500);
  assert.equal(inactive.valid, false);
  assert.equal(inactive.reason, 'inactive');

  const missing = validatePromoCode('UNKNOWN', PROMO_RULES, 500);
  assert.equal(missing.valid, false);
  assert.equal(missing.reason, 'not_found');
});

test('isCampaignExpired and addBundleLineSafely block duplicates, disabled, and expired campaigns', () => {
  assert.equal(isCampaignExpired(null), false);
  assert.equal(isCampaignExpired('2024-01-01T00:00:00Z', Date.parse('2026-01-01T00:00:00Z')), true);

  const added = addBundleLineSafely([], ROYAL_BUNDLE);
  assert.equal(added.status, 'added');
  assert.equal(added.next.length, 1);

  const duplicate = addBundleLineSafely(added.next, ROYAL_BUNDLE);
  assert.equal(duplicate.status, 'duplicate');
  assert.equal(duplicate.next.length, 1);

  const expired = addBundleLineSafely([], {
    ...ROYAL_BUNDLE,
    campaignEndsAt: '2024-01-01T00:00:00Z',
  });
  assert.equal(expired.status, 'expired');
  assert.equal(expired.next.length, 0);

  const disabled = addBundleLineSafely([], { ...ROYAL_BUNDLE, enabled: false });
  assert.equal(disabled.status, 'disabled');
});

test('isConfirmedOrderMatch grants verified status strictly to confirmed orders, never drafts', () => {
  const orders = [
    { reference: 'PN-26-0001', status: 'draft' },
    { reference: 'PN-26-0002', status: 'sent_whatsapp' },
    { reference: 'PN-26-0003', status: 'confirmed' },
    { reference: 'PN-26-0004', status: 'delivered' },
  ];

  assert.equal(isConfirmedOrderMatch('PN-26-0001', orders), false);
  assert.equal(isConfirmedOrderMatch('PN-26-0002', orders), false);
  assert.equal(isConfirmedOrderMatch('FAKE-99', orders), false);
  assert.equal(isConfirmedOrderMatch('pn-26-0003', orders), true);
  assert.equal(isConfirmedOrderMatch('PN-26-0004', orders), true);
});

test('sanitizeMapsUrl permits only http(s) URLs and rejects javascript/invalid schemes', () => {
  assert.equal(sanitizeMapsUrl('https://maps.google.com/?q=Al+Hofuf'), 'https://maps.google.com/?q=Al+Hofuf');
  assert.equal(sanitizeMapsUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeMapsUrl('data:text/html,hi'), undefined);
  assert.equal(sanitizeMapsUrl(''), undefined);
});
