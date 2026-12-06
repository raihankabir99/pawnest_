import test from 'node:test';
import assert from 'node:assert/strict';
import { clampBirdPoint, chooseIdleGesture, getBirdFacingYaw } from './birdbot-motion.mjs';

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
  assert.ok(Math.abs(getBirdFacingYaw(-1, 8)) <= 0.78);
});
