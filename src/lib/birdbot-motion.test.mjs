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
  shouldStartInitialGreeting,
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

test('initial greeting waits for the real 3D model and runs only once', () => {
  assert.equal(shouldStartInitialGreeting({
    enabled: true,
    modelReady: false,
    alreadyGreeted: false,
  }), false);
  assert.equal(shouldStartInitialGreeting({
    enabled: true,
    modelReady: true,
    alreadyGreeted: false,
  }), true);
  assert.equal(shouldStartInitialGreeting({
    enabled: true,
    modelReady: true,
    alreadyGreeted: true,
  }), false);
  assert.equal(shouldStartInitialGreeting({
    enabled: false,
    modelReady: true,
    alreadyGreeted: false,
  }), false);
  assert.equal(shouldStartInitialGreeting({
    enabled: true,
    modelReady: true,
    alreadyGreeted: false,
    failed: true,
  }), false);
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

// --- Realistic GLB coverage -------------------------------------------------

import { readFileSync } from 'node:fs';
import {
  CLIP_PLAYBACK,
  CLIP_TRIGGERS,
  GESTURE_COOLDOWN_MS,
  LOOPING_CLIPS,
  canPlayGesture,
  chooseChatCloseReaction,
  chooseFunGesture,
  chooseHoverClip,
  clipTimeScale,
  cornerFromPoint,
  flapBurstMs,
  glideClipForCorner,
  glideClipForVertical,
  nextFunDelay,
  restAfterClip,
  restClipFor,
  resolveBirdAnimation,
  shouldAnimateBird,
  shouldWalkTo,
  walkDuration,
} from './birdbot-motion.mjs';

const REALISTIC_GLB = new URL('../../public/models/birdbot-folded-glide-realistic.glb', import.meta.url);

/** Read only the JSON chunk of a GLB, which is all the clip names need. */
function readGlbAnimationNames(url) {
  const buffer = readFileSync(url);
  assert.equal(buffer.readUInt32LE(0), 0x46546c67, 'not a GLB file');
  const jsonLength = buffer.readUInt32LE(12);
  const gltf = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString('utf8'));
  return (gltf.animations ?? []).map((animation) => animation.name);
}

test('the allowlist is exactly the clip set embedded in the realistic GLB', () => {
  const names = readGlbAnimationNames(REALISTIC_GLB);
  assert.equal(names.length, 25);
  assert.deepEqual([...names].sort(), [...BIRD_CLIPS].sort());
});

test('every embedded clip has a playback rule, a priority and an intentional trigger', () => {
  for (const name of BIRD_CLIPS) {
    assert.ok(CLIP_PLAYBACK[name], `${name} has no playback rule`);
    assert.ok(Number.isFinite(ANIMATION_PRIORITY[name]), `${name} has no priority`);
    assert.equal(typeof CLIP_TRIGGERS[name], 'string', `${name} has no trigger`);
    assert.ok(CLIP_TRIGGERS[name].length > 8, `${name} trigger is too vague to be intentional`);
  }
  assert.deepEqual(Object.keys(CLIP_PLAYBACK).sort(), [...BIRD_CLIPS].sort());
  assert.deepEqual(Object.keys(CLIP_TRIGGERS).sort(), [...BIRD_CLIPS].sort());
});

test('gestures finish once while rest, speech and travel cycle', () => {
  for (const name of ['Blink', 'LookAround', 'Wave', 'Happy', 'Surprised', 'Hop', 'Peck', 'TailWag', 'Dance', 'Everything', 'FoldSettle']) {
    assert.equal(CLIP_PLAYBACK[name].loop, 'once', `${name} must not loop`);
    assert.equal(LOOPING_CLIPS.includes(name), false, `${name} must not be treated as a looping state`);
  }
  for (const name of ['Idle', 'FoldedIdle', 'Talk', 'Listening', 'Thinking', 'Fly', 'GlideUp', 'GlideDown']) {
    assert.equal(CLIP_PLAYBACK[name].loop, 'repeat', `${name} must sustain while it holds`);
  }
  assert.ok(LOOPING_CLIPS.includes('GlideTopLeft'));
});

test('travel outranks every gesture and every chat state', () => {
  const travel = ['Fly', 'Flap', 'GlideUp', 'GlideDown', 'GlideTopLeft', 'GlideTopRight', 'GlideBottomLeft', 'GlideBottomRight'];
  const lower = ['Wave', 'FoldSettle', 'Talk', 'Listening', 'Thinking', 'Happy', 'Surprised', 'Hop', 'Peck', 'Blink', 'LookAround', 'TailWag', 'Walk', 'Dance', 'Everything', 'FoldedIdle', 'Idle'];
  for (const flightClip of travel) {
    for (const requested of lower) {
      assert.equal(
        resolveBirdAnimation({ flying: true, flightClip, requested, chat: 'Talk' }),
        flightClip,
        `${requested} interrupted ${flightClip} in flight`,
      );
    }
  }
});

test('the takeoff crouch is never cut short', () => {
  assert.equal(resolveBirdAnimation({ takingOff: true, requested: 'Talk' }), 'Hop');
  assert.equal(resolveBirdAnimation({ takingOff: true, flying: true, flightClip: 'GlideUp' }), 'Hop');
});

test('chat states outlive low-priority idle and fun gestures', () => {
  for (const chat of ['Listening', 'Thinking', 'Talk']) {
    for (const gesture of ['Blink', 'LookAround', 'Peck', 'TailWag', 'Dance', 'Everything', 'Walk']) {
      assert.equal(resolveBirdAnimation({ chat, requested: gesture }), chat, `${gesture} interrupted ${chat}`);
    }
  }
  // An explicit greeting still wins over a running chat state, as before.
  assert.equal(resolveBirdAnimation({ chat: 'Talk', requested: 'Wave' }), 'Wave');
});

test('rest requests resolve to the current rest pose, never mid-gesture', () => {
  assert.equal(resolveBirdAnimation({ rest: 'Idle' }), 'Idle');
  assert.equal(resolveBirdAnimation({ rest: 'FoldedIdle' }), 'FoldedIdle');
  assert.equal(resolveBirdAnimation({ rest: 'FoldedIdle', requested: 'Idle' }), 'FoldedIdle');
  assert.equal(resolveBirdAnimation({ rest: 'FoldedIdle', requested: 'Blink' }), 'Blink');
  assert.equal(resolveBirdAnimation({ rest: 'not-a-clip', requested: 'Idle' }), 'Idle');
  assert.equal(resolveBirdAnimation(), 'Idle');
  assert.equal(resolveBirdAnimation(null), 'Idle');
});

test('touchdown settles into folded rest, and quiet stretches fold too', () => {
  assert.equal(restClipFor({ landed: true }), 'FoldedIdle');
  assert.equal(restClipFor({ quietMs: 0 }), 'Idle');
  assert.equal(restClipFor({ quietMs: 44999 }), 'Idle');
  assert.equal(restClipFor({ quietMs: 45000 }), 'FoldedIdle');
  assert.equal(restAfterClip('FoldSettle', 'Idle'), 'FoldedIdle');
  assert.equal(restAfterClip('FoldSettle', 'FoldedIdle'), 'FoldedIdle');
  assert.equal(restAfterClip('Happy', 'FoldedIdle'), 'FoldedIdle');
  assert.equal(restAfterClip('Wave', 'Idle'), 'Idle');
});

test('directional glides come from the final safe landing point', () => {
  const width = 390;
  const height = 844;
  const size = 76;
  const targets = {
    'top-left': getBirdCornerPoint('top-left', width, height, size),
    'top-right': getBirdCornerPoint('top-right', width, height, size),
    'bottom-left': getBirdCornerPoint('bottom-left', width, height, size),
    'bottom-right': getBirdCornerPoint('bottom-right', width, height, size),
  };
  for (const [corner, point] of Object.entries(targets)) {
    assert.equal(cornerFromPoint(point, width, height, size), corner);
    assert.equal(glideClipForCorner(corner), `Glide${corner.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join('')}`);
  }
  // A point nudged inside a corner still reads as that corner.
  assert.equal(cornerFromPoint({ x: 120, y: 160 }, width, height, size), 'top-left');
  assert.equal(cornerFromPoint({ x: 220, y: 160 }, width, height, size), 'top-right');
  assert.equal(cornerFromPoint({ x: 120, y: 640 }, width, height, size), 'bottom-left');
  assert.equal(cornerFromPoint({ x: 220, y: 640 }, width, height, size), 'bottom-right');
  assert.equal(glideClipForCorner('sideways'), 'Fly');
  assert.equal(glideClipForVertical('up'), 'GlideUp');
  assert.equal(glideClipForVertical('down'), 'GlideDown');
});

test('the takeoff flap burst is short and glide playback tracks the screen path', () => {
  assert.equal(flapBurstMs(700), 320);
  assert.equal(flapBurstMs(2600), 750);
  for (const flight of [0, 400, 1200, 2600, Number.NaN]) {
    const burst = flapBurstMs(flight);
    assert.ok(Number.isInteger(burst) && burst >= 320 && burst <= 750);
  }
  // A 2.2s corner glide across a 1.4s flight is sped up, a 1.6s glide across
  // a 2.4s flight slows down, and the result stays readable.
  assert.ok(Math.abs(clipTimeScale(2200, 1400) - 2.2 / 1.4) < 1e-9);
  assert.ok(Math.abs(clipTimeScale(1600, 2400) - 1600 / 2400) < 1e-9);
  // No usable travel time means normal speed rather than a wild rate.
  assert.equal(clipTimeScale(1600, 0), 1);
  for (const [clip, travel] of [[2200, 400], [700, 4000], [Number.NaN, Number.NaN]]) {
    const scale = clipTimeScale(clip, travel);
    assert.ok(scale >= 0.6 && scale <= 2.4, `scale ${scale} outside band`);
  }
});

test('short nearby moves become a ground shuffle, longer ones stay flights', () => {
  assert.equal(shouldWalkTo(80, 0.1), true);
  assert.equal(shouldWalkTo(80, 0.9), false);
  assert.equal(shouldWalkTo(200, 0.1), false);
  assert.equal(shouldWalkTo(Number.NaN, 0.1), false);
  assert.ok(walkDuration(0) >= 700);
  assert.ok(walkDuration(900) <= 1600);
  assert.equal(walkDuration(Number.NaN), 700);
});

test('cooldowns keep gestures from repeating back to back', () => {
  assert.equal(canPlayGesture('Peck', 1000, Number.NaN), true);
  assert.equal(canPlayGesture('Peck', 1000, 900), false);
  assert.equal(canPlayGesture('Peck', 26000, 900), true);
  assert.equal(canPlayGesture('Dance', 30000, 0), false);
  assert.equal(canPlayGesture('Talk', 0, 0), true, 'chat states have no cooldown');
  assert.equal(canPlayGesture('Idle', 0, 0), true, 'rest has no cooldown');
  assert.equal(canPlayGesture('Peck', Number.NaN, 0), false);
  assert.equal(canPlayGesture(7, 1000, 0), false);
  assert.ok(GESTURE_COOLDOWN_MS.Surprised >= 30000, 'Surprised must stay rare');
  assert.ok(GESTURE_COOLDOWN_MS.Dance >= 60000, 'Dance must stay rare');
});

test('reduced motion and hidden tabs park the mixer', () => {
  assert.equal(shouldAnimateBird({}), true);
  assert.equal(shouldAnimateBird({ reducedMotion: true }), false);
  assert.equal(shouldAnimateBird({ disposed: true }), false);
  assert.equal(shouldAnimateBird({ hidden: true }), false);
  assert.equal(shouldAnimateBird(), true);
});

test('idle variety stays rare, bounded and non-repeating', () => {
  assert.equal(chooseHoverClip(0.05), 'Surprised');
  assert.equal(chooseHoverClip(0.5), 'LookAround');
  assert.equal(chooseChatCloseReaction(0.1), 'Dance');
  assert.equal(chooseChatCloseReaction(0.4), 'Happy');
  assert.equal(chooseChatCloseReaction(0.9), 'Idle');
  assert.equal(chooseFunGesture(0.1), 'Peck');
  assert.equal(chooseFunGesture(0.5), 'TailWag');
  assert.equal(chooseFunGesture(0.85), 'LookAround');
  assert.equal(chooseFunGesture(0.99), null);
  for (const random of [Number.NaN, -2, 5, 0.5]) {
    const delay = nextFunDelay(random);
    assert.ok(Number.isInteger(delay) && delay >= 38000 && delay <= 72000);
    const picked = chooseFunGesture(random);
    assert.ok(picked === null || BIRD_CLIPS.includes(picked));
    assert.ok(BIRD_CLIPS.includes(chooseHoverClip(random)));
    assert.ok(BIRD_CLIPS.includes(chooseChatCloseReaction(random)));
  }
});
