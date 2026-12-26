import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.resolve(rel), 'utf8');

test('DEFAULT_GALLERY_HERO_IMAGES uses 7 clean bird images with WebP variants and excludes cream-margin and glitched assets', () => {
  const configSrc = read('src/lib/storefrontConfig.ts');
  const manifestSrc = read('src/data/imageManifest.ts');

  const blockMatch = configSrc.match(/const DEFAULT_GALLERY_HERO_IMAGES[\s\S]*?\];/);
  assert.ok(blockMatch, 'DEFAULT_GALLERY_HERO_IMAGES block should exist');
  const block = blockMatch[0];

  assert.doesNotMatch(block, /\/gallery-hero\//, 'Should not reference old cream-margin /gallery-hero/ JPEGs');
  assert.doesNotMatch(block, /bird-eclectus\.jpg/, 'Should exclude glitched two-headed bird-eclectus.jpg');

  const paths = [...block.matchAll(/\/images\/[a-z0-9-]+\.jpg/g)].map((m) => m[0]);
  assert.equal(paths.length, 7, 'Should include 7 unique bird portraits to fill the -3..+3 fanned arc');
  assert.equal(new Set(paths).size, 7, 'All 7 default hero images should be unique');

  for (const imgPath of paths) {
    assert.ok(manifestSrc.includes(`"${imgPath}"`), `${imgPath} must be registered in imageManifest.ts`);
    const base = imgPath.replace(/\.jpg$/, '');
    assert.ok(fs.existsSync(path.resolve('public' + imgPath)), `public${imgPath} must exist`);
    assert.ok(fs.existsSync(path.resolve(`public${base}-480.webp`)), `public${base}-480.webp must exist`);
    assert.ok(fs.existsSync(path.resolve(`public${base}-800.webp`)), `public${base}-800.webp must exist`);
  }

  // Preserves Admin-uploaded image merge logic untouched.
  assert.match(configSrc, /Array\.isArray\(raw\.galleryHero\?\.images\)/);
});

test('GalleryPageFlipHero uses stable image-ID keying, ResponsiveImage, RTL mirroring, swipe lock, keyboard nav, and zero active-card filters', () => {
  const heroSrc = read('src/components/gallery/GalleryPageFlipHero.tsx');
  const cssSrc = read('src/index.css');

  // Stable keying by image.id (never distance) so CSS smoothly glides cards along the arc.
  assert.match(heroSrc, /key=\{item\.id\}/);
  assert.doesNotMatch(heroSrc, /key=\{`\$\{image\.id\}-\$\{distance\}`\}/);

  // Uses ResponsiveImage for srcset / sizes / single-active-card priority loading & fallback.
  assert.match(heroSrc, /<ResponsiveImage/);
  assert.match(heroSrc, /priority=\{isActive\}/);
  assert.match(heroSrc, /ImageOff/);

  // Accessibility, RTL, keyboard, and touch/pointer interactions.
  assert.match(heroSrc, /dir=\{isRtl \? 'rtl' : 'ltr'\}/);
  assert.match(heroSrc, /event\.key === 'ArrowRight'/);
  assert.match(heroSrc, /event\.key === 'ArrowLeft'/);
  assert.match(heroSrc, /Math\.abs\(dy\) >= Math\.abs\(dx\)/, 'Vertical scroll intent must cancel horizontal drag');
  assert.match(heroSrc, /prefers-reduced-motion: reduce/);
  assert.match(heroSrc, /hover: hover\) and \(pointer: fine\)/);
  assert.match(heroSrc, /visibilitychange/);
  assert.match(heroSrc, /aria-roledescription="carousel"/);

  // Old heavy continuous mobile animations, gloss sweep, and duplicate stage/orbit DOM are gone.
  assert.doesNotMatch(cssSrc, /gallery-hero-breathe/);
  assert.doesNotMatch(cssSrc, /gallery-hero-float/);
  assert.doesNotMatch(cssSrc, /gallery-gloss-sweep/);
  assert.doesNotMatch(cssSrc, /gallery-ambient-pulse/);

  // Active foreground card strictly stays sharp (filter: none) with zero active blur or saturation loss.
  assert.match(cssSrc, /\.gallery-page-flip-card\.is-active\s*\{[^}]*filter:\s*none;/);
  assert.match(cssSrc, /\.gallery-page-flip-stage\s*\{[^}]*touch-action:\s*pan-y;/);
  assert.match(cssSrc, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.gallery-page-flip-card/);
});
