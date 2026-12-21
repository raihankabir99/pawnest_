/**
 * Pure behaviour model for the living BirdBot.
 *
 * The launcher's movement loop used to mix timing, admin settings and DOM
 * checks inline. Everything that can be decided from numbers and booleans lives
 * here so the rules the brief depends on — manual holds, the home hold, blocked
 * states, RTL home, wording-free scheduling — are covered by `node --test`.
 */

/** Sane defaults for the settings a living bird needs beyond the old model. */
export const COMPANION_DEFAULTS = Object.freeze({
  defaultCorner: true,
  autonomous: true,
  moveIntervalSeconds: 20,
  dragEnabled: true,
  manualHoldSeconds: 60,
  doubleTapReturn: true,
  doubleTapHoldSeconds: 30,
  rewardAnimations: true,
  bubbles: true,
  mobileMovement: true,
  reducedMotion: 'static',
  animationIntensity: 'normal',
});

export const COMPANION_BOUNDS = Object.freeze({
  moveIntervalSeconds: [10, 60],
  manualHoldSeconds: [10, 300],
  doubleTapHoldSeconds: [5, 120],
});

export const COMPANION_ENUMS = Object.freeze({
  reducedMotion: ['static', 'gentle'],
  animationIntensity: ['calm', 'normal', 'lively'],
});

export const MOBILE_BREAKPOINT = 640;
export const DOUBLE_TAP_WINDOW_MS = 500;
export const DRAG_THRESHOLD_PX = 6;

/** Gesture delays for each animation-intensity level. */
export const INTENSITY_PROFILES = Object.freeze({
  calm: Object.freeze({ idle: 1.45, fun: 1.5, travel: 1.25, flight: 1.15 }),
  normal: Object.freeze({ idle: 1, fun: 1, travel: 1, flight: 1 }),
  lively: Object.freeze({ idle: 0.72, fun: 0.7, travel: 0.85, flight: 0.9 }),
});

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback);

/**
 * Accept any JSON and return only the known companion fields, in range.
 * @param {unknown} input
 * @returns {Record<string, boolean | number | string>}
 */
export function sanitiseCompanionSettings(input) {
  if (!input || typeof input !== 'object') return {};
  const raw = /** @type {Record<string, unknown>} */ (input);
  const out = {};
  for (const key of Object.keys(COMPANION_DEFAULTS)) {
    const fallback = COMPANION_DEFAULTS[key];
    if (typeof fallback === 'boolean' && typeof raw[key] === 'boolean') out[key] = raw[key];
  }
  for (const [key, [min, max]] of Object.entries(COMPANION_BOUNDS)) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = Math.round(clamp(value, min, max) * 100) / 100;
    }
  }
  for (const [key, options] of Object.entries(COMPANION_ENUMS)) {
    const value = raw[key];
    if (typeof value === 'string' && options.includes(value)) out[key] = value;
  }
  return out;
}

/**
 * The home corner follows the reading direction: bottom-right in LTR and the
 * mirrored bottom-left in RTL.
 * @param {'ltr' | 'rtl' | string'} dir
 * @returns {'bottom-right' | 'bottom-left'}
 */
export function homeCornerFor(dir) {
  return dir === 'rtl' ? 'bottom-left' : 'bottom-right';
}

/**
 * Where the default perch sits, with CSS safe-area insets folded in. This is a
 * point, not a permission: placement still falls back when content is there.
 * @param {{
 *   corner?: 'bottom-right' | 'bottom-left',
 *   viewportWidth: number,
 *   viewportHeight: number,
 *   birdSize: number,
 *   insets?: { top?: number, right?: number, bottom?: number, left?: number },
 *   horizontalPadding?: number,
 *   topPadding?: number,
 *   bottomPadding?: number,
 * }} input
 * @returns {{x: number, y: number}}
 */
export function homePointForCorner(input) {
  const {
    corner = 'bottom-right',
    viewportWidth = 0,
    viewportHeight = 0,
    birdSize = 0,
    insets = {},
    horizontalPadding = 16,
    topPadding = 124,
    bottomPadding = 112,
  } = input || {};
  const left = corner === 'bottom-left';
  const side = Math.max(0, finite(left ? insets.left : insets.right, 0));
  const bottom = Math.max(0, finite(insets.bottom, 0));
  const width = Math.max(0, finite(viewportWidth, 0));
  const height = Math.max(0, finite(viewportHeight, 0));
  const bird = Math.max(0, finite(birdSize, 0));
  const x = left
    ? horizontalPadding + side + 2
    : width - bird - horizontalPadding - 2 - side;
  const y = height - bird - bottomPadding - bottom;
  return {
    x: Math.round(clamp(x, 0, Math.max(0, width - bird))),
    y: Math.round(clamp(y, Math.min(topPadding, Math.max(0, height - bird)), Math.max(0, height - bird))),
  };
}

/**
 * Extreme safe home corner for mobile viewports (<= 640px), stacked cleanly
 * above the floating WhatsApp control so the bird stays anchored in the active
 * reading-direction corner without overlapping WhatsApp or disappearing.
 * @param {{
 *   corner?: 'bottom-right' | 'bottom-left',
 *   viewportWidth: number,
 *   viewportHeight: number,
 *   birdSize?: number,
 *   insets?: { top?: number, right?: number, bottom?: number, left?: number },
 *   sideInset?: number,
 *   whatsappBottom?: number,
 *   whatsappSize?: number,
 *   stackGap?: number,
 * }} input
 * @returns {{x: number, y: number}}
 */
export function mobileHomeCornerPoint(input) {
  const {
    corner = 'bottom-right',
    viewportWidth = 0,
    viewportHeight = 0,
    birdSize = 76,
    insets = {},
    sideInset,
    whatsappBottom = 16,
    whatsappSize = 48,
    stackGap = 12,
  } = input || {};
  const left = corner === 'bottom-left';
  const width = Math.max(0, finite(viewportWidth, 0));
  const height = Math.max(0, finite(viewportHeight, 0));
  const bird = Math.max(0, finite(birdSize, 0));
  const resolvedSide = Number.isFinite(sideInset)
    ? Math.max(0, sideInset)
    : (width <= 380 ? 12 : 16);
  const safeSide = Math.max(0, finite(left ? insets.left : insets.right, 0));
  const safeBottom = Math.max(0, finite(insets.bottom, 0));
  const bottomOffset = Math.max(whatsappBottom, safeBottom) + whatsappSize + stackGap;
  const x = left
    ? resolvedSide + safeSide
    : width - bird - resolvedSide - safeSide;
  const y = height - bird - bottomOffset;
  return {
    x: Math.round(clamp(x, 0, Math.max(0, width - bird))),
    y: Math.round(clamp(y, 0, Math.max(0, height - bird))),
  };
}

/**
 * Scale a delay by the animation-intensity level without letting it go negative.
 * @param {number} baseMs
 * @param {'calm' | 'normal' | 'lively' | string} level
 * @param {'idle' | 'fun' | 'travel' | 'flight'} kind
 * @returns {number}
 */
export function intensityDelay(baseMs, level, kind = 'idle') {
  const profile = INTENSITY_PROFILES[level] || INTENSITY_PROFILES.normal;
  const base = Number.isFinite(baseMs) ? Math.max(0, baseMs) : 0;
  return Math.round(base * (profile[kind] ?? 1));
}

/**
 * A calm, slightly jittered gap before the next autonomous move. The admin's
 * interval is the centre of the band, never a metronome.
 * @param {number} intervalMs
 * @param {number} randomValue 0 to under 1
 * @returns {number} 4s floor, no artificial ceiling beyond the interval
 */
export function nextMoveDelay(intervalMs, randomValue = 0.5) {
  const base = Math.max(4000, finite(intervalMs, 20000));
  const random = Number.isFinite(randomValue) ? clamp(randomValue, 0, 1) : 0.5;
  return Math.round(base * (0.8 + random * 0.4));
}

/** True when the idle peek delay is still meaningful after intensity scaling. */
export function peekDelayMs(seconds, level) {
  const base = Math.max(5000, finite(seconds, 9) * 1000);
  return Math.max(5000, intensityDelay(base, level, 'idle'));
}

/**
 * The full policy the launcher should obey right now. Keeping this pure means
 * "changing an admin setting reconfigures the bird" is testable without a DOM.
 * @param {Record<string, any>} settings effective mascot settings
 * @param {{
 *   lang?: 'en' | 'ar' | string,
 *   systemReducedMotion?: boolean,
 *   viewportWidth?: number,
 * }} [env]
 */
export function resolveBirdPolicy(settings = {}, env = {}) {
  const { systemReducedMotion = false, viewportWidth = 0, lang = 'en' } = env || {};
  const mobile = viewportWidth > 0 && viewportWidth <= MOBILE_BREAKPOINT;
  const reducedMode = settings.reducedMotion === 'gentle' ? 'gentle' : 'static';
  const staticMode = systemReducedMotion && reducedMode === 'static';
  const gentleMode = systemReducedMotion && reducedMode === 'gentle';
  const intensity = INTENSITY_PROFILES[settings.animationIntensity] ? settings.animationIntensity : 'normal';
  const mobileAllowed = !mobile || settings.mobileMovement !== false;
  return {
    corner: homeCornerFor(lang === 'ar' ? 'rtl' : 'ltr'),
    defaultCorner: settings.defaultCorner !== false,
    drag: settings.dragEnabled !== false,
    doubleTap: settings.doubleTapReturn !== false,
    autonomous: settings.autonomous !== false && mobileAllowed && !staticMode,
    mobile: mobile,
    mobileAllowed: mobileAllowed,
    travel: !staticMode && !gentleMode && settings.autonomous !== false && mobileAllowed,
    idle: !staticMode,
    staticMode: staticMode,
    gentleMode: gentleMode,
    bubbles: settings.bubbles !== false,
    rewards: settings.rewardAnimations !== false,
    intensity: intensity,
    manualHoldMs: Math.max(10000, finite(settings.manualHoldSeconds, 60) * 1000),
    homeHoldMs: Math.max(5000, finite(settings.doubleTapHoldSeconds, 30) * 1000),
    moveIntervalMs: Math.max(10000, finite(settings.moveIntervalSeconds, 20) * 1000),
    dwellMs: Math.max(1000, finite(settings.dwellSeconds, 2.6) * 1000),
    slideMs: Math.max(400, finite(settings.slideSeconds, 1.5) * 1000),
  };
}

/**
 * Why the bird may not start a new autonomous move, in priority order. `null`
 * means it is free to explore.
 * @param {{
 *   now?: number,
 *   hidden?: boolean,
 *   chatOpen?: boolean,
 *   dragging?: boolean,
 *   manualHoldUntil?: number,
 *   homeHoldUntil?: number,
 *   checkout?: boolean,
 *   dialog?: boolean,
 *   formFocused?: boolean,
 *   autonomous?: boolean,
 *   mobile?: boolean,
 *   mobileMovement?: boolean,
 *   staticMode?: boolean,
 * }} [state]
 * @returns {string | null}
 */
export function birdBlockedReason(state = {}) {
  const {
    now = 0,
    hidden = false,
    chatOpen = false,
    dragging = false,
    manualHoldUntil = 0,
    homeHoldUntil = 0,
    checkout = false,
    dialog = false,
    formFocused = false,
    autonomous = true,
    mobile = false,
    mobileMovement = true,
    staticMode = false,
  } = state || {};
  if (hidden) return 'hidden';
  if (chatOpen) return 'chat';
  if (dragging) return 'dragging';
  if (staticMode) return 'reduced-motion';
  if (now < homeHoldUntil) return 'home-hold';
  if (now < manualHoldUntil) return 'manual-hold';
  if (checkout) return 'checkout';
  if (dialog) return 'dialog';
  if (formFocused) return 'form-focus';
  if (!autonomous) return 'autonomous-off';
  if (mobile && !mobileMovement) return 'mobile-off';
  return null;
}

/** Mobile breakpoint used by both CSS and the movement policy. */
export function isMobileViewport(width) {
  return Number.isFinite(width) && width <= MOBILE_BREAKPOINT;
}

/**
 * Two taps count as a deliberate double-tap only when they land inside the
 * window; a jittering finger is still a single tap.
 * @param {number} previousAt
 * @param {number} nextAt
 * @param {number} [windowMs]
 */
export function isDoubleTap(previousAt, nextAt, windowMs = DOUBLE_TAP_WINDOW_MS) {
  if (!Number.isFinite(previousAt) || !Number.isFinite(nextAt)) return false;
  const gap = nextAt - previousAt;
  return gap >= 0 && gap <= Math.max(0, windowMs);
}

/** A pointer that moved past the threshold is a drag, not a click. */
export function pointerGesture(dx, dy, threshold = DRAG_THRESHOLD_PX) {
  const distance = Math.hypot(finite(dx, 0), finite(dy, 0));
  return distance >= Math.max(1, threshold) ? 'drag' : 'tap';
}

/** When a manual pin or a home hold ends. */
export function holdUntil(now, seconds) {
  return finite(now, 0) + Math.max(0, finite(seconds, 0)) * 1000;
}

/** Remaining whole seconds on a hold, for admin/debug surfaces. */
export function holdRemaining(until, now) {
  if (!Number.isFinite(until) || !Number.isFinite(now)) return 0;
  return Math.max(0, Math.ceil((until - now) / 1000));
}
