import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  homeCornerFor,
  isMobileViewport,
  mobileHomeCornerPoint,
} from './birdbot-companion.mjs';
import {
  DEFAULT_BIRD_VISUAL_ANCHOR,
  birdVisualRect,
  perchedHomePoint,
} from './birdbot-perch.mjs';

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
  assert.match(css, /--birdbot-size:\s*84px;/);
  assert.match(css, /--birdbot-visual-feet-fraction:\s*0\.111532;/);
  assert.match(css, /--birdbot-visual-center-x-fraction:\s*0\.0098945;/);
  assert.match(css, /:root\[dir='rtl'\]\s*\{\s*--birdbot-visual-center-x-fraction:\s*-0\.0098945;/);
  // CSS fallback matches the runtime 1px feet contact overlap.
  assert.match(css, /--birdbot-mobile-bottom:[\s\S]*?\+ var\(--floating-whatsapp-size\)\s*- var\(--birdbot-foot-inset\)\s*- 1px/);
  assert.match(css, /--birdbot-desktop-bottom:[\s\S]*?\+ var\(--floating-whatsapp-size\)\s*- var\(--birdbot-foot-inset\)\s*- 1px/);
  const launcherRule = css.match(/(?:^|\n)\.birdbot-launcher\s*\{[\s\S]*?\}/);
  assert.ok(launcherRule, '.birdbot-launcher rule must exist');
  assert.match(launcherRule[0], /\+ var\(--birdbot-size\) \* var\(--birdbot-visual-center-x-fraction\)/);

  const buttonMatch = css.match(/(?:^|\n)\.birdbot-button\s*\{[\s\S]*?\}/);
  assert.ok(buttonMatch, '.birdbot-button rule must exist');
  assert.match(buttonMatch[0], /touch-action:\s*none;/);
  assert.doesNotMatch(buttonMatch[0], /touch-action:\s*manipulation;/);
  assert.match(buttonMatch[0], /clip-path:\s*inset\(0 0 calc\(var\(--birdbot-foot-inset, 0px\) - 1px\) 0\);/);

  // Desktop launcher must clear WhatsApp even before JS runs or in static reduced motion.
  const desktopMedia = css.match(/@media \(min-width: 640px\)\s*\{[\s\S]*?\.birdbot-launcher\s*\{[\s\S]*?\}/);
  assert.ok(desktopMedia, 'desktop .birdbot-launcher rule must exist');
  assert.match(desktopMedia[0], /var\(--birdbot-desktop-bottom\)/);
  assert.doesNotMatch(desktopMedia[0], /bottom:\s*max\(1\.5rem/);
});

test('BirdBotAssistant perches on WhatsApp, faces the viewer at rest, and preserves GLB/interactions', () => {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'src/components/bot/BirdBotAssistant.tsx'), 'utf8');
  assert.match(src, /mobileHomeCornerPoint/);
  assert.match(src, /perchedHomePoint/);
  assert.match(src, /const declared = preferred/);
  assert.match(src, /if \(regular\.hidden\)/);
  assert.match(src, /isControlClear\(home, bird\)/);
  assert.match(src, /visualAnchorFromNdc/);
  assert.match(src, /measureVisualAnchor/);
  assert.match(src, /whatsappRect/);
  assert.match(src, /--birdbot-foot-inset/);
  assert.match(src, /model\.rotation\.set\(0, 0, 0\)/);
  assert.match(src, /if \(reducedMotionRef\.current\)[\s\S]*?idleAction\.setEffectiveWeight\(1\);\s*mixer\.update\(0\);/);
  assert.match(src, /travelling\s*\?\s*getBirdFacingYaw\(facingRef\.current, gazeTargetRef\.current\.x\)\s*:\s*gazeTargetRef\.current\.x \* 0\.18/);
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

test('the bird perches directly on WhatsApp with centered feet touching the top edge in LTR and RTL', () => {
  for (const vp of REQUIRED_VIEWPORTS) {
    assert.equal(isMobileViewport(vp.width), vp.mobile, vp.name);

    for (const dir of ['ltr', 'rtl']) {
      const corner = homeCornerFor(dir);
      const input = {
        corner,
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        birdSize: vp.birdSize,
        visual: DEFAULT_BIRD_VISUAL_ANCHOR,
      };
      const point = vp.mobile ? mobileHomeCornerPoint(input) : perchedHomePoint(input);
      const visual = birdVisualRect(point, vp.birdSize, DEFAULT_BIRD_VISUAL_ANCHOR);
      const wa = whatsappBox(vp.width, vp.height, dir);
      const waCenter = (wa.left + wa.right) / 2;

      // Visible silhouette stays inside the viewport (canvas transparency may extend).
      assert.ok(visual.left >= 0, `${vp.name} ${dir} left clipping`);
      assert.ok(visual.top >= 0, `${vp.name} ${dir} top clipping`);
      assert.ok(visual.right <= vp.width, `${vp.name} ${dir} right clipping`);
      assert.ok(visual.bottom <= vp.height, `${vp.name} ${dir} bottom clipping`);

      // Correct corner half.
      if (dir === 'ltr') assert.ok(visual.centerX > vp.width / 2, `${vp.name} LTR bird must be in right half`);
      else assert.ok(visual.centerX < vp.width / 2, `${vp.name} RTL bird must be in left half`);

      // Centered horizontally over the button.
      assert.ok(Math.abs(visual.centerX - waCenter) <= 0.02, `${vp.name} ${dir} centre alignment`);
      // Feet touch the upper border: one pixel of contact overlap, no gap.
      assert.ok(Math.abs(visual.bottom - (wa.top + 1)) <= 0.02, `${vp.name} ${dir} feet contact`);
      assert.ok(visual.bottom >= wa.top, `${vp.name} ${dir} must not float above WhatsApp`);
      // The visible bird does not cover the WhatsApp icon (20px at the centre).
      const icon = { left: wa.left + 14, top: wa.top + 14, right: wa.right - 14, bottom: wa.bottom - 14 };
      assert.equal(boxesOverlap(visual, icon), false, `${vp.name} ${dir} must not overlap the WhatsApp icon`);
      // Canvas box still covers the silhouette.
      const canvasBox = { left: point.x, top: point.y, right: point.x + vp.birdSize, bottom: point.y + vp.birdSize };
      assert.ok(canvasBox.left <= visual.left && canvasBox.right >= visual.right);
      assert.ok(canvasBox.top <= visual.top && canvasBox.bottom >= visual.bottom);
    }
  }

  // Safe-area bottom inset lifts the button and the bird together; the bird
  // stays centered and attached.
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
  const insetVisual = birdVisualRect(insetEn, 84);
  assert.ok(Math.abs(insetVisual.bottom - (844 - 34 - 48 + 1)) <= 0.02);
  assert.equal(insetEn.y, insetAr.y);
  const centerOffset = DEFAULT_BIRD_VISUAL_ANCHOR.centerX * 84;
  assert.ok(Math.abs(insetEn.x - ((390 - 16 - 24) - centerOffset)) <= 0.05);
  assert.ok(Math.abs(insetAr.x - ((16 + 24) - centerOffset)) <= 0.05);
});
