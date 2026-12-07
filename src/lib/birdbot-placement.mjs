/**
 * Screen-space placement heuristics for the BirdBot launcher.
 *
 * These rules used to live inside the roaming effect, where every tweak had to
 * be re-checked by hand in a browser. They are pure functions over measured
 * rectangles and viewport numbers, so the dense-page guarantees from the brief
 * (never park on a control, never park on a product card, always prefer home)
 * stay covered by `node --test`.
 */

import { clampBirdPoint } from './birdbot-motion.mjs';

/** @typedef {{ left: number, top: number, right: number, bottom: number }} BirdObstacleRect */
/** @typedef {{ x: number, y: number }} BirdPoint */
/** @typedef {{ horizontal: number, top: number, bottom: number }} BirdMargins */

/**
 * How much of the shell each obstacle class blocks at a landing. Controls are
 * the things a visitor presses, so the bird keeps a wider berth; content is
 * only something it must not stand on.
 */
export const LANDING_CLEARANCE = Object.freeze({ control: 12, content: 6 });

/**
 * The grid search is a coarse fallback on a page with no tidy perch, so it uses
 * slightly tighter margins than a deliberate landing check.
 */
export const GRID_CLEARANCE = Object.freeze({ control: 8, content: 2 });

/**
 * A few pixels of the shell's transparent padding may graze a card on a narrow
 * screen; that is invisible. Deeper than this and the bird has to move.
 */
export const PERCH_GRACE_PX = 18;

/** Why a bubble may or may not replace the one currently on screen. */
export const BUBBLE_RANK = Object.freeze({ chatter: 1, greeting: 2 });

const DEFAULT_MARGINS = Object.freeze({ horizontal: 16, top: 124, bottom: 108 });

function finite(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Whether the bird box at `point` touches any obstacle. This is the negation of
 * the motion library's `isBirdPointClear`, kept here so obstacles can also be
 * counted for the grid fallback.
 * @param {BirdPoint} point top-left of the bird box
 * @param {number} birdSize
 * @param {BirdObstacleRect[]} rects
 * @param {number} [margin]
 * @returns {boolean}
 */
export function rectsOverlap(point, birdSize, rects, margin = 0) {
  if (!Array.isArray(rects) || rects.length === 0) return false;
  const bird = finite(birdSize, 0);
  const pad = finite(margin, 0);
  const x = finite(point?.x, 0);
  const y = finite(point?.y, 0);
  return rects.some((rect) => (
    x + bird > rect.left - pad
    && x < rect.right + pad
    && y + bird > rect.top - pad
    && y < rect.bottom + pad
  ));
}

/** How many obstacle rectangles the bird box touches. */
function countOverlaps(point, birdSize, rects, margin) {
  if (!Array.isArray(rects) || rects.length === 0) return 0;
  const bird = finite(birdSize, 0);
  const pad = finite(margin, 0);
  const x = finite(point?.x, 0);
  const y = finite(point?.y, 0);
  let count = 0;
  for (const rect of rects) {
    if (x + bird > rect.left - pad && x < rect.right + pad
      && y + bird > rect.top - pad && y < rect.bottom + pad) count += 1;
  }
  return count;
}

/**
 * A point is a legal landing when nothing pressed or read sits there.
 * @param {BirdPoint} point
 * @param {number} birdSize
 * @param {BirdObstacleRect[]} [controlRects]
 * @param {BirdObstacleRect[]} [contentRects]
 * @returns {boolean}
 */
export function isLandingClear(point, birdSize, controlRects = [], contentRects = []) {
  return !rectsOverlap(point, birdSize, controlRects, LANDING_CLEARANCE.control)
    && !rectsOverlap(point, birdSize, contentRects, LANDING_CLEARANCE.content);
}

/**
 * A resting perch may graze the shell's transparent padding, but it still may
 * not sit on a control or genuinely cover content. The inner box is shrunk by
 * the grace band, then checked with the normal rules.
 * @param {BirdPoint} point
 * @param {number} birdSize
 * @param {BirdObstacleRect[]} [controlRects]
 * @param {BirdObstacleRect[]} [contentRects]
 * @returns {boolean}
 */
export function isTolerablePerch(point, birdSize, controlRects = [], contentRects = []) {
  const bird = Math.max(24, finite(birdSize, 0) - PERCH_GRACE_PX);
  return !rectsOverlap(point, bird, controlRects, 2)
    && !rectsOverlap(point, bird, contentRects, 0);
}

/**
 * Closest genuinely clear point on a coarse grid. This is the fallback that
 * keeps a dense page usable: if every tidy offset is occupied, the bird still
 * finds an empty gutter instead of freezing on top of a product card.
 *
 * When the page is packed edge to edge no point is truly free, so a second pass
 * keeps the spot that covers the least. Controls are weighted far above
 * content, so the bird never parks on a button even then.
 * @param {BirdPoint} requested where the bird would like to be
 * @param {{
 *   viewportWidth?: number,
 *   viewportHeight?: number,
 *   birdSize?: number,
 *   margins?: BirdMargins,
 *   controlRects?: BirdObstacleRect[],
 *   contentRects?: BirdObstacleRect[],
 *   verticalWeight?: number,
 *   step?: number,
 * }} [options]
 * @returns {BirdPoint | null}
 */
export function nearestClearPoint(requested, options = {}) {
  const {
    viewportWidth = 0,
    viewportHeight = 0,
    birdSize = 0,
    margins = DEFAULT_MARGINS,
    controlRects = [],
    contentRects = [],
    verticalWeight = 2.5,
    step: requestedStep,
  } = options || {};
  const bird = Math.max(0, finite(birdSize, 0));
  const width = Math.max(0, finite(viewportWidth, 0));
  const height = Math.max(0, finite(viewportHeight, 0));
  const inset = margins || DEFAULT_MARGINS;
  const horizontal = Math.max(0, finite(inset.horizontal, DEFAULT_MARGINS.horizontal));
  const top = Math.max(0, finite(inset.top, DEFAULT_MARGINS.top));
  const bottom = Math.max(0, finite(inset.bottom, DEFAULT_MARGINS.bottom));
  const weight = Math.max(1, finite(verticalWeight, 2.5));
  // A caller checking a dense layout can ask for a finer lattice; the default
  // stays coarse so roaming picks tidy perches rather than pixel-hunting.
  const step = Math.max(4, finite(requestedStep, Math.max(44, bird * 0.8)));
  const maxX = width - bird - horizontal;
  const maxY = height - bird - bottom;
  const targetX = finite(requested?.x, horizontal);
  const targetY = finite(requested?.y, top);
  let best = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let fallback = null;
  let fallbackScore = Number.POSITIVE_INFINITY;

  for (let gy = top; gy <= maxY; gy += step) {
    for (let gx = horizontal; gx <= maxX; gx += step) {
      const point = { x: gx, y: gy };
      const controlsHit = countOverlaps(point, bird, controlRects, GRID_CLEARANCE.control);
      const contentHit = countOverlaps(point, bird, contentRects, GRID_CLEARANCE.content);
      // Weight vertical drift: a clear spot along the bottom edge is a much
      // better home than an empty hole halfway up the page.
      const distance = Math.hypot(gx - targetX, (gy - targetY) * weight);
      if (controlsHit === 0 && contentHit === 0) {
        if (distance < bestDistance) {
          bestDistance = distance;
          best = point;
        }
        continue;
      }
      const score = controlsHit * 1000 + contentHit * 20 + distance;
      if (score < fallbackScore) {
        fallbackScore = score;
        fallback = point;
      }
    }
  }

  return best ?? fallback;
}

/**
 * The home corner, or the closest free spot along the right edge and then the
 * bottom edge of it. Home should always read as "bottom-right", so the search
 * never wanders into the middle of the catalogue; if the page is packed solid,
 * the corner itself is the documented fallback.
 * @param {{
 *   viewportWidth?: number,
 *   viewportHeight?: number,
 *   birdSize?: number,
 *   margins?: BirdMargins,
 *   controlRects?: BirdObstacleRect[],
 *   contentRects?: BirdObstacleRect[],
 *   corner?: 'bottom-right' | 'bottom-left',
 *   insets?: { top?: number, right?: number, bottom?: number, left?: number },
 *   preferred?: BirdPoint[],
 * }} [options]
 * @returns {BirdPoint}
 */
export function homePoint(options = {}) {
  const {
    viewportWidth = 0,
    viewportHeight = 0,
    birdSize = 0,
    margins = DEFAULT_MARGINS,
    controlRects = [],
    contentRects = [],
    corner: preferredCorner = 'bottom-right',
    insets = {},
    preferred = [],
  } = options || {};
  const bird = Math.max(0, finite(birdSize, 0));
  const width = Math.max(0, finite(viewportWidth, 0));
  const height = Math.max(0, finite(viewportHeight, 0));
  const inset = margins || DEFAULT_MARGINS;
  const horizontal = Math.max(0, finite(inset.horizontal, DEFAULT_MARGINS.horizontal));
  const top = Math.max(0, finite(inset.top, DEFAULT_MARGINS.top));
  const bottom = Math.max(0, finite(inset.bottom, DEFAULT_MARGINS.bottom));
  const left = preferredCorner === 'bottom-left';
  const sideInset = Math.max(0, finite(left ? insets.left : insets.right, 0));
  const bottomInset = Math.max(0, finite(insets.bottom, 0));
  const corner = clampBirdPoint(
    {
      x: left ? horizontal + sideInset + 2 : width - bird - 18 - sideInset,
      y: height - bird - 112 - bottomInset,
    },
    width,
    height,
    bird,
  );
  const clear = (point) => isLandingClear(point, bird, controlRects, contentRects);
  if (Array.isArray(preferred)) {
    for (const candidate of preferred) {
      if (!candidate || !Number.isFinite(candidate.x) || !Number.isFinite(candidate.y)) continue;
      const point = clampBirdPoint(candidate, width, height, bird, horizontal, top, bottom);
      if (clear(point)) return point;
    }
  }
  if (clear(corner)) return corner;
  const step = Math.max(36, bird * 0.6);
  for (let y = corner.y - step; y >= top; y -= step) {
    const point = { x: corner.x, y };
    if (clear(point)) return point;
  }
  const minX = horizontal;
  const maxX = Math.max(minX, width - bird - horizontal);
  for (let x = left ? corner.x + step : corner.x - step; left ? x <= maxX : x >= minX; x += left ? step : -step) {
    const point = { x, y: corner.y };
    if (clear(point)) return point;
  }
  return corner;
}

/**
 * Candidate resting points inside page-declared perch areas
 * (`data-birdbot-perch`). A perch smaller than the bird is ignored: it is a
 * hint, not a promise that the shell fits there.
 * @param {BirdObstacleRect[]} rects
 * @param {number} birdSize
 * @param {'bottom-right' | 'bottom-left'} [corner]
 * @param {number} [inset]
 * @returns {BirdPoint[]}
 */
export function perchPointsFrom(rects, birdSize, corner = 'bottom-right', inset = 10) {
  const bird = Math.max(0, finite(birdSize, 0));
  const pad = Math.max(0, finite(inset, 10));
  const left = corner === 'bottom-left';
  const points = [];
  for (const rect of Array.isArray(rects) ? rects : []) {
    if (!rect) continue;
    if (rect.right - rect.left < bird || rect.bottom - rect.top < bird) continue;
    points.push({
      x: left ? rect.left + pad : rect.right - bird - pad,
      y: rect.bottom - bird - pad,
    });
  }
  return points;
}

/**
 * Poses the shell may rest in, largest first. A dense product grid can leave no
 * gap wide enough for the full 96px bird, but a smaller folded pose still fits
 * most gutters without hiding a card.
 */
export const PERCH_SCALES = Object.freeze([1, 0.85, 0.72, 0.6, 0.5]);

/**
 * Choose where and how large the bird should rest.
 *
 * Order of preference: the full-size home perch, then the same home perch in
 * each smaller pose, then any genuinely clear spot found on a fine lattice.
 * Only when the page is packed solid at every size does it return `hidden`:
 * the caller must not draw the bird at all. An overlapping resting spot is
 * never returned, not even at the smallest pose.
 * @param {{
 *   viewportWidth?: number,
 *   viewportHeight?: number,
 *   birdSize?: number,
 *   margins?: BirdMargins,
 *   controlRects?: BirdObstacleRect[],
 *   contentRects?: BirdObstacleRect[],
 *   scales?: number[],
 *   corner?: 'bottom-right' | 'bottom-left',
 *   insets?: { top?: number, right?: number, bottom?: number, left?: number },
 *   preferred?: BirdPoint[],
 * }} [options]
 * @returns {{ point: BirdPoint, scale: number, birdSize: number, hidden: boolean }}
 */
export function findPerch(options = {}) {
  const {
    birdSize = 0,
    controlRects = [],
    contentRects = [],
    scales = PERCH_SCALES,
  } = options || {};
  const base = Math.max(1, finite(birdSize, 0));
  const poses = Array.isArray(scales) && scales.length ? scales : PERCH_SCALES;
  let fallback = null;

  for (const scale of poses) {
    const size = Math.max(1, Math.round(base * scale));
    const point = homePoint({ ...options, birdSize: size });
    const pose = { point, scale, birdSize: size, hidden: false };
    if (isLandingClear(point, size, controlRects, contentRects)) return pose;
    if (!fallback || size < fallback.birdSize) fallback = pose;
  }

  // The home edges are all taken, so look anywhere on a lattice fine enough to
  // find narrow gutters between cards. This is a one-off layout search, never
  // part of the animation loop.
  for (const scale of poses) {
    const size = Math.max(1, Math.round(base * scale));
    const home = homePoint({ ...options, birdSize: size });
    const point = nearestClearPoint(home, {
      ...options,
      birdSize: size,
      step: Math.max(8, Math.round(size * 0.2)),
    });
    if (point && isLandingClear(point, size, controlRects, contentRects)) {
      return { point, scale, birdSize: size, hidden: false };
    }
  }

  // No pose fits anywhere legal. The caller hides the bird rather than letting
  // it rest on (or graze) a product card: the brief forbids an overlapping
  // perch even as a last resort. The point is only a fallback for geometry
  // bookkeeping while hidden.
  return { ...fallback, hidden: true };
}

/**
 * Sizes the chat chip may adopt while the bird is hidden, largest first. The
 * bird is the launcher, so hiding it must not strand the chat: a much smaller
 * chip can sit in a gutter that no bird pose fits. It still obeys the standing
 * rule that a product card or a control is never covered.
 */
export const MINI_LAUNCHER_SIZES = Object.freeze([40, 32, 28]);

/**
 * Where the hidden-state chat chip parks. It is placed by the same rules as the
 * bird (home corner, then the home edges, then a fine lattice), but at its own
 * small footprints, shrinking pose by pose before it gives up.
 * @param {{
 *   viewportWidth?: number,
 *   viewportHeight?: number,
 *   margins?: BirdMargins,
 *   controlRects?: BirdObstacleRect[],
 *   contentRects?: BirdObstacleRect[],
 *   sizes?: number[],
 *   corner?: 'bottom-right' | 'bottom-left',
 *   insets?: { top?: number, right?: number, bottom?: number, left?: number },
 * }} [options]
 * @returns {{ point: BirdPoint, size: number } | null} null when the page has no
 *   legal pixel at all, in which case the caller must keep the control out of
 *   the way (a keyboard-revealed dock) rather than cover content.
 */
export function findMiniLauncher(options = {}) {
  const {
    viewportWidth = 0,
    viewportHeight = 0,
    margins = DEFAULT_MARGINS,
    controlRects = [],
    contentRects = [],
    sizes = MINI_LAUNCHER_SIZES,
  } = options || {};
  const poses = Array.isArray(sizes) && sizes.length ? sizes : MINI_LAUNCHER_SIZES;
  const width = Math.max(0, finite(viewportWidth, 0));
  const height = Math.max(0, finite(viewportHeight, 0));
  const inset = margins || DEFAULT_MARGINS;
  const horizontal = Math.max(0, finite(inset.horizontal, DEFAULT_MARGINS.horizontal));
  const top = Math.max(0, finite(inset.top, DEFAULT_MARGINS.top));
  const bottom = Math.max(0, finite(inset.bottom, DEFAULT_MARGINS.bottom));

  for (const requested of poses) {
    const size = Math.max(20, Math.round(finite(requested, MINI_LAUNCHER_SIZES[0])));
    const maxX = Math.max(horizontal, width - size - horizontal);
    const maxY = Math.max(top, height - size - bottom);
    const clampX = (value) => Math.min(Math.max(Math.round(finite(value, horizontal)), horizontal), maxX);
    const clampY = (value) => Math.min(Math.max(Math.round(finite(value, top)), top), maxY);
    // The corner and the home edges first: a chip by the edge reads as a
    // control, not as something floating in the middle of the catalogue.
    const homeCorner = homePoint({ ...options, birdSize: size });
    const home = { x: clampX(homeCorner.x), y: clampY(homeCorner.y) };
    if (isLandingClear(home, size, controlRects, contentRects)) return { point: home, size };

    // A legal seam is bounded by the edges of whatever is already there, so the
    // candidate list is built from those edges: a few hundred checks find a
    // 40px gap between two cards that a coarse lattice steps straight over,
    // without the cost of hunting every pixel on a packed catalogue.
    const xs = new Set([horizontal, maxX, clampX(home.x)]);
    const ys = new Set([top, maxY, clampY(home.y)]);
    for (const rect of controlRects) {
      xs.add(rect.left - size - LANDING_CLEARANCE.control);
      xs.add(rect.right + LANDING_CLEARANCE.control);
      ys.add(rect.top - size - LANDING_CLEARANCE.control);
      ys.add(rect.bottom + LANDING_CLEARANCE.control);
    }
    for (const rect of contentRects) {
      xs.add(rect.left - size - LANDING_CLEARANCE.content);
      xs.add(rect.right + LANDING_CLEARANCE.content);
      ys.add(rect.top - size - LANDING_CLEARANCE.content);
      ys.add(rect.bottom + LANDING_CLEARANCE.content);
    }
    const candidates = [{ x: clampX(home.x), y: clampY(home.y) }];
    for (const x of xs) {
      candidates.push({ x: clampX(x), y: clampY(home.y) });
      candidates.push({ x: clampX(x), y: top }, { x: clampX(x), y: maxY });
    }
    for (const y of ys) {
      candidates.push({ x: clampX(home.x), y: clampY(y) });
      candidates.push({ x: horizontal, y: clampY(y) }, { x: maxX, y: clampY(y) });
    }
    let best = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const point of candidates) {
      if (!isLandingClear(point, size, controlRects, contentRects)) continue;
      const distance = Math.hypot(point.x - home.x, (point.y - home.y) * 2.5);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = point;
      }
    }
    if (best) return { point: best, size };
  }
  return null;
}

/**
 * A friendly farewell should never wipe out a reward message mid-sentence, so
 * bubbles carry a rank and a deadline: chatter defers to anything meaningful,
 * an equal or stronger line replaces it, and an expired bubble is replaceable
 * by any rank.
 * @param {{ now?: number, until?: number, rank?: number, currentRank?: number }} [input]
 * @returns {boolean} true when the new bubble may replace the current one
 */
export function shouldReplaceBubble(input = {}) {
  const {
    now = 0,
    until = 0,
    rank = BUBBLE_RANK.chatter,
    currentRank = 0,
  } = input || {};
  return !(now < until && rank < currentRank);
}
