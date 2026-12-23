/**
 * Bounds of the safe corner zone a bird is allowed to occupy. Every autonomous
 * destination, hop and flight control point must stay inside these bounds, so
 * the bird can never roam into the middle of the page or cross to another
 * corner on its own.
 * @param {string} corner one of the four corners
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @param {number} birdSize
 * @param {{ horizontal?: number, top?: number, bottom?: number }} [margins]
 * @param {number} [zoneSize] how far the zone extends from the corner edges
 * @returns {{ minX: number, maxX: number, minY: number, maxY: number }}
 */
export function cornerZoneBounds(
  corner,
  viewportWidth,
  viewportHeight,
  birdSize,
  margins = {},
  zoneSize = 200,
) {
  const horizontal = Number.isFinite(margins?.horizontal) ? margins.horizontal : 16;
  const top = Number.isFinite(margins?.top) ? margins.top : 120;
  const bottom = Number.isFinite(margins?.bottom) ? margins.bottom : 112;
  const width = Math.max(0, Number(viewportWidth) || 0);
  const height = Math.max(0, Number(viewportHeight) || 0);
  const bird = Math.max(0, Number(birdSize) || 0);
  const left = corner === 'top-left' || corner === 'bottom-left';
  const topCorner = corner === 'top-left' || corner === 'top-right';
  // A corner zone never crosses the page centre, so flights and hops stay in
  // their own quadrant instead of roaming across the screen.
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  const minX = left ? horizontal : Math.max(horizontal, halfW);
  const maxX = left ? Math.min(width - bird - horizontal, Math.max(horizontal, halfW - bird)) : width - bird - horizontal;
  const minY = topCorner ? top : Math.max(top, halfH);
  const maxY = topCorner ? Math.min(height - bird - bottom, Math.max(top, halfH - bird)) : height - bird - bottom;
  return {
    minX: Math.min(minX, maxX),
    maxX: Math.max(minX, maxX),
    minY: Math.min(minY, maxY),
    maxY: Math.max(minY, maxY),
  };
}

/**
 * Clamp a point so the whole bird box stays inside the safe corner zone.
 * @param {{x:number,y:number}} point top-left of the bird box
 * @param {string} corner
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @param {number} birdSize
 * @param {{ horizontal?: number, top?: number, bottom?: number }} [margins]
 * @param {number} [zoneSize]
 * @returns {{x:number,y:number}}
 */
export function clampToCornerZone(point, corner, viewportWidth, viewportHeight, birdSize, margins = {}, zoneSize = 200) {
  const bounds = cornerZoneBounds(corner, viewportWidth, viewportHeight, birdSize, margins, zoneSize);
  const x = Number.isFinite(point?.x) ? point.x : bounds.minX;
  const y = Number.isFinite(point?.y) ? point.y : bounds.minY;
  return {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, Math.round(x))),
    y: Math.min(bounds.maxY, Math.max(bounds.minY, Math.round(y))),
  };
}

/**
 * True when the bird box at `point` lies entirely inside the corner zone.
 * @param {{x:number,y:number}} point
 * @param {string} corner
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @param {number} birdSize
 * @param {{ horizontal?: number, top?: number, bottom?: number }} [margins]
 * @param {number} [zoneSize]
 * @returns {boolean}
 */
export function isInCornerZone(point, corner, viewportWidth, viewportHeight, birdSize, margins = {}, zoneSize = 200) {
  const bounds = cornerZoneBounds(corner, viewportWidth, viewportHeight, birdSize, margins, zoneSize);
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY;
}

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
 * Every clip embedded in public/models/birdbot-folded-glide-realistic.glb, the
 * assistant's default asset. The mixer must never be asked for a name outside
 * this list; the test suite parses the GLB and fails if the two drift apart.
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
  'FoldedIdle',
  'FoldSettle',
  'GlideUp',
  'GlideDown',
  'GlideTopLeft',
  'GlideTopRight',
  'GlideBottomLeft',
  'GlideBottomRight',
]);

/**
 * Higher wins when several states compete for the mixer in the same frame.
 * Travel beats a greeting, a greeting beats speech, speech beats an idle
 * flourish, and the folded rest state is the floor. Glides and the Flap
 * travel accent sit at the top because they are only ever requested while the
 * shell is already committed to a flight.
 * @type {Readonly<Record<string, number>>}
 */
export const ANIMATION_PRIORITY = Object.freeze({
  Fly: 100,
  Flap: 100,
  GlideUp: 100,
  GlideDown: 100,
  GlideTopLeft: 100,
  GlideTopRight: 100,
  GlideBottomLeft: 100,
  GlideBottomRight: 100,
  Wave: 90,
  // A touchdown beats idle flourishes and the warm landing beat, but real
  // speech states still outrank it.
  FoldSettle: 65,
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
  Dance: 15,
  Everything: 10,
  FoldedIdle: 5,
  Idle: 0,
});

/**
 * How each clip is driven: a finished gesture plays once and clamps, while a
 * rest, speech or travel state repeats until something else wins. Anything not
 * listed here is treated as a one-shot by the mixer wrapper.
 * @type {Readonly<Record<string, { loop: 'once' | 'repeat', repeats?: number }>>}
 */
export const CLIP_PLAYBACK = Object.freeze({
  Idle: { loop: 'repeat' },
  FoldedIdle: { loop: 'repeat' },
  Talk: { loop: 'repeat' },
  Listening: { loop: 'repeat' },
  Thinking: { loop: 'repeat' },
  Fly: { loop: 'repeat' },
  GlideUp: { loop: 'repeat' },
  GlideDown: { loop: 'repeat' },
  GlideTopLeft: { loop: 'repeat' },
  GlideTopRight: { loop: 'repeat' },
  GlideBottomLeft: { loop: 'repeat' },
  GlideBottomRight: { loop: 'repeat' },
  Walk: { loop: 'repeat', repeats: 2 },
  Flap: { loop: 'repeat', repeats: 2 },
  Blink: { loop: 'once' },
  LookAround: { loop: 'once' },
  Wave: { loop: 'once' },
  Happy: { loop: 'once' },
  Surprised: { loop: 'once' },
  Hop: { loop: 'once' },
  Peck: { loop: 'once' },
  TailWag: { loop: 'once' },
  Dance: { loop: 'once' },
  Everything: { loop: 'once' },
  FoldSettle: { loop: 'once' },
});

/** Clips that should keep cycling instead of restarting mid-fade. */
export const LOOPING_CLIPS = Object.freeze(
  Object.keys(CLIP_PLAYBACK).filter((name) => CLIP_PLAYBACK[name].loop === 'repeat'),
);

/**
 * The one reachable behaviour that drives each embedded clip. The test suite
 * asserts every GLB clip appears here, so no clip is silently dead code.
 * @type {Readonly<Record<string, string>>}
 */
export const CLIP_TRIGGERS = Object.freeze({
  Idle: 'calm default rest',
  FoldedIdle: 'settled rest after landing or a long quiet stretch',
  Blink: 'occasional idle blink',
  LookAround: 'occasional idle glance, hover reaction, scroll resume',
  Wave: 'page greeting, route greeting, launcher tap',
  Talk: 'speech bubble and chatbot answer',
  Listening: 'visitor message accepted',
  Thinking: 'chatbot preparing its reply',
  Happy: 'warm hover hello, landing reaction, chat-close celebration',
  Surprised: 'rare cooldowned hover reaction',
  Hop: 'takeoff anticipation before leaving a perch',
  Flap: 'takeoff wing burst and short-hop accent',
  Fly: 'undirected longer flight with no directional glide',
  Walk: 'short near-ground shuffle between nearby perches',
  Peck: 'rare curiosity flourish',
  TailWag: 'rare happy idle flourish',
  Dance: 'rare chat-close celebration',
  Everything: 'long-press mascot trick demo only',
  FoldSettle: 'one-shot touchdown before folded rest',
  GlideUp: 'vertical travel upward',
  GlideDown: 'vertical travel downward',
  GlideTopLeft: 'corner travel ending at the top-left perch',
  GlideTopRight: 'corner travel ending at the top-right perch',
  GlideBottomLeft: 'corner travel ending at the bottom-left perch',
  GlideBottomRight: 'corner travel ending at the bottom-right perch',
});

/**
 * Minimum gap between repeats of the same gesture. Rest and chat states have no
 * cooldown because they are states, not flourishes.
 * @type {Readonly<Record<string, number>>}
 */
export const GESTURE_COOLDOWN_MS = Object.freeze({
  Wave: 4000,
  Happy: 12000,
  Surprised: 45000,
  Peck: 25000,
  TailWag: 35000,
  Blink: 3500,
  LookAround: 14000,
  Dance: 120000,
  Everything: 180000,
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
 * The single funnel every animation request goes through. Flight and the
 * takeoff crouch own the mixer outright; below that the priority table decides
 * between the visitor's chat state, the requested gesture and the rest pose.
 * @param {{
 *   takingOff?: boolean,
 *   flying?: boolean,
 *   flightClip?: string | null,
 *   requested?: string | null,
 *   chat?: string | null,
 *   rest?: string,
 * }} [state]
 * @returns {string}
 */
export function resolveBirdAnimation(state = {}) {
  const {
    takingOff = false,
    flying = false,
    flightClip = null,
    requested = null,
    chat = null,
    rest = 'Idle',
  } = state || {};
  // Leaving a perch is inseparable from the anticipation crouch.
  if (takingOff) return 'Hop';
  if (flying) return resolveAnimation([flightClip, chat, requested], 'Fly');
  const calm = rest === 'FoldedIdle' ? 'FoldedIdle' : 'Idle';
  const ask = typeof requested === 'string' && requested !== 'Idle' ? requested : calm;
  return resolveAnimation([ask, chat], calm);
}

/**
 * Whether the mixer is allowed to advance at all. A hidden tab, an unmounted
 * launcher and prefers-reduced-motion all park the bird on its current pose.
 * @param {{ reducedMotion?: boolean, disposed?: boolean, hidden?: boolean }} [state]
 * @returns {boolean}
 */
export function shouldAnimateBird(state = {}) {
  const { reducedMotion = false, disposed = false, hidden = false } = state || {};
  return !reducedMotion && !disposed && !hidden;
}

/**
 * A cooldown keeps a flourish from repeating back to back. An absent entry
 * means the clip is a state and is always allowed.
 * @param {string} name
 * @param {number} now
 * @param {number} lastPlayedAt
 * @param {Readonly<Record<string, number>>} [cooldowns]
 * @returns {boolean}
 */
export function canPlayGesture(name, now, lastPlayedAt, cooldowns = GESTURE_COOLDOWN_MS) {
  if (typeof name !== 'string') return false;
  const gap = Number.isFinite(cooldowns?.[name]) ? Math.max(0, cooldowns[name]) : 0;
  if (gap === 0) return true;
  if (!Number.isFinite(now)) return false;
  if (!Number.isFinite(lastPlayedAt)) return true;
  return now - lastPlayedAt >= gap;
}

/**
 * The rest pose to settle into. Touchdown folds the wings; a long quiet stretch
 * eventually folds them too, while a fresh interaction wakes the bird back to
 * the open Idle.
 * @param {{ quietMs?: number, landed?: boolean }} [input]
 * @returns {'Idle' | 'FoldedIdle'}
 */
export function restClipFor(input = {}) {
  const { quietMs = 0, landed = false } = input || {};
  if (landed) return 'FoldedIdle';
  return Number(quietMs) >= 45000 ? 'FoldedIdle' : 'Idle';
}

/**
 * The rest state a finished one-shot hands back to. FoldSettle is the landing
 * beat, so it always ends folded no matter where the bird was before.
 * @param {string} completedClip
 * @param {string} [rest]
 * @returns {'Idle' | 'FoldedIdle'}
 */
export function restAfterClip(completedClip, rest = 'Idle') {
  if (completedClip === 'FoldSettle') return 'FoldedIdle';
  return rest === 'FoldedIdle' ? 'FoldedIdle' : 'Idle';
}

/**
 * Nearest viewport corner for a landing box. The corner is read from the final
 * safe target the flight actually resolved to, never from a guessed heading.
 * @param {{x:number,y:number}} point top-left of the bird box
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @param {number} birdSize
 * @returns {'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'}
 */
export function cornerFromPoint(point, viewportWidth, viewportHeight, birdSize) {
  const centerX = (Number(point?.x) || 0) + (Number(birdSize) || 0) / 2;
  const centerY = (Number(point?.y) || 0) + (Number(birdSize) || 0) / 2;
  const left = centerX < (Number(viewportWidth) || 0) / 2;
  const top = centerY < (Number(viewportHeight) || 0) / 2;
  return top ? (left ? 'top-left' : 'top-right') : (left ? 'bottom-left' : 'bottom-right');
}

/** Map a landing corner to its directional glide clip. */
export function glideClipForCorner(corner) {
  switch (corner) {
    case 'top-left': return 'GlideTopLeft';
    case 'top-right': return 'GlideTopRight';
    case 'bottom-left': return 'GlideBottomLeft';
    case 'bottom-right': return 'GlideBottomRight';
    default: return 'Fly';
  }
}

/** Map the chosen vertical travel direction to its glide clip. */
export function glideClipForVertical(direction) {
  return direction === 'up' ? 'GlideUp' : 'GlideDown';
}

/**
 * How long the takeoff wing burst lasts inside a flight. Short hops keep a
 * quick accent; long crossings settle into a glide soon after launch.
 * @param {number} flightMs
 * @returns {number} milliseconds, 320–750
 */
export function flapBurstMs(flightMs) {
  const total = Number.isFinite(flightMs) ? Math.max(0, flightMs) : 700;
  return Math.round(Math.min(750, Math.max(320, total * 0.35)));
}

/**
 * Playback rate that makes a glide read across the whole screen path. A 2.2s
 * corner glide over a 1.4s flight is sped up rather than left half-finished.
 * @param {number} clipMs the clip's own duration
 * @param {number} travelMs the screen path duration
 * @returns {number} a clamped time scale, 0.6–2.4
 */
export function clipTimeScale(clipMs, travelMs) {
  const clip = Number.isFinite(clipMs) && clipMs > 0 ? clipMs : 1000;
  const travel = Number.isFinite(travelMs) && travelMs > 0 ? travelMs : clip;
  return Math.min(2.4, Math.max(0.6, clip / travel));
}

/**
 * A very short nearby move reads better as a ground shuffle than a flight.
 * Walk's tracks are an in-place cycle, so the shell carries the distance.
 * @param {number} distance pixels between perches
 * @param {number} randomValue a value from Math.random(), 0 to under 1
 * @returns {boolean}
 */
export function shouldWalkTo(distance, randomValue) {
  if (!Number.isFinite(distance) || distance > 130) return false;
  return clampUnit(randomValue) < 0.4;
}

/** Ground-shuffle duration for a short reposition, 700–1600ms. */
export function walkDuration(distance) {
  const span = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return Math.round(Math.max(700, Math.min(1600, 700 + span * 6)));
}

/** Hovering is mostly a curious glance; rarely it is a delighted flinch. */
export function chooseHoverClip(randomValue) {
  return clampUnit(randomValue) < 0.18 ? 'Surprised' : 'LookAround';
}

/** Closing the chat is a positive moment, but only rarely a full dance. */
export function chooseChatCloseReaction(randomValue) {
  const random = clampUnit(randomValue);
  if (random < 0.22) return 'Dance';
  if (random < 0.55) return 'Happy';
  return 'Idle';
}

/**
 * Rare, slow idle flourishes layered on top of the frequent blink/glance loop.
 * @param {number} randomValue a value from Math.random(), 0 to under 1
 * @returns {'Peck' | 'TailWag' | 'LookAround' | null}
 */
export function chooseFunGesture(randomValue) {
  const random = clampUnit(randomValue);
  if (random < 0.38) return 'Peck';
  if (random < 0.78) return 'TailWag';
  if (random < 0.92) return 'LookAround';
  return null;
}

/** Pause between rare flourishes, a calm 38–72s band. */
export function nextFunDelay(randomValue) {
  return Math.round(38000 + clampUnit(randomValue) * 34000);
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
 * The first-visit greeting is eligible only after the real GLB has rendered.
 * This prevents a pre-load timer from consuming the session greeting.
 * @param {{enabled?: boolean, modelReady?: boolean, alreadyGreeted?: boolean, failed?: boolean}} input
 * @returns {boolean}
 */
export function shouldStartInitialGreeting(input) {
  if (!input || typeof input !== 'object') return false;
  return input.enabled === true
    && input.modelReady === true
    && input.alreadyGreeted !== true
    && input.failed !== true;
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
