import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const read = (relPath) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

test('Birds listing page renders 2 columns on mobile, 3 on tablet, and 4 on desktop', () => {
  const birdsPage = read('src/pages/Birds.tsx');
  assert.match(birdsPage, /\bgrid-cols-2\b/);
  assert.match(birdsPage, /\bmd:grid-cols-3\b/);
  assert.match(birdsPage, /\blg:grid-cols-4\b/);
  assert.match(birdsPage, /className="flex min-w-0"/);
  assert.match(birdsPage, /<BirdCard bird=\{bird\} compact \/>/);
});

test('BirdCard compact mode handles long content (e.g. Umbrella Cockatoo) without overflow or truncation of key inquiry fields', () => {
  const card = read('src/components/ui/BirdCard.tsx');
  const compactBlock = card.slice(card.indexOf('if (compact)'), card.indexOf('  return (\n    <article className="group flex h-full flex-col overflow-hidden rounded-[22px]'));

  assert.ok(compactBlock.length > 0, 'expected compact branch in BirdCard');
  assert.match(compactBlock, /bg-ivory shadow-card/);
  assert.match(compactBlock, /p-3 text-start sm:p-4/);
  assert.match(compactBlock, /aspect-square/);
  assert.match(compactBlock, /sm:aspect-\[4\/5\]/);
  assert.match(compactBlock, /object-\[50%_20%\]/);
  assert.match(compactBlock, /xl:inline-flex/);
  assert.match(compactBlock, /bg-black\/25 text-white backdrop-blur-sm/);
  assert.match(compactBlock, /font-editorial/);
  assert.match(compactBlock, /line-clamp-2/);
  assert.match(compactBlock, /<bdi>\{bird\.latinName\}<\/bdi>/);

  // Description & price/availability blocks are hidden on mobile (< sm) and kept on sm+
  assert.match(compactBlock, /hidden text-\[11\.5px\] leading-relaxed text-stone sm:line-clamp-3/);
  assert.match(compactBlock, /hidden border-t border-hairline pt-2\.5 sm:block/);

  // Compact mobile specs + tablet/desktop attributes table
  assert.match(compactBlock, /birdsShowcase\.temperament/);
  assert.match(compactBlock, /birdsShowcase\.vocal/);
  assert.match(compactBlock, /birdsShowcase\.age/);
  assert.match(compactBlock, /temperamentLabels\[bird\.temperament\]/);
  assert.match(compactBlock, /vocalLabels\[bird\.vocal\]/);
  assert.match(compactBlock, /compactAge/);
  assert.match(card, /if \(months === 6\) return `\$\{years\}\.5y`/);

  // Price & availability remain untruncated on sm+
  const priceBlock = compactBlock.slice(
    compactBlock.indexOf('common.priceOnRequest') - 120,
    compactBlock.indexOf('common.availableForInquiry') + 80,
  );
  assert.doesNotMatch(priceBlock, /\btruncate\b|\bline-clamp-/);

  // Single-row mobile CTA: circular WhatsApp icon (no mobile text) + Bird profile rounded-lg button
  assert.match(compactBlock, /waLink\(waMessages\.bird\(L\(bird\.name\)\)\)/);
  assert.match(compactBlock, /h-9 w-9 shrink-0 items-center justify-center rounded-full/);
  assert.match(compactBlock, /aria-label=\{`\$\{t\('birdsShowcase\.whatsappCta'\)\}: \$\{L\(bird\.name\)\}`\}/);
  assert.match(compactBlock, /<span className="hidden sm:inline">\{t\('birdsShowcase\.whatsappCta'\)\}<\/span>/);
  assert.match(compactBlock, /h-9 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg/);
  assert.match(compactBlock, /xl:flex-row/);
  assert.match(compactBlock, /to=\{`\/birds\/\$\{bird\.id\}`\}/);
  assert.match(compactBlock, /toggleWishlist\('bird', bird\.id\)/);
  assert.match(compactBlock, /toggleCompare\(bird\.id\)/);

  // Logical RTL-safe positioning
  assert.match(compactBlock, /\bstart-3\b/);
  assert.match(compactBlock, /\bend-2\b/);
  assert.match(compactBlock, /\btext-start\b/);
  assert.doesNotMatch(compactBlock, /\b(?:left|right)-[0-9]/);
});

test('BirdCard default variant remains untouched for homepage carousels and Birds page preserves existing controls', () => {
  const birdsShowcase = read('src/components/home/BirdsShowcase.tsx');
  const latestArrivals = read('src/components/home/LatestArrivals.tsx');
  assert.match(birdsShowcase, /<BirdCard key=\{bird\.id\} bird=\{bird\} \/>/);
  assert.match(latestArrivals, /<BirdCard bird=\{bird\} \/>/);

  const birdsData = read('src/data/birds.ts');
  assert.match(birdsData, /Umbrella Cockatoo/);
  assert.match(birdsData, /Cacatua alba/);
});

test('BirdMatcher renders compact warm ivory layout with single-row pill buttons on mobile', () => {
  const matcher = read('src/components/birds/BirdMatcher.tsx');
  const birdsPage = read('src/pages/Birds.tsx');

  assert.match(matcher, /bg-ivory py-6 sm:py-10/);
  assert.match(matcher, /flex flex-row items-center justify-center gap-2\.5/);
  assert.match(matcher, /whitespace-nowrap rounded-full bg-emerald/);
  assert.match(matcher, /<Compass\b/);
  assert.match(matcher, /<Sparkles\b/);
  assert.match(birdsPage, /whitespace-nowrap rounded-full border border-hairline bg-white\/80/);
  assert.match(birdsPage, /<ArrowLeftRight\b/);
});
