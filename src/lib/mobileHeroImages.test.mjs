import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  BIRDS_LEGACY_MOBILE_FRAMES,
  MOBILE_HERO_DARK_IMAGES,
  MOBILE_HERO_FOCAL_CLASS,
  MOBILE_HERO_LIGHT_IMAGES,
  MOBILE_HERO_OBJECT_CLASS,
  appendMobileImage,
  dedupeValidMobileImages,
  getEditableMobileImages,
  getMobileFallbackCandidates,
  moveMobileImage,
  removeMobileImageAt,
  resolveMobileImageObjectClass,
  resolveMobileImageTone,
  resolveMobileLightScrimClass,
  resolveSlideMobileFrames,
  sanitizeMobileImageMeta,
} from './mobileHeroImages.mjs';

const ROOT_DIR = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');

test('existing four slides keep original primary mobile images and append all four approved new portraits', () => {
  const configSrc = read('src/lib/storefrontConfig.ts');
  for (const slideId of ['slide-birds', 'slide-aquarium', 'slide-tortoises', 'slide-accessories']) {
    assert.ok(configSrc.includes(`id: '${slideId}'`), `Missing slide ${slideId}`);
  }
  assert.match(configSrc, /mobileImage:\s*'\/images\/hero-macaw-mobile\.jpg'/);
  assert.match(configSrc, /hero-cockatoo-mobile\.jpg/);
  assert.match(configSrc, /hero-scarlet-macaw-palm-mobile\.jpg/);
  assert.match(configSrc, /hero-blue-gold-macaw-mobile\.jpg/);
  assert.match(configSrc, /hero-aquarium-fish-mobile\.jpg/);
  assert.match(configSrc, /hero-aquarium-coral-mobile\.jpg/);
  assert.match(configSrc, /hero-aquarium-discus-mobile\.jpg/);
  assert.match(configSrc, /hero-tortoise-palm-mobile\.jpg/);
  assert.match(configSrc, /hero-accessories-perch-mobile\.jpg/);
  assert.match(configSrc, /hero-cockatoo-palm-mobile\.jpg/);

  for (const file of [
    'public/images/hero-macaw-mobile.jpg',
    'public/images/hero-cockatoo-mobile.jpg',
    'public/images/hero-aquarium-mobile.jpg',
    'public/images/hero-tortoise-mobile.jpg',
    'public/images/hero-accessories-mobile.jpg',
    'public/images/hero-scarlet-macaw-palm-mobile.jpg',
    'public/images/hero-blue-gold-macaw-mobile.jpg',
    'public/images/hero-cockatoo-palm-mobile.jpg',
    'public/images/hero-aquarium-fish-mobile.jpg',
    'public/images/hero-aquarium-coral-mobile.jpg',
    'public/images/hero-aquarium-discus-mobile.jpg',
    'public/images/hero-tortoise-palm-mobile.jpg',
    'public/images/hero-accessories-perch-mobile.jpg',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT_DIR, file)), `Expected image file to exist: ${file}`);
  }
});

test('legacy mobileImage-only configs preserve Birds Macaw/Cockatoo rotation and single-image fallback', () => {
  const legacyBirds = {
    id: 'slide-birds',
    image: '/images/hero-macaw.jpg',
    mobileImage: '/images/hero-macaw-mobile.jpg',
  };
  assert.deepEqual(resolveSlideMobileFrames(legacyBirds), [...BIRDS_LEGACY_MOBILE_FRAMES]);

  const legacyTortoise = {
    id: 'slide-tortoises',
    image: '/images/hero-tortoise.jpg',
    mobileImage: '/images/hero-tortoise-mobile.jpg',
  };
  assert.deepEqual(resolveSlideMobileFrames(legacyTortoise), ['/images/hero-tortoise-mobile.jpg']);

  const noMobileField = {
    id: 'slide-aquarium',
    image: '/images/hero-aquarium.jpg',
  };
  assert.deepEqual(resolveSlideMobileFrames(noMobileField), ['/images/hero-aquarium.jpg']);
});

test('dedupeValidMobileImages strips empty, invalid, and duplicate URLs while preserving order', () => {
  const cleaned = dedupeValidMobileImages([
    ' /images/a.jpg ',
    '',
    'javascript:alert(1)',
    '/images/b.jpg',
    '/images/a.jpg',
    null,
    'https://cdn.example.com/hero.webp',
    'https://cdn.example.com/hero.webp',
  ]);
  assert.deepEqual(cleaned, ['/images/a.jpg', '/images/b.jpg', 'https://cdn.example.com/hero.webp']);
});

test('add, remove, and reorder helpers mutate immutably and reject duplicates', () => {
  const base = ['/images/hero-macaw-mobile.jpg', '/images/hero-cockatoo-mobile.jpg'];

  const dup = appendMobileImage(base, '/images/hero-macaw-mobile.jpg');
  assert.equal(dup.duplicate, true);
  assert.equal(dup.added, false);
  assert.deepEqual(dup.list, base);

  const added = appendMobileImage(base, '/images/hero-scarlet-macaw-palm-mobile.jpg');
  assert.equal(added.added, true);
  assert.equal(added.list.length, 3);
  assert.equal(base.length, 2);

  const moved = moveMobileImage(added.list, 2, -1);
  assert.deepEqual(moved, [
    '/images/hero-macaw-mobile.jpg',
    '/images/hero-scarlet-macaw-palm-mobile.jpg',
    '/images/hero-cockatoo-mobile.jpg',
  ]);

  const removed = removeMobileImageAt(moved, 1);
  assert.deepEqual(removed, base);
});

test('resolveMobileImageTone handles custom uploaded URLs, desktop fallback, and explicit overrides', () => {
  const slide = {
    id: 'slide-birds',
    image: '/images/hero-macaw.jpg',
    mobileImageMeta: {
      'https://storage.example.com/dark-portrait.jpg': { tone: 'dark' },
      'https://storage.example.com/light-override.jpg': { tone: 'light' },
    },
  };

  assert.equal(resolveMobileImageTone('/images/hero-macaw-mobile.jpg', slide), 'light');
  assert.equal(resolveMobileImageTone('/images/hero-scarlet-macaw-palm-mobile.jpg', slide), 'light');
  assert.equal(resolveMobileImageTone('/images/hero-macaw.jpg', slide), 'dark');
  assert.equal(resolveMobileImageTone('https://storage.example.com/new-custom.jpg', slide), 'light');
  assert.equal(resolveMobileImageTone('https://storage.example.com/dark-portrait.jpg', slide), 'dark');
  assert.equal(resolveMobileImageTone('https://storage.example.com/light-override.jpg', slide), 'light');
  assert.equal(MOBILE_HERO_LIGHT_IMAGES.has('/images/hero-blue-gold-macaw-mobile.jpg'), true);
  assert.equal(MOBILE_HERO_LIGHT_IMAGES.has('/images/hero-cockatoo-palm-mobile.jpg'), true);
  assert.equal(MOBILE_HERO_LIGHT_IMAGES.has('/images/hero-aquarium-discus-mobile.jpg'), true);
  assert.equal(MOBILE_HERO_LIGHT_IMAGES.has('/images/hero-tortoise-palm-mobile.jpg'), true);
  assert.equal(MOBILE_HERO_DARK_IMAGES.has('/images/hero-aquarium-coral-mobile.jpg'), true);
  assert.equal(resolveMobileImageTone('/images/hero-tortoise-palm-mobile.jpg', slide), 'light');
  assert.equal(resolveMobileImageTone('/images/hero-cockatoo-palm-mobile.jpg', slide), 'light');
  assert.equal(resolveMobileImageTone('/images/hero-aquarium-discus-mobile.jpg', slide), 'light');
  assert.equal(resolveMobileImageTone('/images/hero-aquarium-coral-mobile.jpg', slide), 'dark');
});

test('resolveMobileImageObjectClass honors explicit focal presets, existing defaults, and new portraits', () => {
  const slide = {
    mobileImageMeta: {
      'https://storage.example.com/custom.jpg': { focal: 'lower-right' },
    },
  };
  assert.equal(
    resolveMobileImageObjectClass('/images/hero-macaw-mobile.jpg', slide),
    MOBILE_HERO_OBJECT_CLASS['/images/hero-macaw-mobile.jpg'],
  );
  assert.equal(
    resolveMobileImageObjectClass('https://storage.example.com/custom.jpg', slide),
    MOBILE_HERO_FOCAL_CLASS['lower-right'],
  );
  assert.equal(
    resolveMobileImageObjectClass('https://storage.example.com/unknown.jpg', slide),
    'object-center',
  );
  assert.equal(
    resolveMobileImageObjectClass('/images/hero-scarlet-macaw-palm-mobile.jpg', slide),
    'object-[56%_58%] sm:object-[54%_55%]',
  );
  assert.equal(
    resolveMobileImageObjectClass('/images/hero-blue-gold-macaw-mobile.jpg', slide),
    'object-[56%_58%] sm:object-[54%_55%]',
  );
  assert.equal(
    resolveMobileImageObjectClass('/images/hero-cockatoo-palm-mobile.jpg', slide),
    'object-[56%_58%] sm:object-[54%_55%]',
  );
  assert.equal(
    resolveMobileLightScrimClass('/images/hero-scarlet-macaw-palm-mobile.jpg'),
    resolveMobileLightScrimClass('/images/hero-macaw-mobile.jpg'),
  );
  assert.notEqual(
    resolveMobileLightScrimClass('/images/hero-aquarium-fish-mobile.jpg'),
    resolveMobileLightScrimClass('/images/hero-macaw-mobile.jpg'),
  );
  assert.notEqual(
    resolveMobileLightScrimClass('/images/hero-aquarium-discus-mobile.jpg'),
    resolveMobileLightScrimClass('/images/hero-macaw-mobile.jpg'),
  );
  assert.notEqual(
    resolveMobileLightScrimClass('/images/hero-accessories-perch-mobile.jpg'),
    resolveMobileLightScrimClass('/images/hero-macaw-mobile.jpg'),
  );
  assert.equal(
    sanitizeMobileImageMeta({
      '/images/a.jpg': { tone: 'dark', focal: 'upper-center' },
      '/images/b.jpg': { tone: 'invalid', focal: 'nope' },
    }).hasOwnProperty('/images/b.jpg'),
    false,
  );
});

test('broken image fallback chain appends desktop default without duplicates and preserves empty-list Admin state', () => {
  const candidates = getMobileFallbackCandidates(
    ['/images/hero-macaw-mobile.jpg', '/images/hero-cockatoo-mobile.jpg'],
    '/images/hero-macaw.jpg',
  );
  assert.deepEqual(candidates, [
    '/images/hero-macaw-mobile.jpg',
    '/images/hero-cockatoo-mobile.jpg',
    '/images/hero-macaw.jpg',
  ]);

  assert.deepEqual(
    getEditableMobileImages({ mobileImage: '/images/hero-macaw-mobile.jpg' }),
    ['/images/hero-macaw-mobile.jpg'],
  );
  assert.deepEqual(
    getEditableMobileImages({ mobileImages: [], mobileImage: '' }),
    [],
  );
});

test('Hero keeps desktop collage isolated, uses single timer, and wires mobile fallback + Admin editor', () => {
  const hero = read('src/components/home/Hero.tsx');
  assert.match(hero, /relative hidden animate-fade-up \[animation-delay:120ms\] lg:block/);
  assert.match(hero, /from-emerald-deep\/75 via-emerald-deep\/55 to-emerald-deep\/80/);
  assert.match(hero, /setFailedMobileSrcs/);
  assert.equal((hero.match(/setInterval\(/g) ?? []).length, 1, 'Must keep a single carousel timer');
  assert.doesNotMatch(hero.slice(hero.indexOf('Desktop three-image asymmetric')), /mobileImages|activeMobileImage/);

  const editor = read('src/components/admin/MobileHeroImagesEditor.tsx');
  assert.match(editor, /AdminImageUpload/);
  assert.match(editor, /folder="storefront\/hero"/);
  assert.match(editor, /Overlay tone/);
  assert.match(editor, /Focal position/);

  const controls = read('src/components/admin/StorefrontControls.tsx');
  assert.match(controls, /<MobileHeroImagesEditor/);

  const translations = read('src/i18n/translations.ts');
  assert.match(translations, /mobileSubtitle:\s*\{\s*en:\s*'Documented rare parrots, furniture-grade habitats, and gourmet nutrition — curated in Al\\u00A0Hofuf\.'/);
  assert.match(hero, /lg:hidden[\s\S]*hero\.mobileSubtitle/);
  assert.match(hero, /hidden lg:inline[\s\S]*hero\.subtitle/);
});
