import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampBirdPoint,
  chooseIdleGesture,
  getBirdCornerPoint,
  getBirdFacingYaw,
  isBirdPathClear,
  isBirdPointClear,
  getBirdSafeArcControl,
  getBirdVerticalGlideTarget,
} from './birdbot-motion.mjs';

test('keeps the full bird visible at the right edge', () => {
  const point = clampBirdPoint({ x: 1200, y: 300 }, 1280, 720, 96);
  assert.equal(point.x, 1174);
  assert.equal(point.x + 96 <= 1280, true);
});

test('keeps the full bird visible at the bottom edge', () => {
  const point = clampBirdPoint({ x: 200, y: 900 }, 390, 844, 76);
  assert.equal(point.y, 680);
  assert.equal(point.y + 76 <= 844 - 88, true);
});

test('clamps negative coordinates to the safe top-left inset', () => {
  assert.deepEqual(clampBirdPoint({ x: -100, y: -100 }, 390, 844, 76), { x: 10, y: 70 });
});

test('idle gestures favor natural blinks over frequent look-arounds', () => {
  assert.equal(chooseIdleGesture(0.2), 'Blink');
  assert.equal(chooseIdleGesture(0.9), 'LookAround');
});

test('the bird turns toward both directions of travel', () => {
  assert.ok(getBirdFacingYaw(-1) > 0);
  assert.ok(getBirdFacingYaw(1) < 0);
});

test('gaze offsets stay within a natural head-turn range', () => {
  assert.ok(Math.abs(getBirdFacingYaw(-1, 8)) <= 1.12);
});

test('all four corner targets stay inside safe header and action-bar margins', () => {
  const width = 390;
  const height = 844;
  const size = 76;
  const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  const points = corners.map((corner) => getBirdCornerPoint(corner, width, height, size));

  assert.deepEqual(points, [
    { x: 16, y: 120 },
    { x: 298, y: 120 },
    { x: 16, y: 656 },
    { x: 298, y: 656 },
  ]);
  for (const point of points) {
    assert.ok(point.x >= 16 && point.x + size <= width - 16);
    assert.ok(point.y >= 120 && point.y + size <= height - 112);
  }
});

test('vertical glide targets support up/down arcs while preserving safe margins', () => {
  const origin = { x: 150, y: 400 };
  const up = getBirdVerticalGlideTarget(origin, 'up', 390, 844, 76, 24);
  const down = getBirdVerticalGlideTarget(origin, 'down', 390, 844, 76, 24);

  assert.ok(up.y < origin.y);
  assert.ok(down.y > origin.y);
  assert.equal(up.x, origin.x + 24);
  assert.ok(up.y >= 120 && down.y + 76 <= 844 - 112);
});

test('safe arc controls remain within viewport margins for diagonal and vertical travel', () => {
  const control = getBirdSafeArcControl({ x: 20, y: 130 }, { x: 298, y: 656 }, 390, 844, 76, -1);
  assert.ok(control.x >= 16 && control.x + 76 <= 390 - 16);
  assert.ok(control.y >= 120 && control.y + 76 <= 844 - 112);
});

test('corner landing points avoid visible action buttons with clearance', () => {
  const shopButton = { left: 32, top: 583, right: 198, bottom: 631 };
  assert.equal(isBirdPointClear({ x: 16, y: 596 }, 96, [shopButton]), false);
  assert.equal(isBirdPointClear({ x: 16, y: 472 }, 96, [shopButton]), true);
});

test('new Bézier routes are rejected when they cross an action button', () => {
  const shopButton = { left: 32, top: 583, right: 198, bottom: 631 };
  assert.equal(isBirdPathClear(
    { x: 300, y: 500 }, { x: 16, y: 596 }, { x: 40, y: 620 }, 96, [shopButton], 10,
  ), false);
  assert.equal(isBirdPathClear(
    { x: 300, y: 300 }, { x: 16, y: 472 }, { x: 280, y: 380 }, 96, [shopButton], 10,
  ), true);
});
