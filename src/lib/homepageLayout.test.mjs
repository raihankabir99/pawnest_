import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  collectHighlightedProductIds,
  selectApprovedVisitorReviews,
  selectBirdShowcase,
  selectDistinctCategoryProducts,
  selectFeaturedProducts,
} from './homepageSelection.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const read = (relPath) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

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

test('ResponsiveCarousel implements swipe/drag, keyboard nav, RTL support, reduced motion, and intersection-aware autoplay', () => {
  const src = read('src/components/ui/ResponsiveCarousel.tsx');
  assert.match(src, /snap-x snap-mandatory/);
  assert.match(src, /aria-roledescription=\{isScrollable \? 'carousel' : undefined\}/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /IntersectionObserver/);
  assert.match(src, /visibilitychange/);
  assert.match(src, /handleKeyDown/);
  assert.match(src, /handlePointerDown/);
  assert.match(src, /onClickCapture/);
  assert.match(src, /isRTL/);
  assert.match(src, /setIsPausedByUser/);
  assert.match(src, /autoplayEnabled/);
  assert.match(src, /Math\.max\(5000, autoplayIntervalMs\)/);
});

test('Homepage sections implement required responsive layouts, autoplay discipline, and accessibility', () => {
  const hero = read('src/components/home/Hero.tsx');
  assert.match(hero, /hasMultipleSlides/);
  assert.match(hero, /Pause banner rotation/);
  assert.match(hero, /handleTouchStart/);
  assert.match(hero, /handleKeyDown/);

  const categoryBento = read('src/components/home/CategoryBento.tsx');
  assert.match(categoryBento, /mode="category-4"/);
  assert.match(categoryBento, /aquarium-fish/);
  assert.match(categoryBento, /tortoises/);
  assert.match(categoryBento, /accessories/);
  assert.doesNotMatch(categoryBento, /autoplayIntervalMs/);

  const featured = read('src/components/home/FeaturedProducts.tsx');
  assert.match(featured, /mode="grid-4-md-3"/);
  assert.doesNotMatch(featured, /autoplayIntervalMs/);

  const latest = read('src/components/home/LatestArrivals.tsx');
  assert.match(latest, /mode="grid-4"/);
  assert.match(latest, /autoplayIntervalMs=\{6500\}/);

  const cabinet = read('src/components/home/AccessoriesCabinet.tsx');
  assert.match(cabinet, /mode="cabinet-3"/);
  assert.match(cabinet, /autoplayIntervalMs=\{6000\}/);

  const birds = read('src/components/home/BirdsShowcase.tsx');
  assert.match(birds, /mode="grid-3"/);
  assert.match(birds, /selectBirdShowcase/);
  assert.doesNotMatch(birds, /autoplayIntervalMs/);

  const nutrition = read('src/components/home/NutritionSpotlight.tsx');
  assert.match(nutrition, /mode="spotlight-2"/);
  assert.match(nutrition, /excludeIds, 2\)/);
  assert.match(nutrition, /disabled=\{outOfStock\}/);
  assert.doesNotMatch(nutrition, /autoplayIntervalMs/);

  const habitats = read('src/components/home/HabitatShowcase.tsx');
  assert.match(habitats, /useCatalog\(\)/);
  assert.match(habitats, /mode="grid-3"/);
  assert.match(habitats, /cages-habitats/);
  assert.doesNotMatch(habitats, /autoplayIntervalMs/);

  const offers = read('src/components/home/OffersSection.tsx');
  assert.match(offers, /mode="offers-2-3"/);
  assert.doesNotMatch(offers, /autoplayIntervalMs/);

  const storyTrust = read('src/components/home/StoryTrust.tsx');
  assert.match(storyTrust, /grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4/);
  assert.doesNotMatch(storyTrust, /ResponsiveCarousel/);

  const testimonials = read('src/components/home/Testimonials.tsx');
  assert.doesNotMatch(testimonials, /seededReviews/);
  assert.match(testimonials, /if \(approved\.length === 0\) return null;/);
  assert.match(testimonials, /mode="grid-3"/);
  assert.doesNotMatch(testimonials, /autoplayIntervalMs/);

  const faq = read('src/components/ui/FaqAccordion.tsx');
  assert.match(faq, /handleAccordionKeyDown/);
  assert.match(faq, /pe-5 pb-5 ps-\[4\.25rem\]/);

  const footer = read('src/components/layout/Footer.tsx');
  assert.match(footer, /FooterAccordionGroup/);
  assert.match(footer, /LanguageSwitcher/);
  assert.match(footer, /aria-expanded=\{isOpen\}/);
});
