/**
 * Keep the complete fixed-size bird inside the visible viewport.
 * @param {{x:number,y:number}} point
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @param {number} birdSize
 * @param {number} horizontalPadding
 * @param {number} topPadding
 * @param {number} bottomPadding
 * @returns {{x:number,y:number}}
 */
export function clampBirdPoint(
  point,
  viewportWidth,
  viewportHeight,
  birdSize,
  horizontalPadding = 10,
  topPadding = 70,
  bottomPadding = 88,
) {
  const maxX = Math.max(horizontalPadding, viewportWidth - birdSize - horizontalPadding);
  const maxY = Math.max(topPadding, viewportHeight - birdSize - bottomPadding);
  return {
    x: Math.min(maxX, Math.max(horizontalPadding, point.x)),
    y: Math.min(maxY, Math.max(topPadding, point.y)),
  };
}

/** Choose a restrained idle gesture without flapping continuously. */
export function chooseIdleGesture(randomValue) {
  return randomValue < 0.72 ? 'Blink' : 'LookAround';
}

/** Turn toward the direction of travel, then add a small gaze offset. */
export function getBirdFacingYaw(direction, gazeX = 0) {
  // A clear three-quarter turn so left/right travel reads as a real turn,
  // with a smaller cursor offset layered on top.
  const travelTurn = direction < 0 ? 0.92 : -0.92;
  return Math.max(-1.12, Math.min(1.12, travelTurn + gazeX * 0.2));
}

/**
 * Clip names that actually exist in public/models/birdbot.glb. The assistant
 * must never ask the mixer for anything outside this list.
 */
export const BIRD_CLIPS = Object.freeze([
  'Idle',
  'Flap',
  'Dance',
  'Walk',
  'Talk',
  'LookAround',
  'Blink',
  'Fly',
  'Peck',
  'Wave',
  'Everything',
  'Happy',
  'Surprised',
  'Hop',
  'TailWag',
  'Listening',
  'Thinking',
]);

/**
 * Higher wins when several states compete for the mixer in the same frame.
 * Travel beats a greeting, a greeting beats speech, speech beats an idle
 * flourish, and Idle is always the floor.
 * @type {Readonly<Record<string, number>>}
 */
export const ANIMATION_PRIORITY = Object.freeze({
  Fly: 100,
  Wave: 90,
  Talk: 80,
  Listening: 70,
  Thinking: 70,
  Happy: 60,
  Surprised: 60,
  Hop: 60,
  Peck: 40,
  Blink: 35,
  LookAround: 30,
  TailWag: 25,
  Walk: 20,
  Flap: 15,
  Dance: 15,
  Everything: 10,
  Idle: 0,
});

/**
 * Pick the single clip the mixer should play from all states that are
 * currently eligible. Unknown clip names are ignored rather than trusted, so a
 * typo falls back to Idle instead of silently freezing the mascot.
 * @param {Array<string | null | undefined>} candidates
 * @param {string} [fallback]
 * @returns {string}
 */
export function resolveAnimation(candidates, fallback = 'Idle') {
  if (!Array.isArray(candidates)) return fallback;
  let winner = null;
  let bestScore = -Infinity;
  for (const name of candidates) {
    if (typeof name !== 'string') continue;
    const score = ANIMATION_PRIORITY[name];
    if (score === undefined) continue;
    if (score > bestScore) {
      winner = name;
      bestScore = score;
    }
  }
  return winner ?? fallback;
}

/**
 * Randomized pause before the next idle flourish, kept in a calm 5–12s band so
 * the bird neither loops visibly nor goes dead.
 * @param {number} randomValue a value from Math.random(), 0 to under 1
 * @returns {number} delay in milliseconds
 */
export function nextIdleDelay(randomValue) {
  const random = Number.isFinite(randomValue) ? Math.min(1, Math.max(0, randomValue)) : 0.5;
  return Math.round(5000 + random * 7000);
}

/**
 * Sign of travel for the left/right facing turn. A small deadzone keeps a
 * jittering cursor or near-vertical hop from flipping the bird every frame.
 * @param {number} dx horizontal distance to the target, in pixels
 * @param {number} [previousDirection] the last facing, 1 (right) or -1 (left)
 * @param {number} [threshold] horizontal movement ignored entirely
 * @returns {1 | -1}
 */
export function directionFromDelta(dx, previousDirection = 1, threshold = 1.5) {
  const previous = previousDirection < 0 ? -1 : 1;
  if (!Number.isFinite(dx)) return previous;
  if (Math.abs(dx) <= Math.max(0, threshold)) return previous;
  return dx < 0 ? -1 : 1;
}

/** Internal clamp for a Math.random()-style value. */
function clampUnit(value) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;
}

/**
 * One canonical key per route so `/shop/` and `/S?x=1` greet as the same page.
 * @param {unknown} pathname
 * @returns {string} a leading-slash path without query, hash or trailing slash
 */
export function normalizeRoutePath(pathname) {
  if (typeof pathname !== 'string') return '';
  const trimmed = pathname.trim().toLowerCase().split('?')[0].split('#')[0];
  if (!trimmed) return '';
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (withSlash.length === 1) return '/';
  return withSlash.replace(/\/+$/, '') || '/';
}

/**
 * Decide whether a route change deserves a greeting. The bird greets each
 * route at most once per session, never two routes inside the cooldown, and
 * never while the panel is open or the shell is in the air.
 * @param {{
 *   pathname?: unknown,
 *   greetedRoutes?: Iterable<string> | null,
 *   now?: number,
 *   lastGreetedAt?: number,
 *   cooldownMs?: number,
 *   blocked?: boolean,
 * }} [input]
 * @returns {boolean}
 */
export function shouldGreetRoute(input) {
  if (!input || typeof input !== 'object') return false;
  const { pathname, greetedRoutes, now, lastGreetedAt, cooldownMs = 4000, blocked = false } = input;
  if (blocked) return false;
  const key = normalizeRoutePath(pathname);
  if (!key) return false;
  let greeted = [];
  try {
    greeted = greetedRoutes ? Array.from(greetedRoutes) : [];
  } catch {
    greeted = [];
  }
  if (greeted.includes(key)) return false;
  if (Number.isFinite(now) && Number.isFinite(lastGreetedAt)) {
    const cooldown = Number.isFinite(cooldownMs) ? Math.max(0, cooldownMs) : 0;
    if (cooldown > 0 && now - lastGreetedAt < cooldown) return false;
  }
  return true;
}

/**
 * Pause between calm edge-to-edge hops, so roaming never feels like pacing.
 * @param {number} randomValue a value from Math.random(), 0 to under 1
 * @returns {number} delay in milliseconds, 8000–13000
 */
export function hopInterval(randomValue) {
  return Math.round(8000 + clampUnit(randomValue) * 5000);
}

/**
 * Anticipation beat before the bird actually leaves its perch. During this
 * window the shell holds still and shows a crouch/hop rather than wings.
 * @param {number} randomValue a value from Math.random(), 0 to under 1
 * @returns {number} delay in milliseconds, 120–210
 */
export function flightTakeoffMs(randomValue) {
  return Math.round(120 + clampUnit(randomValue) * 90);
}

/**
 * Quiet beat after touchdown before the next flourish, so the bird settles
 * instead of gesturing while the shell is still easing to a stop.
 * @param {number} randomValue a value from Math.random(), 0 to under 1
 * @returns {number} delay in milliseconds, 420–800
 */
export function landingSettleMs(randomValue) {
  return Math.round(420 + clampUnit(randomValue) * 380);
}

/**
 * Travel time scaled by distance and lightly jittered: a short hop is over
 * quickly and a full edge-to-edge crossing still gets its arc read.
 * @param {number} distance pixels between the start and the landing point
 * @param {number} [preferred] the caller's nominal duration in milliseconds
 * @param {number} [randomValue] a value from Math.random(), 0 to under 1
 * @returns {number} duration in milliseconds, 700–2600
 */
export function flightDuration(distance, preferred = 1800, randomValue = 0.5) {
  const base = Number.isFinite(preferred) && preferred > 0 ? preferred : 1800;
  const span = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  const distanceScale = Math.max(0.7, Math.min(1.35, 0.62 + span / 1100));
  const jitter = 0.92 + clampUnit(randomValue) * 0.16;
  return Math.round(Math.max(700, Math.min(2600, base * distanceScale * jitter)));
}

/**
 * Gate for the window-level pointer listener. A raw pointermove fires far more
 * often than the bird needs, so reactions are sampled on a fixed cadence
 * instead of running on every event.
 * @param {number} now current timestamp in milliseconds
 * @param {number} lastSampleAt timestamp of the previous accepted sample
 * @param {number} [minIntervalMs] sampling period, 0 to accept everything
 * @returns {boolean} true when this move should be processed
 */
export function shouldSamplePointer(now, lastSampleAt, minIntervalMs = 100) {
  if (!Number.isFinite(now)) return false;
  if (!Number.isFinite(lastSampleAt)) return true;
  const interval = Number.isFinite(minIntervalMs) ? Math.max(0, minIntervalMs) : 0;
  return now - lastSampleAt >= interval;
}

/**
 * The clip a speech bubble may ask for. A bubble is decoration: while the bird
 * is airborne, or crouched in the takeoff beat, it must stay silent so the
 * flight is never cut into by Talk.
 * @param {boolean} flying
 * @param {boolean} takingOff
 * @returns {'Talk' | null}
 */
export function bubbleClip(flying, takingOff) {
  return flying || takingOff ? null : 'Talk';
}

/** Return a safe target point in one of the four viewport corners. */
export function getBirdCornerPoint(
  corner,
  viewportWidth,
  viewportHeight,
  birdSize,
  horizontalPadding = 16,
  topPadding = 120,
  bottomPadding = 112,
) {
  const left = corner === 'top-left' || corner === 'bottom-left';
  const top = corner === 'top-left' || corner === 'top-right';
  const point = {
    x: left ? horizontalPadding : viewportWidth - birdSize - horizontalPadding,
    y: top ? topPadding : viewportHeight - birdSize - bottomPadding,
  };
  return clampBirdPoint(point, viewportWidth, viewportHeight, birdSize, horizontalPadding, topPadding, bottomPadding);
}

/** Add a bounded, mostly vertical glide target while keeping the bird in safe margins. */
export function getBirdVerticalGlideTarget(
  point,
  direction,
  viewportWidth,
  viewportHeight,
  birdSize,
  drift = 0,
  horizontalPadding = 16,
  topPadding = 120,
  bottomPadding = 112,
) {
  const distance = Math.max(58, Math.min(132, viewportHeight * 0.16));
  return clampBirdPoint({
    x: point.x + drift,
    y: point.y + (direction === 'up' ? -distance : distance),
  }, viewportWidth, viewportHeight, birdSize, horizontalPadding, topPadding, bottomPadding);
}

/** Place the quadratic-arc control point inside the same safe viewport region. */
export function getBirdSafeArcControl(
  from,
  to,
  viewportWidth,
  viewportHeight,
  birdSize,
  side = 1,
  horizontalPadding = 16,
  topPadding = 120,
  bottomPadding = 112,
) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy) || 1;
  const bend = (side < 0 ? -1 : 1) * Math.min(34, distance * 0.12);
  return clampBirdPoint({
    x: (from.x + to.x) / 2 - (dy / distance) * bend,
    y: (from.y + to.y) / 2 + (dx / distance) * bend,
  }, viewportWidth, viewportHeight, birdSize, horizontalPadding, topPadding, bottomPadding);
}

/** Return true when the bird's padded box does not overlap any visible obstacle rectangle. */
export function isBirdPointClear(point, birdSize, obstacles, clearance = 10) {
  return obstacles.every((obstacle) => (
    point.x + birdSize + clearance <= obstacle.left
    || point.x - clearance >= obstacle.right
    || point.y + birdSize + clearance <= obstacle.top
    || point.y - clearance >= obstacle.bottom
  ));
}

/** Sample a quadratic flight path to keep the whole bird clear of page controls. */
export function isBirdPathClear(from, to, control, birdSize, obstacles, clearance = 10) {
  for (let index = 1; index <= 24; index += 1) {
    const t = index / 24;
    const inverse = 1 - t;
    const point = {
      x: inverse * inverse * from.x + 2 * inverse * t * control.x + t * t * to.x,
      y: inverse * inverse * from.y + 2 * inverse * t * control.y + t * t * to.y,
    };
    if (!isBirdPointClear(point, birdSize, obstacles, clearance)) return false;
  }
  return true;
}
