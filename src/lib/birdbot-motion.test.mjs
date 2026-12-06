import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANIMATION_PRIORITY,
  BIRD_CLIPS,
  bubbleClip,
  clampBirdPoint,
  getBirdCornerPoint,
  getBirdSafeArcControl,
  getBirdVerticalGlideTarget,
  isBirdPathClear,
  isBirdPointClear,
  chooseIdleGesture,
  directionFromDelta,
  flightDuration,
  flightTakeoffMs,
  getBirdFacingYaw,
  hopInterval,
  landingSettleMs,
  nextIdleDelay,
  normalizeRoutePath,
  resolveAnimation,
  shouldGreetRoute,
  shouldSamplePointer,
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

test('gaze offsets stay inside the documented head-turn clamp', () => {
  // The pointer handler normalizes gaze to -1..1 before it reaches the yaw.
  for (const gaze of [-1, -0.5, 0, 0.5, 1]) {
    const yaw = getBirdFacingYaw(-1, gaze);
    assert.ok(yaw > 0, 'the bird keeps facing left while travelling left');
    assert.ok(Math.abs(yaw) <= 1.12, `yaw ${yaw} escaped the +/-1.12 clamp`);
  }
  // An oversized gaze is clamped, not allowed to spin the model.
  assert.equal(getBirdFacingYaw(-1, 8), 1.12);
  assert.equal(getBirdFacingYaw(1, -8), -1.12);
});

test('idle delays stay inside the calm five-to-twelve second band', () => {
  assert.equal(nextIdleDelay(0), 5000);
  assert.equal(nextIdleDelay(1), 12000);
  assert.equal(nextIdleDelay(0.5), 8500);
  for (const random of [0, 0.01, 0.37, 0.75, 0.999999, 1]) {
    const delay = nextIdleDelay(random);
    assert.ok(delay >= 5000, `delay ${delay} below the 5s floor`);
    assert.ok(delay <= 12000, `delay ${delay} above the 12s ceiling`);
  }
});

test('an unusable random value still yields a bounded idle delay', () => {
  for (const random of [Number.NaN, Number.POSITIVE_INFINITY, -5, 42]) {
    const delay = nextIdleDelay(random);
    assert.ok(Number.isInteger(delay));
    assert.ok(delay >= 5000 && delay <= 12000);
  }
});

test('travel wins over greetings, and greetings over speech', () => {
  assert.equal(resolveAnimation(['Talk', 'Wave', 'Fly']), 'Fly');
  assert.equal(resolveAnimation(['Talk', 'Wave']), 'Wave');
  assert.equal(resolveAnimation(['Blink', 'Talk']), 'Talk');
});

test('priority decides the winner, not the order of the candidates', () => {
  assert.equal(resolveAnimation(['Fly', 'Talk']), resolveAnimation(['Talk', 'Fly']));
});

test('idle flourishes never outrank an active conversation state', () => {
  assert.equal(resolveAnimation(['LookAround', 'Listening'], 'Idle'), 'Listening');
  assert.equal(resolveAnimation(['Peck', 'Thinking'], 'Idle'), 'Thinking');
});

test('clip names the GLB does not contain are ignored', () => {
  assert.equal(resolveAnimation(['NotAClip', 'Wave']), 'Wave');
  assert.equal(resolveAnimation(['NotAClip'], 'Idle'), 'Idle');
  assert.equal(resolveAnimation([], 'Idle'), 'Idle');
  assert.equal(resolveAnimation(null, 'Idle'), 'Idle');
  assert.equal(resolveAnimation([null, undefined, 7], 'Idle'), 'Idle');
});

test('every prioritised clip is one the model actually ships', () => {
  for (const name of Object.keys(ANIMATION_PRIORITY)) {
    assert.ok(BIRD_CLIPS.includes(name), `${name} is prioritised but not in the GLB`);
  }
  assert.equal(ANIMATION_PRIORITY.Idle, 0);
});

test('the facing direction follows horizontal travel', () => {
  assert.equal(directionFromDelta(-48), -1);
  assert.equal(directionFromDelta(48), 1);
  assert.equal(directionFromDelta(0, -1), -1);
  assert.equal(directionFromDelta(0, 1), 1);
});

test('a tiny or missing delta keeps the previous facing instead of jittering', () => {
  assert.equal(directionFromDelta(0.5, -1), -1);
  assert.equal(directionFromDelta(-0.5, 1), 1);
  assert.equal(directionFromDelta(Number.NaN, -1), -1);
  assert.equal(directionFromDelta(-120, 1, 0), -1);
  assert.equal(directionFromDelta(-2, -1, 8), -1);
});

test('a vertical hop never flips the bird', () => {
  const dx = 0.4;
  assert.equal(directionFromDelta(dx, -1), -1);
  assert.equal(directionFromDelta(dx, 1), 1);
});

test('route keys collapse trailing slashes, case and query noise', () => {
  assert.equal(normalizeRoutePath('/Care/'), '/care');
  assert.equal(normalizeRoutePath('/shop?ref=hero'), '/shop');
  assert.equal(normalizeRoutePath('/birds#list'), '/birds');
  assert.equal(normalizeRoutePath('/'), '/');
  assert.equal(normalizeRoutePath(''), '');
  assert.equal(normalizeRoutePath('care'), '/care');
  assert.equal(normalizeRoutePath(null), '');
  assert.equal(normalizeRoutePath(undefined), '');
});

test('a first route change is greeted once per session', () => {
  const greeted = new Set();
  const first = shouldGreetRoute({ pathname: '/care', greetedRoutes: greeted, now: 90000, lastGreetedAt: 0 });
  assert.equal(first, true);
  greeted.add(normalizeRoutePath('/care'));
  assert.equal(shouldGreetRoute({ pathname: '/care/', greetedRoutes: greeted, now: 200000, lastGreetedAt: 90000 }), false);
  assert.equal(shouldGreetRoute({ pathname: '/shop', greetedRoutes: greeted, now: 200000, lastGreetedAt: 90000 }), true);
});

test('rapid navigation is debounced by the greeting cooldown', () => {
  assert.equal(shouldGreetRoute({ pathname: '/a', greetedRoutes: [], now: 1000, lastGreetedAt: 0 }), false);
  assert.equal(shouldGreetRoute({ pathname: '/a', greetedRoutes: [], now: 5000, lastGreetedAt: 0, cooldownMs: 4000 }), true);
  assert.equal(shouldGreetRoute({ pathname: '/b', greetedRoutes: [], now: 4000, lastGreetedAt: 1000, cooldownMs: 0 }), true);
});

test('no greeting lands while the panel is open, a flight is running, or for admin', () => {
  assert.equal(shouldGreetRoute({ pathname: '/care', greetedRoutes: [], blocked: true }), false);
  assert.equal(shouldGreetRoute({ pathname: '', greetedRoutes: [] }), false);
  assert.equal(shouldGreetRoute(null), false);
  assert.equal(shouldGreetRoute({ pathname: '/care', greetedRoutes: 'not-a-set' }), true);
});

test('edge-to-edge hop cadence stays calm and bounded', () => {
  assert.equal(hopInterval(0), 8000);
  assert.equal(hopInterval(1), 13000);
  for (const random of [Number.NaN, Number.POSITIVE_INFINITY, -3, 9, 0.42]) {
    const delay = hopInterval(random);
    assert.ok(Number.isInteger(delay));
    assert.ok(delay >= 8000 && delay <= 13000, `hop interval ${delay} outside band`);
  }
});

test('takeoff anticipation and landing settle stay short', () => {
  assert.equal(flightTakeoffMs(0), 120);
  assert.equal(flightTakeoffMs(1), 210);
  assert.equal(landingSettleMs(0), 420);
  assert.equal(landingSettleMs(1), 800);
  for (const random of [Number.NaN, -1, 2, 0.33]) {
    const takeoff = flightTakeoffMs(random);
    const settle = landingSettleMs(random);
    assert.ok(takeoff >= 120 && takeoff <= 210);
    assert.ok(settle >= 420 && settle <= 800);
  }
});

test('flight duration scales with distance and never runs away', () => {
  assert.equal(flightDuration(0, 1800, 0.5), 1260);
  assert.ok(flightDuration(0, 1800, 0.5) < flightDuration(2400, 1800, 0.5));
  assert.equal(flightDuration(9000, 1800, 0.5), 2430);
  assert.ok(flightDuration(9000, 9000, 1) <= 2600);
  assert.ok(flightDuration(0, 1, 0) >= 700);
  for (const [distance, preferred, random] of [
    [Number.NaN, Number.NaN, Number.NaN],
    [-50, -10, 5],
    [400, 0, 0],
    [1200, 2100, 0.9],
  ]) {
    const duration = flightDuration(distance, preferred, random);
    assert.ok(Number.isInteger(duration));
    assert.ok(duration >= 700 && duration <= 2600, `duration ${duration} outside band`);
  }
});

test('pointer reactions are sampled on a cadence, not on every event', () => {
  assert.equal(shouldSamplePointer(1000, Number.NaN), true);
  assert.equal(shouldSamplePointer(1000, 900, 100), true);
  assert.equal(shouldSamplePointer(1050, 1000, 100), false);
  assert.equal(shouldSamplePointer(1100, 1000, 100), true);
  assert.equal(shouldSamplePointer(1000, 1000, 100), false);
  assert.equal(shouldSamplePointer(1000, 900, 0), true);
  assert.equal(shouldSamplePointer(Number.NaN, 900), false);
  assert.equal(shouldSamplePointer(1000, 900, Number.NaN), true);
  assert.equal(shouldSamplePointer(1000, 900, -50), true);
});

test('a bubble never asks for a talking clip while the bird is in the air', () => {
  assert.equal(bubbleClip(false, false), 'Talk');
  assert.equal(bubbleClip(true, false), null);
  assert.equal(bubbleClip(false, true), null);
  assert.equal(bubbleClip(true, true), null);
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
