import test from 'node:test';
import assert from 'node:assert/strict';
import { clampToCornerZone, cornerZoneBounds, isInCornerZone } from './birdbot-motion.mjs';

test('corner zone bounds stay inside the active corner', () => {
  const bounds = cornerZoneBounds('bottom-right', 390, 844, 76, { horizontal: 16, top: 120, bottom: 112 });
  assert.ok(bounds.minX >= 16);
  assert.ok(bounds.maxX + 76 <= 390 - 16);
  assert.ok(bounds.minY >= 120);
  assert.ok(bounds.maxY + 76 <= 844 - 112);
  // Zone is near the corner, not the page centre.
  assert.ok(bounds.minX >= 390 / 2);
  assert.ok(bounds.minY >= 844 / 2);
});

test('clampToCornerZone never leaves the corner zone', () => {
  const point = clampToCornerZone({ x: 1000, y: 100 }, 'bottom-right', 390, 844, 76, { horizontal: 16, top: 120, bottom: 112 });
  assert.equal(isInCornerZone(point, 'bottom-right', 390, 844, 76, { horizontal: 16, top: 120, bottom: 112 }), true);
});

test('RTL corner zone mirrors to the left', () => {
  const bounds = cornerZoneBounds('bottom-left', 390, 844, 76, { horizontal: 16, top: 120, bottom: 112 });
  assert.ok(bounds.maxX < 390 / 2);
});