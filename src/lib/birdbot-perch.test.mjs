import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BIRD_VISUAL_ANCHOR,
  birdVisualRect,
  perchedHomePoint,
  visualAnchorFromNdc,
} from './birdbot-perch.mjs';

const WHATSAPP_SIZE = 48;
const WHATSAPP_SIDE = 16;
const WHATSAPP_BOTTOM = 16;

function whatsappBox(width, height, corner) {
  const left = corner === 'bottom-left' ? WHATSAPP_SIDE : width - WHATSAPP_SIDE - WHATSAPP_SIZE;
  const top = height - WHATSAPP_BOTTOM - WHATSAPP_SIZE;
  return { left, top, right: left + WHATSAPP_SIZE, bottom: top + WHATSAPP_SIZE };
}

test('projected NDC bounds become canvas fractions and a screen silhouette', () => {
  const anchor = visualAnchorFromNdc({ minX: -0.5, maxX: 0.6, minY: -0.8, maxY: 0.4 });
  assert.equal(anchor.left, 0.25);
  assert.equal(anchor.right, 0.8);
  assert.equal(anchor.top, 0.3);
  assert.equal(anchor.bottom, 0.9);
  assert.equal(anchor.centerX, 0.525);
  assert.ok(Math.abs(anchor.feetInset - 0.1) < 1e-12);

  const rect = birdVisualRect({ x: 100, y: 200 }, 100, anchor);
  assert.deepEqual(rect, {
    left: 125,
    right: 180,
    top: 230,
    bottom: 290,
    width: 55,
    height: 60,
    centerX: 152.5,
  });
});

test('the default visual anchor matches the measured resting silhouette bounds', () => {
  // Idle/FoldedIdle of birdbot-folded-glide-realistic.glb with the shipped camera.
  assert.ok(DEFAULT_BIRD_VISUAL_ANCHOR.left > 0.2 && DEFAULT_BIRD_VISUAL_ANCHOR.left < 0.32);
  assert.ok(DEFAULT_BIRD_VISUAL_ANCHOR.right > 0.68 && DEFAULT_BIRD_VISUAL_ANCHOR.right < 0.8);
  assert.ok(DEFAULT_BIRD_VISUAL_ANCHOR.top > 0.12 && DEFAULT_BIRD_VISUAL_ANCHOR.top < 0.22);
  assert.ok(DEFAULT_BIRD_VISUAL_ANCHOR.bottom > 0.84 && DEFAULT_BIRD_VISUAL_ANCHOR.bottom < 0.94);
  assert.ok(DEFAULT_BIRD_VISUAL_ANCHOR.feetInset > 0.08 && DEFAULT_BIRD_VISUAL_ANCHOR.feetInset < 0.16);
  assert.ok(Math.abs(DEFAULT_BIRD_VISUAL_ANCHOR.centerX - 0.51) < 0.02);
});

test('the visible bird is centred on WhatsApp with its feet touching the upper edge', () => {
  const viewports = [
    { width: 360, height: 800, birdSize: 76 },
    { width: 390, height: 844, birdSize: 84 },
    { width: 430, height: 932, birdSize: 84 },
    { width: 1366, height: 768, birdSize: 96 },
    { width: 1920, height: 1080, birdSize: 96 },
  ];
  for (const vp of viewports) {
    for (const corner of ['bottom-right', 'bottom-left']) {
      const point = perchedHomePoint({
        corner,
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        birdSize: vp.birdSize,
        visual: DEFAULT_BIRD_VISUAL_ANCHOR,
      });
      const visual = birdVisualRect(point, vp.birdSize, DEFAULT_BIRD_VISUAL_ANCHOR);
      const wa = whatsappBox(vp.width, vp.height, corner);
      const waCenter = (wa.left + wa.right) / 2;

      // Feet touch the top edge (1px contact overlap), no visible gap.
      assert.ok(Math.abs(visual.bottom - (wa.top + 1)) <= 0.02, `${vp.width} ${corner} feet gap`);
      assert.ok(visual.bottom >= wa.top, `${vp.width} ${corner} must not float`);
      // Horizontal centre matches the button.
      assert.ok(Math.abs(visual.centerX - waCenter) <= 0.02, `${vp.width} ${corner} centre`);
      // The visible silhouette stays fully inside the viewport.
      assert.ok(visual.left >= 0, `${vp.width} ${corner} left clipping`);
      assert.ok(visual.right <= vp.width, `${vp.width} ${corner} right clipping`);
      assert.ok(visual.top >= 0, `${vp.width} ${corner} top clipping`);
      assert.ok(visual.bottom <= vp.height, `${vp.width} ${corner} bottom clipping`);
      // It must not cover the WhatsApp icon itself (20px at the button centre).
      const icon = { left: wa.left + 14, top: wa.top + 14, right: wa.right - 14, bottom: wa.bottom - 14 };
      assert.ok(visual.bottom <= icon.top, `${vp.width} ${corner} must not overlap the icon`);
      // Reading direction keeps the bird in the correct half.
      if (corner === 'bottom-right') assert.ok(visual.centerX > vp.width / 2);
      else assert.ok(visual.centerX < vp.width / 2);
    }
  }
});

test('a measured WhatsApp rectangle wins, including safe-area side offsets', () => {
  const rect = { left: 39, top: 702, width: 48, height: 48 };
  const point = perchedHomePoint({
    corner: 'bottom-left',
    viewportWidth: 390,
    viewportHeight: 844,
    birdSize: 84,
    whatsappRect: rect,
  });
  const visual = birdVisualRect(point, 84);
  assert.ok(Math.abs(visual.centerX - (rect.left + rect.width / 2)) <= 0.02);
  assert.ok(Math.abs(visual.bottom - (rect.top + 1)) <= 0.02);
});

test('safe-area bottom inset lifts both the button and the perched bird', () => {
  const plain = perchedHomePoint({
    corner: 'bottom-right',
    viewportWidth: 390,
    viewportHeight: 844,
    birdSize: 84,
  });
  const inset = perchedHomePoint({
    corner: 'bottom-right',
    viewportWidth: 390,
    viewportHeight: 844,
    birdSize: 84,
    insets: { bottom: 34 },
  });
  assert.equal(inset.y, Math.round((plain.y - 18) * 100) / 100);
  assert.equal(inset.x, plain.x);
  const visualInset = birdVisualRect(inset, 84);
  const waTop = 844 - 34 - WHATSAPP_SIZE;
  assert.ok(Math.abs(visualInset.bottom - (waTop + 1)) <= 0.02);
});

test('touch overlap stays configurable but centered feet never float', () => {
  const noOverlap = perchedHomePoint({
    corner: 'bottom-right',
    viewportWidth: 390,
    viewportHeight: 844,
    birdSize: 84,
    touchOverlap: 0,
  });
  const visual = birdVisualRect(noOverlap, 84);
  assert.ok(Math.abs(visual.bottom - (844 - WHATSAPP_BOTTOM - WHATSAPP_SIZE)) <= 0.02);
});
