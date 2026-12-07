import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPANION_BOUNDS,
  COMPANION_DEFAULTS,
  DOUBLE_TAP_WINDOW_MS,
  birdBlockedReason,
  homeCornerFor,
  homePointForCorner,
  holdRemaining,
  holdUntil,
  intensityDelay,
  isDoubleTap,
  isMobileViewport,
  nextMoveDelay,
  peekDelayMs,
  pointerGesture,
  resolveBirdPolicy,
  sanitiseCompanionSettings,
} from './birdbot-companion.mjs';

test('companion settings clamp numbers, enums and unknown keys', () => {
  const clean = sanitiseCompanionSettings({
    autonomous: false,
    defaultCorner: 'yes',
    moveIntervalSeconds: 999,
    manualHoldSeconds: 1,
    doubleTapHoldSeconds: 45,
    reducedMotion: 'wild',
    animationIntensity: 'lively',
    madeUp: true,
  });
  assert.deepEqual(clean, {
    autonomous: false,
    doubleTapHoldSeconds: 45,
    animationIntensity: 'lively',
    manualHoldSeconds: COMPANION_BOUNDS.manualHoldSeconds[0],
    moveIntervalSeconds: COMPANION_BOUNDS.moveIntervalSeconds[1],
  });
  assert.deepEqual(sanitiseCompanionSettings(null), {});
  assert.deepEqual(sanitiseCompanionSettings('nope'), {});
  assert.equal(COMPANION_DEFAULTS.manualHoldSeconds, 60);
  assert.equal(COMPANION_DEFAULTS.doubleTapHoldSeconds, 30);
});

test('home follows the reading direction and the safe-area insets', () => {
  assert.equal(homeCornerFor('ltr'), 'bottom-right');
  assert.equal(homeCornerFor('rtl'), 'bottom-left');
  assert.equal(homeCornerFor(undefined), 'bottom-right');

  const ltr = homePointForCorner({
    corner: 'bottom-right', viewportWidth: 1280, viewportHeight: 800, birdSize: 96,
  });
  const rtl = homePointForCorner({
    corner: 'bottom-left', viewportWidth: 1280, viewportHeight: 800, birdSize: 96,
  });
  assert.deepEqual(ltr, { x: 1280 - 96 - 18, y: 800 - 96 - 112 });
  assert.deepEqual(rtl, { x: 18, y: 800 - 96 - 112 });

  // A home indicator / notch band pushes the perch up and inward.
  const inset = homePointForCorner({
    corner: 'bottom-right',
    viewportWidth: 1280,
    viewportHeight: 800,
    birdSize: 96,
    insets: { right: 20, bottom: 24 },
  });
  assert.deepEqual(inset, {
    x: 1280 - 96 - 18 - 20,
    y: 800 - 96 - 112 - 24,
  });
});

test('the policy reflects every admin switch that changes live behaviour', () => {
  const base = resolveBirdPolicy(
    {
      autonomous: true,
      defaultCorner: true,
      dragEnabled: true,
      doubleTapReturn: true,
      rewardAnimations: true,
      bubbles: true,
      mobileMovement: true,
      moveIntervalSeconds: 30,
      manualHoldSeconds: 90,
      doubleTapHoldSeconds: 45,
      animationIntensity: 'lively',
      reducedMotion: 'static',
    },
    { lang: 'ar', viewportWidth: 390 },
  );
  assert.equal(base.corner, 'bottom-left');
  assert.equal(base.autonomous, true);
  assert.equal(base.travel, true);
  assert.equal(base.manualHoldMs, 90000);
  assert.equal(base.homeHoldMs, 45000);
  assert.equal(base.moveIntervalMs, 30000);
  assert.equal(base.intensity, 'lively');

  const mobileOff = resolveBirdPolicy({ ...base, mobileMovement: false }, { viewportWidth: 390 });
  assert.equal(mobileOff.travel, false);
  assert.equal(mobileOff.autonomous, false);

  const staticMode = resolveBirdPolicy(
    { reducedMotion: 'static' },
    { systemReducedMotion: true, viewportWidth: 1280 },
  );
  assert.equal(staticMode.staticMode, true);
  assert.equal(staticMode.travel, false);
  assert.equal(staticMode.idle, false);

  const gentle = resolveBirdPolicy(
    { reducedMotion: 'gentle' },
    { systemReducedMotion: true, viewportWidth: 1280 },
  );
  assert.equal(gentle.gentleMode, true);
  assert.equal(gentle.travel, false);
  assert.equal(gentle.idle, true);
  assert.equal(gentle.drag, true);

  const noDefault = resolveBirdPolicy({ defaultCorner: false });
  assert.equal(noDefault.defaultCorner, false);
  assert.equal(isMobileViewport(640), true);
  assert.equal(isMobileViewport(641), false);
});

test('blocking states are reported in priority order', () => {
  const now = 10_000;
  assert.equal(birdBlockedReason({ now }), null);
  assert.equal(birdBlockedReason({ now, hidden: true }), 'hidden');
  assert.equal(birdBlockedReason({ now, chatOpen: true }), 'chat');
  assert.equal(birdBlockedReason({ now, dragging: true }), 'dragging');
  assert.equal(birdBlockedReason({ now, staticMode: true }), 'reduced-motion');
  assert.equal(birdBlockedReason({ now, homeHoldUntil: now + 1 }), 'home-hold');
  assert.equal(birdBlockedReason({ now, manualHoldUntil: now + 1 }), 'manual-hold');
  assert.equal(birdBlockedReason({ now, checkout: true }), 'checkout');
  assert.equal(birdBlockedReason({ now, dialog: true }), 'dialog');
  assert.equal(birdBlockedReason({ now, formFocused: true }), 'form-focus');
  assert.equal(birdBlockedReason({ now, autonomous: false }), 'autonomous-off');
  assert.equal(birdBlockedReason({ now, mobile: true, mobileMovement: false }), 'mobile-off');
  // An expired hold releases movement again.
  assert.equal(birdBlockedReason({ now, manualHoldUntil: now }), null);
  assert.equal(birdBlockedReason({ now, homeHoldUntil: now - 1 }), null);
});

test('double taps need two quick, deliberate interactions', () => {
  assert.equal(isDoubleTap(0, 400), true);
  assert.equal(isDoubleTap(0, DOUBLE_TAP_WINDOW_MS), true);
  assert.equal(isDoubleTap(0, DOUBLE_TAP_WINDOW_MS + 1), false);
  assert.equal(isDoubleTap(Number.NaN, 10), false);
  assert.equal(isDoubleTap(100, 50), false);
});

test('a moving pointer is a drag, a still one is a tap', () => {
  assert.equal(pointerGesture(2, 2), 'tap');
  assert.equal(pointerGesture(10, 0), 'drag');
  assert.equal(pointerGesture(0, -9), 'drag');
  assert.equal(pointerGesture(Number.NaN, 0), 'tap');
});

test('autonomous delays stay calm, jittered and above the floor', () => {
  assert.equal(nextMoveDelay(20_000, 0), 16_000);
  assert.equal(nextMoveDelay(20_000, 1), 24_000);
  assert.equal(nextMoveDelay(20_000, 0.5), 20_000);
  assert.equal(nextMoveDelay(1000, 0.5), 4000, 'a tiny interval still gets breathing room');
  assert.equal(nextMoveDelay(Number.NaN, 0.5), 20_000);
  // Intensity makes the bird livelier or calmer, never negative.
  assert.ok(intensityDelay(10_000, 'calm') > 10_000);
  assert.equal(intensityDelay(10_000, 'normal'), 10_000);
  assert.ok(intensityDelay(10_000, 'lively') < 10_000);
  assert.ok(peekDelayMs(2, 'lively') >= 5000);
});

test('holds expire exactly when their seconds are up', () => {
  assert.equal(holdUntil(1000, 60), 61_000);
  assert.equal(holdRemaining(61_000, 1000), 60);
  assert.equal(holdRemaining(61_000, 61_000), 0);
  assert.equal(holdRemaining(Number.NaN, 0), 0);
});
