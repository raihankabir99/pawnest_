import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('DEFAULT_ROYAL_BUNDLE ships with no invented countdown date', () => {
  const configSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/storefrontConfig.ts'), 'utf8');
  assert.match(configSrc, /campaignEndsAt:\s*null/);
  assert.doesNotMatch(configSrc, /Date\.now\(\)\s*\+\s*\(/);
});

test('Hero removes LightingControl and manual chevron/dot navigation while VisitConcierge avoids duplicate Maps buttons', () => {
  const heroSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/home/Hero.tsx'), 'utf8');
  assert.doesNotMatch(heroSrc, /LightingControl/);
  assert.doesNotMatch(heroSrc, /ChevronLeft|ChevronRight/);
  assert.doesNotMatch(heroSrc, /data-mood=/);

  const visitSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/home/VisitConcierge.tsx'), 'utf8');
  const mapsLinks = visitSrc.match(/href=\{SHOWROOM_MAPS\}/g) ?? [];
  assert.equal(mapsLinks.length, 1);
});

test('FaqAccordion covers all 10 bilingual Q&A topics, About omits LightingControl, and EN/AR keys remain synchronized', () => {
  const faqSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui/FaqAccordion.tsx'), 'utf8');
  const faqIds = faqSrc.match(/id:\s*'[^']+'/g) ?? [];
  assert.equal(faqIds.length, 10);
  assert.match(faqSrc, /aria-expanded=\{isOpen\}/);
  assert.match(faqSrc, /aria-controls=\{panelId\}/);
  assert.match(faqSrc, /from '\.\.\/\.\.\/lib\/showroom'/);

  const aboutSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/About.tsx'), 'utf8');
  assert.doesNotMatch(aboutSrc, /LightingControl/);
  assert.match(aboutSrc, /ResponsiveImage/);
  assert.match(aboutSrc, /<FaqAccordion/);

  const arSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/ar.ts'), 'utf8');
  for (const key of [
    'lighting.morningShort',
    'lighting.goldenShort',
    'lighting.eveningShort',
    'categories.departmentsLabel',
    'story.ctaStory',
    'story.ctaShop',
    'story.ctaJournal',
    'faq.eyebrow',
    'faq.title',
    'faq.subtitle',
    'about.foundedBadge',
  ]) {
    assert.ok(arSrc.includes(`'${key}'`), `Missing Arabic translation for ${key}`);
  }
});

test('ProductCard places compact Wishlist and Quick Bag icons at top-end without bottom image overlay pill', () => {
  const cardSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui/ProductCard.tsx'), 'utf8');
  assert.doesNotMatch(cardSrc, /addToCartShort/);
  assert.doesNotMatch(cardSrc, /bottom-3/);
  assert.match(cardSrc, /start-2\.5 top-2\.5/);
  assert.match(cardSrc, /end-2\.5 top-2\.5/);
  assert.match(cardSrc, /aria-pressed=\{saved\}/);
  assert.match(cardSrc, /disabled=\{outOfStock \|\| isAdding\}/);
  assert.match(cardSrc, /event\.stopPropagation\(\)/);
  assert.match(cardSrc, /product\.stock <= 0/);
  assert.match(cardSrc, /product\.rating > 0 && product\.reviewCount > 0/);
  assert.match(cardSrc, /line-clamp-2/);
  assert.match(cardSrc, /tabular-nums/);
});

test('ProductDetail and BirdDetail refine specs, variant selection, Pairs Well With matching, and protect live birds from cart', () => {
  const productDetailSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/ProductDetail.tsx'), 'utf8');
  assert.match(productDetailSrc, /pairedProductsForProduct/);
  assert.match(productDetailSrc, /selectedSize/);
  assert.match(productDetailSrc, /aria-pressed=\{active\}/);
  assert.match(productDetailSrc, /disabled=\{outOfStock\}/);
  assert.match(productDetailSrc, /product\.rating > 0 && product\.reviewCount > 0/);
  assert.match(productDetailSrc, /sm:grid-cols-2/);

  const birdDetailSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/BirdDetail.tsx'), 'utf8');
  assert.match(birdDetailSrc, /pairedProductsForBird/);
  assert.match(birdDetailSrc, /<ProductCard/);
  assert.doesNotMatch(birdDetailSrc, /addToCart/);
  assert.doesNotMatch(birdDetailSrc, /birdsShowcase\.inquiryBadge/);
  assert.match(birdDetailSrc, /birdPage\.specsTitle/);

  const catalogSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/searchCatalog.ts'), 'utf8');
  assert.match(catalogSrc, /export function pairedProductsForProduct/);
  assert.match(catalogSrc, /export function pairedProductsForBird/);
  assert.match(catalogSrc, /sharesBirdSize/);

  const productsSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/data/products.ts'), 'utf8');
  assert.doesNotMatch(productsSrc, /\['\/images\/nutrition-bowls\.jpg',\s*'\/images\/nutrition-bowls\.jpg'\]/);
  assert.doesNotMatch(productsSrc, /\['\/images\/care-kit\.jpg',\s*'\/images\/habitat-tower\.jpg'\]/);
  assert.doesNotMatch(productsSrc, /\['\/images\/habitat-aviary\.jpg',\s*'\/images\/habitat-tower\.jpg'\]/);

  const enSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/translations.ts'), 'utf8');
  assert.match(enSrc, /related:\s*\{\s*en:\s*'Pairs Well With'\s*\}/);
  assert.doesNotMatch(enSrc, /Completes this choice/);

  const arSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/ar.ts'), 'utf8');
  assert.doesNotMatch(arSrc, /يكمل هذا الاختيار/);
  for (const key of ['product.related', 'product.sizesTitle', 'habitats.compatible', 'birdPage.specsTitle', 'birdPage.pairsWellSub']) {
    assert.ok(arSrc.includes(`'${key}'`), `Missing Arabic translation for ${key}`);
  }

  const contentArSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/contentAr.ts'), 'utf8');
  for (const title of [
    'Oasis Rimless Aquarium — 60 L Glass & Oak Cabinet',
    'Silent Canister & Glass Lily Filter Set',
    'Brass-Mount Full-Spectrum Aquarium LED & Water Care Kit',
    'Al Ahsa Sandstone & Oak Tortoise Terrarium',
    'Matte Brass UVB Basking Dome & Climate Kit',
    'Tortoise Timber Hide & Ceramic Feeding Dish Set',
  ]) {
    assert.ok(contentArSrc.includes(title), `Missing Arabic product copy for ${title}`);
  }
});


