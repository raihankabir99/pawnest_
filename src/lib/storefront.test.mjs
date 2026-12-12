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
  assert.match(heroSrc, /pointer-events-none absolute inset-0 overflow-hidden lg:hidden/);
  assert.match(heroSrc, /from-emerald-deep\/75 via-emerald-deep\/55 to-emerald-deep\/80/);
  assert.match(heroSrc, /relative hidden animate-fade-up \[animation-delay:120ms\] lg:block/);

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

import {
  buildActiveFilterChips,
  productMatchesSpecies,
  reconcileFiltersForSpecies,
  removeActiveFilterChip,
  speciesSupportsSizes,
} from './shopFilters.mjs';

test('ProductDetail displays bird-size compatibility without fake variant state, keeps mobile Check gated behind justAdded, and BirdDetail protects live birds', () => {
  const productDetailSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/ProductDetail.tsx'), 'utf8');
  assert.match(productDetailSrc, /pairedProductsForProduct/);
  assert.doesNotMatch(productDetailSrc, /selectedSize/);
  assert.match(productDetailSrc, /sizeLabels\[size\]/);
  assert.match(productDetailSrc, /disabled=\{outOfStock \|\| justAdded\}/);
  assert.match(productDetailSrc, /product\.rating > 0 && product\.reviewCount > 0/);
  assert.match(productDetailSrc, /sm:grid-cols-2/);
  const mobileStickySection = productDetailSrc.split('Thumb-friendly sticky purchase bar')[1] ?? '';
  assert.match(mobileStickySection, /justAdded \? \(\s*<Check/);
  assert.match(mobileStickySection, /<Plus/);

  const birdDetailSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/BirdDetail.tsx'), 'utf8');
  assert.match(birdDetailSrc, /pairedProductsForBird/);
  assert.match(birdDetailSrc, /<ProductCard/);
  assert.doesNotMatch(birdDetailSrc, /addToCart/);
  assert.doesNotMatch(birdDetailSrc, /birdsShowcase\.inquiryBadge/);
  assert.match(birdDetailSrc, /birdPage\.specsTitle/);

  const catalogSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/searchCatalog.ts'), 'utf8');
  assert.match(catalogSrc, /export function pairedProductsForProduct/);
  assert.match(catalogSrc, /export function pairedProductsForBird/);
  assert.match(catalogSrc, /export function birdMatchesQuery/);
  assert.match(catalogSrc, /seenImages/);
  assert.match(catalogSrc, /sharesBirdSize/);

  const productsSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/data/products.ts'), 'utf8');
  assert.doesNotMatch(productsSrc, /\['\/images\/nutrition-bowls\.jpg',\s*'\/images\/nutrition-bowls\.jpg'\]/);
  assert.doesNotMatch(productsSrc, /\['\/images\/care-kit\.jpg',\s*'\/images\/habitat-tower\.jpg'\]/);
  assert.doesNotMatch(productsSrc, /\['\/images\/habitat-aviary\.jpg',\s*'\/images\/habitat-tower\.jpg'\]/);
  assert.match(productsSrc, /id:\s*'palm-rope-swing'[\s\S]*?images:\s*\['\/images\/hero-accessories\.jpg'/);
  assert.match(productsSrc, /id:\s*'full-spectrum-aquarium-led'[\s\S]*?images:\s*\['\/images\/hero-aquarium\.jpg'/);

  const enSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/translations.ts'), 'utf8');
  assert.match(enSrc, /related:\s*\{\s*en:\s*'Pairs Well With'\s*\}/);
  assert.doesNotMatch(enSrc, /Completes this choice/);

  const arSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/ar.ts'), 'utf8');
  assert.doesNotMatch(arSrc, /يكمل هذا الاختيار/);
  for (const key of [
    'product.related',
    'product.sizesTitle',
    'habitats.compatible',
    'birdPage.specsTitle',
    'birdPage.pairsWellSub',
    'shop.searchPlaceholder',
    'shop.activeFilters',
    'shop.priceMinLabel',
    'shop.priceMaxLabel',
  ]) {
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

test('shopFilters reconciles contradictory filters on species tab switch and removes active chips individually', () => {
  const sampleCatalog = [
    { category: 'cages-habitats', brand: 'PawNest Atelier', speciesGroup: 'birds', sizes: ['medium', 'large'] },
    { category: 'aquarium-fish', brand: 'Oasis Aqua', speciesGroup: 'aquarium-fish', accessoryGroup: 'aquarium' },
    { category: 'tortoises', brand: 'Terra Sanctuary', speciesGroup: 'tortoises', accessoryGroup: 'tortoises' },
    { category: 'accessories', brand: 'Al Ahsa Craft', speciesGroup: 'birds', accessoryGroup: 'birds', sizes: ['small'] },
  ];

  assert.equal(speciesSupportsSizes('birds', sampleCatalog), true);
  assert.equal(speciesSupportsSizes('aquarium-fish', sampleCatalog), false);
  assert.equal(speciesSupportsSizes('tortoises', sampleCatalog), false);
  assert.equal(productMatchesSpecies(sampleCatalog[1], 'aquarium-fish'), true);
  assert.equal(productMatchesSpecies(sampleCatalog[0], 'aquarium-fish'), false);

  const switchedToAquarium = reconcileFiltersForSpecies(
    'aquarium-fish',
    {
      species: 'all',
      group: 'birds',
      categories: ['cages-habitats', 'aquarium-fish'],
      sizes: ['large'],
      brands: ['PawNest Atelier', 'Oasis Aqua'],
      maxPrice: 1500,
      inStockOnly: true,
    },
    sampleCatalog,
    2500,
  );
  assert.deepEqual(switchedToAquarium, {
    species: 'aquarium-fish',
    group: 'all',
    categories: ['aquarium-fish'],
    sizes: [],
    brands: ['Oasis Aqua'],
    maxPrice: 1500,
    inStockOnly: true,
  });

  const switchedToBirds = reconcileFiltersForSpecies(
    'birds',
    {
      species: 'all',
      group: 'aquarium',
      categories: ['cages-habitats'],
      sizes: ['small', 'medium'],
      brands: ['PawNest Atelier'],
      maxPrice: 900,
      inStockOnly: true,
    },
    sampleCatalog,
    2500,
  );
  assert.deepEqual(switchedToBirds, {
    species: 'birds',
    group: 'all',
    categories: [],
    sizes: ['small', 'medium'],
    brands: [],
    maxPrice: 2500,
    inStockOnly: false,
  });

  const chips = buildActiveFilterChips({
    species: 'accessories',
    group: 'birds',
    categories: ['cages-habitats'],
    sizes: ['medium'],
    brands: ['PawNest Atelier'],
    maxPrice: 1200,
    maxBound: 2500,
    inStockOnly: true,
    query: 'aviary',
  });
  assert.equal(chips.length, 7);

  const afterRemoveSize = removeActiveFilterChip(
    {
      species: 'accessories',
      group: 'birds',
      categories: ['cages-habitats'],
      sizes: ['medium'],
      brands: ['PawNest Atelier'],
      maxPrice: 1200,
      inStockOnly: true,
      query: 'aviary',
    },
    { id: 'size:medium', kind: 'size', value: 'medium' },
    2500,
  );
  assert.deepEqual(afterRemoveSize.sizes, []);
  assert.deepEqual(afterRemoveSize.categories, ['cages-habitats']);
  assert.equal(afterRemoveSize.query, 'aviary');
  assert.equal(afterRemoveSize.maxPrice, 1200);
});

import { sortCuratedProducts } from './shopFilters.mjs';
import {
  applyAddToCart,
  applyToggleWishlist,
  calculateCartSummary,
} from './storeCart.mjs';

test('Shop and FaqAccordion preserve search sync, active filter chips, and cautious unverified policy wording', () => {
  const shopSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/Shop.tsx'), 'utf8');
  assert.match(shopSrc, /id="shop-quick-search"/);
  assert.match(shopSrc, /activeChips\.length/);
  assert.match(shopSrc, /removeChip\(chip\)/);
  assert.match(shopSrc, /reconcileFiltersForSpecies/);
  assert.match(shopSrc, /sortCuratedProducts/);
  assert.match(shopSrc, /aria-valuetext=\{formatSAR\(maxPrice\)\}/);
  assert.doesNotMatch(shopSrc, /Live freshwater stock is confirmed weekly/);

  const faqSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui/FaqAccordion.tsx'), 'utf8');
  assert.doesNotMatch(faqSrc, /including cash, mada, or bank transfer/i);
  assert.doesNotMatch(faqSrc, /confirmed weekly/i);
  assert.doesNotMatch(faqSrc, /guaranteed written/i);
});

test('sortCuratedProducts keeps featured products first while avoiding adjacent duplicate primary images', () => {
  const sample = [
    { id: 'f1', featured: true, images: ['/images/nutrition-bowls.jpg'] },
    { id: 'f2', featured: true, images: ['/images/nutrition-bowls.jpg'] },
    { id: 'f3', featured: true, images: ['/images/habitat-aviary.jpg'] },
    { id: 'f4', featured: true, images: ['/images/toys-wood.jpg'] },
    { id: 'r1', featured: false, images: ['/images/toys-wood.jpg'] },
    { id: 'r2', featured: false, images: ['/images/care-kit.jpg'] },
    { id: 'r3', featured: false, images: ['/images/hero-aquarium.jpg'] },
    { id: 'r4', featured: false, images: ['/images/toys-wood.jpg'] },
  ];

  const sorted = sortCuratedProducts(sample);
  assert.equal(sorted.slice(0, 4).every((item) => item.featured), true);
  assert.equal(sorted.slice(4).every((item) => !item.featured), true);

  for (let i = 1; i < sorted.length; i++) {
    assert.notEqual(
      sorted[i].images[0],
      sorted[i - 1].images[0],
      `Adjacent products ${sorted[i - 1].id} and ${sorted[i].id} repeated image`,
    );
  }
});

test('storeCart enforces out-of-stock guards, stock clamping, immediate cart/wishlist counts, and rapid feedback accessibility', () => {
  const catalog = [
    { id: 'cage', stock: 3, price: 1200 },
    { id: 'pellet', stock: 0, price: 145 },
  ];

  const outOfStockAttempt = applyAddToCart([], catalog[1], 1);
  assert.equal(outOfStockAttempt.added, false);
  assert.equal(outOfStockAttempt.cart.length, 0);

  const firstAdd = applyAddToCart([], catalog[0], 2);
  assert.equal(firstAdd.added, true);
  assert.deepEqual(firstAdd.cart, [{ productId: 'cage', quantity: 2 }]);

  const secondAdd = applyAddToCart(firstAdd.cart, catalog[0], 5);
  assert.equal(secondAdd.added, true);
  assert.deepEqual(secondAdd.cart, [{ productId: 'cage', quantity: 3 }]);

  const cappedAtStock = applyAddToCart(secondAdd.cart, catalog[0], 1);
  assert.equal(cappedAtStock.added, false);
  assert.deepEqual(cappedAtStock.cart, [{ productId: 'cage', quantity: 3 }]);

  const summary = calculateCartSummary(secondAdd.cart, [{ bundleId: 'b1', quantity: 1 }], catalog, {
    id: 'b1',
    price: 500,
  });
  assert.equal(summary.cartCount, 4);
  assert.equal(summary.cartItemsSubtotal, 3600);
  assert.equal(summary.cartSubtotal, 4100);

  const wish1 = applyToggleWishlist([], 'product', 'cage');
  assert.equal(wish1.saved, true);
  assert.equal(wish1.wishlist.length, 1);

  const wish2 = applyToggleWishlist(wish1.wishlist, 'bird', 'african-grey-congo');
  assert.equal(wish2.saved, true);
  assert.equal(wish2.wishlist.length, 2);

  const wish3 = applyToggleWishlist(wish2.wishlist, 'product', 'cage');
  assert.equal(wish3.saved, false);
  assert.deepEqual(wish3.wishlist, [{ type: 'bird', id: 'african-grey-congo' }]);

  const toastSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui/Toast.tsx'), 'utf8');
  assert.match(toastSrc, /role="status"/);
  assert.match(toastSrc, /aria-live="polite"/);
  assert.match(toastSrc, /aria-atomic="true"/);
  assert.doesNotMatch(toastSrc, /if \(!toast\) return null;/);

  const navbarSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/layout/Navbar.tsx'), 'utf8');
  assert.match(navbarSrc, /wishlistCount > 0/);
  assert.match(navbarSrc, /cartCount/);

  const productDetailSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/ProductDetail.tsx'), 'utf8');
  assert.match(productDetailSrc, /if \(outOfStock \|\| justAdded\) return false/);
  assert.match(productDetailSrc, /disabled=\{outOfStock \|\| justAdded\}/);
});

import {
  buildVisitSummaryText,
  formatLocalizedSlotLabel,
  localDateYmd,
  validateVisitFormValues,
} from './visitForm.mjs';

test('visitForm validates required fields, optional email, Saudi mobile, expired slots, and manual dates', () => {
  const t = (key) => key;
  const now = new Date('2026-12-09T12:00:00');
  const isSlotAvailable = (slotDate, refNow) => slotDate.getTime() > refNow.getTime();

  const missingErrors = validateVisitFormValues(
    {
      fullName: ' ',
      phone: '1234',
      email: 'bad-email',
      city: '',
      preferredDate: '2026-12-08',
      visitType: 'visit',
      message: '',
    },
    { variant: 'visit', selectedSlot: null, isSlotAvailable, now, t },
  );
  assert.equal(missingErrors.fullName, 'contact.required');
  assert.equal(missingErrors.phone, 'contact.invalidPhone');
  assert.equal(missingErrors.email, 'footer.emailInvalid');
  assert.equal(missingErrors.city, 'contact.required');
  assert.equal(missingErrors.preferredDate, 'contact.invalidDate');

  const expiredSlot = {
    date: '2026-12-09',
    minDate: '20261209',
    label: 'Wed, 9 Dec · 10:00',
    iso: '2026-12-09T10:00:00',
  };
  const expiredErrors = validateVisitFormValues(
    {
      fullName: 'Abdullah Al Hassan',
      phone: '0592049741',
      email: '',
      city: 'Al Hofuf',
      preferredDate: '2026-12-09',
      visitType: 'visit',
      message: '',
    },
    { variant: 'visit', selectedSlot: expiredSlot, isSlotAvailable, now, t },
  );
  assert.equal(expiredErrors.preferredDate, 'contact.visitSlotExpired');
  assert.equal(expiredErrors.email, undefined);

  const validSlot = {
    date: '2026-12-09',
    minDate: '20261209',
    label: 'Wed, 9 Dec · 17:00',
    iso: '2026-12-09T17:00:00',
  };
  const validErrors = validateVisitFormValues(
    {
      fullName: 'Abdullah Al Hassan',
      phone: '+966592049741',
      email: 'guest@example.com',
      city: 'Al Hofuf',
      preferredDate: localDateYmd(now),
      visitType: 'habitat',
      message: 'Custom corner aviary',
    },
    { variant: 'visit', selectedSlot: validSlot, isSlotAvailable, now, t },
  );
  assert.deepEqual(validErrors, {});

  assert.equal(formatLocalizedSlotLabel(validSlot, 'en'), 'Wed, 9 Dec · 17:00');
  const arSlot = formatLocalizedSlotLabel(validSlot, 'ar');
  assert.notEqual(arSlot, '');
  assert.match(arSlot, /·/);

  const enSummary = buildVisitSummaryText({
    inquiry: {
      reference: 'PN-26-0042',
      fullName: 'Abdullah Al Hassan',
      phone: '0592049741',
      email: 'guest@example.com',
      city: 'Al Hofuf',
      preferredDate: '2026-12-09',
      message: 'Quiet introduction',
    },
    lang: 'en',
    visitTypeLabel: 'Private showroom visit',
    slotLabel: validSlot.label,
  });
  assert.match(enSummary, /Reference: PN-26-0042/);
  assert.match(enSummary, /Preferred slot: Wed, 9 Dec · 17:00/);
  assert.match(enSummary, /Email: guest@example.com/);

  const arSummary = buildVisitSummaryText({
    inquiry: {
      reference: 'PN-26-0042',
      fullName: 'عبدالله الحسن',
      phone: '0592049741',
      email: '',
      city: 'الهفوف',
      preferredDate: '2026-12-09',
      message: '',
    },
    lang: 'ar',
    visitTypeLabel: 'زيارة خاصة للمعرض',
    slotLabel: arSlot,
  });
  assert.match(arSummary, /المرجع: PN-26-0042/);
  assert.match(arSummary, /الموعد المفضّل:/);
  assert.doesNotMatch(arSummary, /البريد الإلكتروني:/);
});

test('Contact page, InquiryForm, and EN/AR contact translations preserve single source of truth and fix regressions', () => {
  const contactSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/Contact.tsx'), 'utf8');
  assert.match(contactSrc, /to="\/clinics"/);
  assert.match(contactSrc, /contact\.directLineLabel/);
  assert.match(contactSrc, /contact\.landmarksTitle/);
  assert.match(contactSrc, /contact\.checklist1Title/);
  assert.match(contactSrc, /contact\.checklist2Title/);
  assert.match(contactSrc, /contact\.checklist3Title/);
  assert.doesNotMatch(contactSrc, /<p className="text-\[12\.5px\] text-stone">\{t\('contact\.subtitle'\)\}<\/p>/);

  const formSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/forms/InquiryForm.tsx'), 'utf8');
  assert.doesNotMatch(formSrc, /\$PN-/);
  assert.doesNotMatch(formSrc, /\$\{inquiryRef/);
  assert.match(formSrc, /const \[selectedSlot, setSelectedSlot\] = useState<ShowroomSlot \| null>\(null\)/);
  assert.match(formSrc, /setSelectedSlot\(null\);\s*setField\('preferredDate', nextDate\)/);
  assert.match(formSrc, /min=\{minDateValue\}/);
  assert.match(formSrc, /aria-pressed=\{isSelected\}/);
  assert.match(formSrc, /contact\.sentToInbox/);
  assert.match(formSrc, /contact\.savedLocallyNote/);
  assert.match(formSrc, /contact\.copySummary/);
  assert.match(formSrc, /contact\.copyFallbackLabel/);
  assert.match(formSrc, /waMessages\.inquiry\(summaryText, activeReference, lang\)/);

  const enSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/translations.ts'), 'utf8');
  const arSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/i18n/ar.ts'), 'utf8');
  assert.match(enSrc, /King Faisal University/);
  assert.match(enSrc, /Al-Ahsa Mall/);
  assert.doesNotMatch(enSrc, /landmarksBody:\s*\{[^}]*\b\d+\s*(?:km|minutes|mins)\b/i);

  const contactBlockMatch = enSrc.match(/\n  contact:\s*\{([\s\S]*?)\n  \},\n  search:/);
  assert.ok(contactBlockMatch, 'Could not parse contact block in translations.ts');
  const enContactKeys = [...contactBlockMatch[1].matchAll(/\n    ([A-Za-z0-9_]+):\s*\{/g)].map(
    (m) => `contact.${m[1]}`,
  );
  assert.ok(enContactKeys.length >= 40);
  for (const key of enContactKeys) {
    assert.ok(arSrc.includes(`'${key}'`), `Missing Arabic translation for ${key}`);
  }
});

test('App wraps lazy routes with retry/reload recovery and pre-optimizes runtime dependencies in Vite', () => {
  const viteConfigSrc = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf8');
  assert.match(viteConfigSrc, /optimizeDeps:\s*\{/);
  assert.match(viteConfigSrc, /'lucide-react'/);
  assert.match(viteConfigSrc, /'@supabase\/supabase-js'/);
  assert.match(viteConfigSrc, /'three'/);
  assert.match(viteConfigSrc, /'three\/examples\/jsm\/loaders\/GLTFLoader\.js'/);

  const appSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /lazyWithRetry\(\(\) => import\('\.\/pages\/Admin'\), 'admin'\)/);
  assert.match(appSrc, /<RouteErrorBoundary resetKey=\{pathname\}>/);
  assert.doesNotMatch(appSrc, /\bconst Admin = lazy\(/);

  const lazyRouteSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/lazyRoute.ts'), 'utf8');
  assert.match(lazyRouteSrc, /Failed to fetch dynamically imported module/);
  assert.match(lazyRouteSrc, /Outdated Optimize Dep/);
  assert.match(lazyRouteSrc, /window\.location\.reload\(\)/);

  const boundarySrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/ui/RouteErrorBoundary.tsx'), 'utf8');
  assert.match(boundarySrc, /getDerivedStateFromError/);
  assert.match(boundarySrc, /handleRetry/);
});

test('VisitBar avoids text truncation and hardcoded 74px spacer while syncing measured height and route exclusions', () => {
  const visitBarSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/layout/VisitBar.tsx'), 'utf8');
  assert.doesNotMatch(visitBarSrc, /\btruncate\b/);
  assert.doesNotMatch(visitBarSrc, /h-\[74px\]/);
  assert.match(visitBarSrc, /const HIDDEN_PREFIXES = \['\/product\/', '\/birds\/', '\/cart', '\/admin'\]/);
  assert.match(visitBarSrc, /ResizeObserver/);
  assert.match(visitBarSrc, /--visit-bar-height/);
  assert.match(visitBarSrc, /removeProperty\(VISIT_BAR_HEIGHT_VAR\)/);
  assert.match(visitBarSrc, /waLink\(waMessages\.visit\(\)\)/);
  assert.match(visitBarSrc, /to="\/contact"/);
  assert.match(visitBarSrc, /lg:hidden/);
  assert.match(visitBarSrc, /env\(safe-area-inset-bottom\)/);
  assert.match(visitBarSrc, /min-w-0 flex-1/);
  assert.match(visitBarSrc, /shrink-0/);
  assert.match(visitBarSrc, /h-11/);
  assert.match(visitBarSrc, /min-h-\[44px\]/);

  const cssSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/index.css'), 'utf8');
  assert.match(cssSrc, /padding-bottom:\s*max\(\s*var\(--visit-bar-height,\s*0px\)/);
  assert.match(cssSrc, /calc\(var\(--visit-bar-height,\s*0px\) \+ 0\.75rem\)/);
});

test('StoryTrust omits the duplicated Our Story block on Home while keeping trust pillars and FAQ', () => {
  const storyTrustSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/home/StoryTrust.tsx'), 'utf8');
  assert.doesNotMatch(storyTrustSrc, /story\.paragraph1/);
  assert.doesNotMatch(storyTrustSrc, /story\.founder/);
  assert.doesNotMatch(storyTrustSrc, /salon-interior\.jpg/);
  assert.match(storyTrustSrc, /trustPillars/);
  assert.match(storyTrustSrc, /<FaqAccordion/);

  const habitatSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/components/home/HabitatShowcase.tsx'), 'utf8');
  assert.doesNotMatch(habitatSrc, /salon-interior\.jpg/);
  assert.doesNotMatch(habitatSrc, /LightingControl/);
  assert.match(habitatSrc, /cages-habitats/);
});

test('Birds page omits the extra filter panel below BirdMatcher while keeping inquiry cards and VisitBar clearance on mobile compare tray', () => {
  const birdsSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/Birds.tsx'), 'utf8');
  assert.doesNotMatch(birdsSrc, /birdPage\.filterFamily/);
  assert.doesNotMatch(birdsSrc, /birdPage\.filterVocal/);
  assert.doesNotMatch(birdsSrc, /birdPage\.filterTemperament/);
  assert.doesNotMatch(birdsSrc, /birdPage\.filterAge/);
  assert.match(birdsSrc, /<BirdMatcher/);
  assert.match(birdsSrc, /<BirdCard/);
  assert.match(birdsSrc, /var\(--visit-bar-height,0px\)/);
  assert.doesNotMatch(birdsSrc, /addToCart/);
});
