import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  homeCornerFor,
  homePointForCorner,
  isMobileViewport,
  mobileHomeCornerPoint,
} from './birdbot-companion.mjs';

const ROOT_DIR = process.cwd();

const REQUIRED_VIEWPORTS = [
  { name: 'mobile-360', width: 360, height: 800, birdSize: 76, mobile: true },
  { name: 'mobile-390', width: 390, height: 844, birdSize: 84, mobile: true },
  { name: 'mobile-430', width: 430, height: 932, birdSize: 84, mobile: true },
  { name: 'tablet-768', width: 768, height: 1024, birdSize: 96, mobile: false },
  { name: 'desktop-1366', width: 1366, height: 768, birdSize: 96, mobile: false },
  { name: 'desktop-1920', width: 1920, height: 1080, birdSize: 96, mobile: false },
];

const WHATSAPP_SIZE = 48;
const WHATSAPP_BOTTOM = 16;
const WHATSAPP_SIDE = 16;

function whatsappBox(width, height, dir) {
  const x = dir === 'rtl' ? WHATSAPP_SIDE : width - WHATSAPP_SIDE - WHATSAPP_SIZE;
  const y = height - WHATSAPP_BOTTOM - WHATSAPP_SIZE;
  return { left: x, top: y, right: x + WHATSAPP_SIZE, bottom: y + WHATSAPP_SIZE };
}

function boxesOverlap(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

test('VisitBar uses a single DOM order and logical end positioning with no RTL double reversal', () => {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'src/components/layout/VisitBar.tsx'), 'utf8');
  assert.doesNotMatch(src, /style=\{\{\s*direction:/);
  assert.doesNotMatch(src, /\{isRtl \? \(/);
  assert.match(src, /fixed end-4 bottom-\[max\(1rem,env\(safe-area-inset-bottom\)\)\]/);
  assert.match(src, /data-floating-visit="true"/);
  assert.match(src, /data-birdbot-avoid="true"/);
  assert.match(src, /if \(pathname\.startsWith\('\/admin'\)\) return null;/);
  assert.doesNotMatch(src, /fixed inset-x-0 bottom-0/);

  // Book a Visit precedes WhatsApp in DOM order so RTL flex naturally places
  // WhatsApp at the outer bottom-left corner and expands the pill inward right.
  const linkIndex = src.indexOf('to="/contact"');
  const waIndex = src.indexOf('href={waLink(waMessages.visit())}');
  assert.ok(linkIndex > 0 && waIndex > linkIndex, 'Link must precede WhatsApp anchor in DOM order');
  assert.match(src, /-translate-x-4/);
  assert.match(src, /translate-x-4/);
  assert.match(src, /pillVisible\s*\?\s*'max-w-\[220px\] px-4/);
  assert.match(src, /max-w-0 px-0 opacity-0 -translate-x-4/);
});

test('CSS defines shared floating-control tokens and removes conflicting touch-action override', () => {
  const css = fs.readFileSync(path.join(ROOT_DIR, 'src/index.css'), 'utf8');
  assert.match(css, /--floating-corner-inset:\s*1rem;/);
  assert.match(css, /--birdbot-mobile-bottom:/);
  assert.match(css, /--birdbot-desktop-bottom:/);

  const buttonMatch = css.match(/(?:^|\n)\.birdbot-button\s*\{[\s\S]*?\}/);
  assert.ok(buttonMatch, '.birdbot-button rule must exist');
  assert.match(buttonMatch[0], /touch-action:\s*none;/);
  assert.doesNotMatch(buttonMatch[0], /touch-action:\s*manipulation;/);

  // Desktop launcher must clear WhatsApp even before JS runs or in static reduced motion.
  const desktopMedia = css.match(/@media \(min-width: 640px\)\s*\{[\s\S]*?\.birdbot-launcher\s*\{[\s\S]*?\}/);
  assert.ok(desktopMedia, 'desktop .birdbot-launcher rule must exist');
  assert.match(desktopMedia[0], /var\(--birdbot-desktop-bottom\)/);
  assert.doesNotMatch(desktopMedia[0], /bottom:\s*max\(1\.5rem/);
});

test('BirdBotAssistant anchors mobile to extreme home corner, never hides on mobile, and preserves GLB/interactions', () => {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'src/components/bot/BirdBotAssistant.tsx'), 'utf8');
  assert.match(src, /mobileHomeCornerPoint/);
  assert.match(src, /isMobileCornerAnchored/);
  assert.match(src, /if \(isMobileCornerAnchored\(\)\)\s*\{[\s\S]*?setPerchHidden\(false\)/);
  assert.match(src, /perchHidden \|\| blockedNow\(now\) \|\| !policy\.travel \|\| isMobileCornerAnchored\(\)/);
  assert.match(src, /else if \(isMobileCornerAnchored\(\)\)\s*\{[\s\S]*?setPerchHidden\(false\)/);
  assert.match(src, /setBubbleSide\(activeCorner\(\) === 'bottom-left' \? 'right' : 'left'\)/);

  // No-placeholder-before-load, hidden-on-failure, GLB model, and zero scroll shrink/move preserved.
  assert.match(src, /if \(!threeReady \|\| threeFailed\) return;/);
  assert.match(src, /useEffect\(\(\) => \{[\s\S]*?lang,\s*threeReady,\s*threeFailed\]\);/);
  assert.doesNotMatch(src, /new Audio\(/);
  assert.doesNotMatch(src, /speechSynthesis/);
  assert.match(src, /birdbot-launcher/);
  assert.ok(fs.existsSync(path.join(ROOT_DIR, 'public/models/birdbot.glb')), 'public/models/birdbot.glb must exist');
});

test('mobileHomeCornerPoint anchors cleanly above WhatsApp with mirrored RTL coordinates and safe-area insets', () => {
  for (const vp of REQUIRED_VIEWPORTS) {
    assert.equal(isMobileViewport(vp.width), vp.mobile, vp.name);

    for (const dir of ['ltr', 'rtl']) {
      const corner = homeCornerFor(dir);
      const point = vp.mobile
        ? mobileHomeCornerPoint({
            corner,
            viewportWidth: vp.width,
            viewportHeight: vp.height,
            birdSize: vp.birdSize,
          })
        : homePointForCorner({
            corner,
            viewportWidth: vp.width,
            viewportHeight: vp.height,
            birdSize: vp.birdSize,
          });
      const birdBox = {
        left: point.x,
        top: point.y,
        right: point.x + vp.birdSize,
        bottom: point.y + vp.birdSize,
      };
      const wa = whatsappBox(vp.width, vp.height, dir);

      // Inside viewport bounds.
      assert.ok(birdBox.left >= 0, `${vp.name} ${dir} left`);
      assert.ok(birdBox.top >= 0, `${vp.name} ${dir} top`);
      assert.ok(birdBox.right <= vp.width, `${vp.name} ${dir} right`);
      assert.ok(birdBox.bottom <= vp.height, `${vp.name} ${dir} bottom`);

      // Correct corner half.
      if (dir === 'ltr') {
        assert.ok(birdBox.left > vp.width / 2, `${vp.name} LTR bird must be in right half`);
      } else {
        assert.ok(birdBox.right < vp.width / 2, `${vp.name} RTL bird must be in left half`);
      }

      // Strictly above WhatsApp with zero overlap.
      assert.equal(boxesOverlap(birdBox, wa), false, `${vp.name} ${dir} must not overlap WhatsApp`);
      assert.ok(birdBox.bottom <= wa.top - 12, `${vp.name} ${dir} must leave >= 12px gap above WhatsApp`);
    }
  }

  // Safe-area inset shifts bird inward and upward without clipping.
  const insetEn = mobileHomeCornerPoint({
    corner: 'bottom-right',
    viewportWidth: 390,
    viewportHeight: 844,
    birdSize: 84,
    insets: { right: 18, bottom: 34 },
  });
  const insetAr = mobileHomeCornerPoint({
    corner: 'bottom-left',
    viewportWidth: 390,
    viewportHeight: 844,
    birdSize: 84,
    insets: { left: 18, bottom: 34 },
  });
  assert.equal(insetEn.x, 390 - 84 - 16 - 18);
  assert.equal(insetAr.x, 16 + 18);
  assert.equal(insetEn.y, insetAr.y);
  assert.equal(insetEn.y, 844 - 84 - (34 + 48 + 12));
});
