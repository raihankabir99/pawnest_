import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CAROUSEL_AUTOPLAY_MS,
  nextAutoplayIndex,
  shouldAutoplayRun,
} from './carouselConfig.mjs';
import {
  collectHighlightedProductIds,
  selectApprovedVisitorReviews,
  selectBirdShowcase,
  selectDistinctCategoryProducts,
  selectFeaturedProducts,
} from './homepageSelection.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const read = (relPath) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

test('CAROUSEL_AUTOPLAY_MS defines exact centralized timings for every homepage section', () => {
  assert.equal(CAROUSEL_AUTOPLAY_MS.categoryBento, null);
  assert.equal(CAROUSEL_AUTOPLAY_MS.featuredProducts, 7000);
  assert.equal(CAROUSEL_AUTOPLAY_MS.latestArrivals, 6000);
  assert.equal(CAROUSEL_AUTOPLAY_MS.accessoriesCabinet, 7000);
  assert.equal(CAROUSEL_AUTOPLAY_MS.birdsShowcase, 8000);
  assert.equal(CAROUSEL_AUTOPLAY_MS.nutritionSpotlight, null);
  assert.equal(CAROUSEL_AUTOPLAY_MS.habitatShowcase, 8000);
  assert.equal(CAROUSEL_AUTOPLAY_MS.offersSection, 7000);
  assert.equal(CAROUSEL_AUTOPLAY_MS.storyTrust, null);
  assert.equal(CAROUSEL_AUTOPLAY_MS.testimonials, 8000);
});

test('shouldAutoplayRun enforces sticky stop, reduced motion, visibility, hover, and scrollability', () => {
  const base = {
    autoplayMs: 7000,
    count: 5,
    isScrollable: true,
    userStopped: false,
    reducedMotion: false,
    inView: true,
    tabVisible: true,
    isHovering: false,
  };
  assert.equal(shouldAutoplayRun(base), true);
  assert.equal(shouldAutoplayRun({ ...base, autoplayMs: null }), false);
  assert.equal(shouldAutoplayRun({ ...base, userStopped: true }), false);
  assert.equal(shouldAutoplayRun({ ...base, reducedMotion: true }), false);
  assert.equal(shouldAutoplayRun({ ...base, inView: false }), false);
  assert.equal(shouldAutoplayRun({ ...base, tabVisible: false }), false);
  assert.equal(shouldAutoplayRun({ ...base, isHovering: true }), false);
  assert.equal(shouldAutoplayRun({ ...base, isScrollable: false }), false);
  assert.equal(shouldAutoplayRun({ ...base, count: 1 }), false);

  assert.equal(nextAutoplayIndex(0, 3), 1);
  assert.equal(nextAutoplayIndex(3, 3), 0);
  assert.equal(nextAutoplayIndex(0, 0), 0);
});

test('homepageSelection deduplicates featured, nutrition, and habitat products honestly', () => {
  const catalog = [
    { id: 'hab-1', category: 'cages-habitats', featured: true, images: ['/images/habitat-aviary.jpg'], createdAt: '2026-10-01' },
    { id: 'hab-2', category: 'cages-habitats', featured: true, images: ['/images/habitat-tower.jpg'], createdAt: '2026-10-02' },
    { id: 'hab-3', category: 'cages-habitats', featured: false, images: ['/images/habitat-aviary.jpg'], createdAt: '2026-10-03' },
    { id: 'hab-4', category: 'cages-habitats', featured: false, images: ['/images/habitat-tower.jpg'], createdAt: '2026-10-04' },
    { id: 'nut-1', category: 'food-nutrition', featured: true, images: ['/images/nutrition-bowls.jpg'], createdAt: '2026-09-01' },
    { id: 'nut-2', category: 'food-nutrition', featured: false, images: ['/images/nutrition-bowls.jpg'], createdAt: '2026-09-02' },
    { id: 'nut-3', category: 'food-nutrition', featured: false, images: ['/images/nutrition-bowls.jpg'], createdAt: '2026-09-03' },
    { id: 'toy-1', category: 'toys-enrichment', featured: true, images: ['/images/toys-wood.jpg'], createdAt: '2026-09-04' },
    { id: 'bird-1', category: 'rare-parrots', productType: 'bird', featured: true, images: ['/images/bird-grey.jpg'], createdAt: '2026-11-01' },
  ];

  const featured = selectFeaturedProducts(catalog, 4);
  assert.deepEqual(
    featured.map((item) => item.id),
    ['hab-1', 'hab-2', 'nut-1', 'toy-1'],
  );

  const highlighted = collectHighlightedProductIds(catalog, 4, 4);
  const nutrition = selectDistinctCategoryProducts(catalog, 'food-nutrition', highlighted, 2);
  assert.deepEqual(
    nutrition.map((item) => item.id),
    ['nut-2', 'nut-3'],
  );

  const habitats = selectDistinctCategoryProducts(catalog, 'cages-habitats', new Set(['hab-1', 'hab-2']), 3);
  assert.equal(habitats.length, 3);
  assert.deepEqual(
    habitats.slice(0, 2).map((item) => item.id),
    ['hab-3', 'hab-4'],
  );
});

test('selectBirdShowcase returns only featured birds with a family', () => {
  const mixed = [
    { id: 'grey', featured: true, family: 'african-grey' },
    { id: 'tortoise', featured: true, family: null },
    { id: 'macaw', featured: true, family: 'macaw' },
    { id: 'non-featured', featured: false, family: 'conure' },
  ];
  assert.deepEqual(
    selectBirdShowcase(mixed, 3).map((item) => item.id),
    ['grey', 'macaw'],
  );
});

test('selectApprovedVisitorReviews excludes unapproved/pending/missing-status reviews and never fabricates ratings', () => {
  assert.deepEqual(selectApprovedVisitorReviews([], 3), {
    items: [],
    totalCount: 0,
    averageRating: null,
  });

  const mixed = [
    { id: 'r1', rating: 5, status: 'pending' },
    { id: 'r2', rating: 4, status: 'rejected' },
    { id: 'r3', rating: 5 },
    { id: 'r4', rating: 5, status: 'approved' },
    { id: 'r5', rating: 3, status: 'approved' },
  ];
  const result = selectApprovedVisitorReviews(mixed, 3);
  assert.deepEqual(
    result.items.map((item) => item.id),
    ['r4', 'r5'],
  );
  assert.equal(result.totalCount, 2);
  assert.equal(result.averageRating, 4);
});

test('ResponsiveCarousel removes pause/play buttons, stops autoplay per session on manual interaction, and supports RTL + desktop edge arrows', () => {
  const src = read('src/components/ui/ResponsiveCarousel.tsx');
  assert.doesNotMatch(src, /\bPause\b|\bPlay\b/);
  assert.doesNotMatch(src, /Pause auto-scroll|Resume auto-scroll/);
  assert.match(src, /shouldAutoplayRun/);
  assert.match(src, /nextAutoplayIndex/);
  assert.match(src, /stopAutoplayForSession/);
  assert.match(src, /onTouchStart=\{\(\) => stopAutoplayForSession\(\)\}/);
  assert.match(src, /IntersectionObserver/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /isRTL/);
  assert.match(src, /hidden lg:inline-flex absolute -start-4 top-1\/2/);
  assert.match(src, /hidden lg:inline-flex absolute -end-4 top-1\/2/);
  assert.match(src, /touchAction: isScrollable \? 'pan-x pan-y' : undefined/);
  assert.match(src, /w-6 bg-emerald/);
  assert.match(src, /w-6 bg-gold/);
});

test('ProductCard stacks Wishlist (Heart), Quick View/Detail (Eye), and Quick Add cleanly at top-end with stopPropagation', () => {
  const card = read('src/components/ui/ProductCard.tsx');
  assert.match(card, /\bEye\b/);
  assert.match(card, /\bHeart\b/);
  assert.match(card, /end-2\.5 top-2\.5 z-10 flex flex-col/);
  assert.match(card, /to=\{`\/product\/\$\{product\.id\}`\}[\s\S]*?onClick=\{\(event\) => event\.stopPropagation\(\)\}[\s\S]*?<Eye/);
  assert.match(card, /aria-pressed=\{saved\}/);
});

test('Homepage sections wire shared CAROUSEL_AUTOPLAY_MS and have zero pause/play icons', () => {
  const hero = read('src/components/home/Hero.tsx');
  assert.doesNotMatch(hero, /\bPause\b|\bPlay\b/);
  assert.match(hero, /setUserStopped\(true\)/);
  assert.match(hero, /CAROUSEL_AUTOPLAY_MS\.hero/);

  const categoryBento = read('src/components/home/CategoryBento.tsx');
  assert.match(categoryBento, /mode="category-4"/);
  assert.doesNotMatch(categoryBento, /autoplayIntervalMs/);

  const featured = read('src/components/home/FeaturedProducts.tsx');
  assert.match(featured, /mode="carousel-4"/);
  assert.match(featured, /CAROUSEL_AUTOPLAY_MS\.featuredProducts/);

  const latest = read('src/components/home/LatestArrivals.tsx');
  assert.match(latest, /mode="grid-4"/);
  assert.match(latest, /CAROUSEL_AUTOPLAY_MS\.latestArrivals/);

  const cabinet = read('src/components/home/AccessoriesCabinet.tsx');
  assert.match(cabinet, /mode="cabinet-3"/);
  assert.match(cabinet, /CAROUSEL_AUTOPLAY_MS\.accessoriesCabinet/);

  const birds = read('src/components/home/BirdsShowcase.tsx');
  assert.match(birds, /mode="carousel-3"/);
  assert.match(birds, /CAROUSEL_AUTOPLAY_MS\.birdsShowcase/);

  const nutrition = read('src/components/home/NutritionSpotlight.tsx');
  assert.match(nutrition, /mode="spotlight-2"/);
  assert.doesNotMatch(nutrition, /autoplayIntervalMs/);

  const habitats = read('src/components/home/HabitatShowcase.tsx');
  assert.match(habitats, /mode="carousel-3"/);
  assert.match(habitats, /CAROUSEL_AUTOPLAY_MS\.habitatShowcase/);

  const offers = read('src/components/home/OffersSection.tsx');
  assert.match(offers, /mode="offers-2-3"/);
  assert.match(offers, /CAROUSEL_AUTOPLAY_MS\.offersSection/);

  const storyTrust = read('src/components/home/StoryTrust.tsx');
  assert.match(storyTrust, /grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4/);
  assert.doesNotMatch(storyTrust, /ResponsiveCarousel/);

  const testimonials = read('src/components/home/Testimonials.tsx');
  assert.doesNotMatch(testimonials, /seededReviews/);
  assert.match(testimonials, /if \(approved\.length === 0\) return null;/);
  assert.match(testimonials, /mode="carousel-3"/);
  assert.match(testimonials, /CAROUSEL_AUTOPLAY_MS\.testimonials/);
});
