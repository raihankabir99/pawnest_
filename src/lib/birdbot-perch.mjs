/**
 * Pixel-exact perch placement for the 3D bird above the floating WhatsApp
 * button. The launcher canvas is square and contains transparent padding
 * around the model, so placement is computed from the projected visual
 * silhouette (normalised 0..1 fractions of the canvas) instead of the canvas
 * box. The fractions are measured from the real GLB at load time; the
 * defaults below match the resting Idle/FoldedIdle silhouette of
 * birdbot-folded-glide-realistic.glb with the shipped camera.
 */

const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** @typedef {{ left: number, right: number, top: number, bottom: number, centerX: number, feetInset: number }} BirdVisualAnchor */
/** @typedef {{ left: number, top: number, width: number, height: number }} BirdWhatsAppRect */

/**
 * Visible resting silhouette of the bird in a square canvas, as fractions from
 * the top-left corner. `feetInset` is the transparent strip between the
 * lowest visible foot and the canvas bottom.
 * @type {Readonly<BirdVisualAnchor>}
 */
export const DEFAULT_BIRD_VISUAL_ANCHOR = Object.freeze({
  left: 0.276685,
  right: 0.743104,
  top: 0.169105,
  bottom: 0.888468,
  centerX: 0.5098945,
  feetInset: 0.111532,
});

/**
 * Convert projected NDC bounds of the model silhouette into canvas fractions.
 * @param {{ minX: number, maxX: number, minY: number, maxY: number }} ndc
 * @returns {BirdVisualAnchor}
 */
export function visualAnchorFromNdc(ndc) {
  const minX = finite(ndc?.minX, DEFAULT_BIRD_VISUAL_ANCHOR.left * 2 - 1);
  const maxX = finite(ndc?.maxX, DEFAULT_BIRD_VISUAL_ANCHOR.right * 2 - 1);
  const minY = finite(ndc?.minY, 1 - DEFAULT_BIRD_VISUAL_ANCHOR.bottom * 2);
  const maxY = finite(ndc?.maxY, 1 - DEFAULT_BIRD_VISUAL_ANCHOR.top * 2);
  const left = (minX + 1) / 2;
  const right = (maxX + 1) / 2;
  const top = (1 - maxY) / 2;
  const bottom = (1 - minY) / 2;
  return {
    left,
    right,
    top,
    bottom,
    centerX: (left + right) / 2,
    feetInset: 1 - bottom,
  };
}

/**
 * Screen-space rectangle of the visible bird silhouette for a launcher point.
 * @param {{ x: number, y: number }} point top-left of the launcher canvas
 * @param {number} birdSize square canvas size in pixels
 * @param {BirdVisualAnchor} [visual]
 */
export function birdVisualRect(point, birdSize, visual = DEFAULT_BIRD_VISUAL_ANCHOR) {
  const x = finite(point?.x, 0);
  const y = finite(point?.y, 0);
  const size = Math.max(0, finite(birdSize, 0));
  const anchor = visual ?? DEFAULT_BIRD_VISUAL_ANCHOR;
  const left = x + anchor.left * size;
  const right = x + anchor.right * size;
  const top = y + anchor.top * size;
  const bottom = y + anchor.bottom * size;
  return {
    left,
    right,
    top,
    bottom,
    width: right - left,
    height: bottom - top,
    centerX: (left + right) / 2,
  };
}

/**
 * Launcher point that perches the visible bird directly on top of the floating
 * WhatsApp button: centred on the button, feet touching its upper edge.
 *
 * When `whatsappRect` is supplied (the live button rectangle), it wins and
 * carries the real RTL, safe-area and responsive placement. The corner and
 * inset fallback matches VisitBar's CSS (`end-4`, `bottom-[max(1rem,env(...))]`,
 * 48px circle) for first paint before measurement.
 *
 * @param {{
 *   corner?: 'bottom-right' | 'bottom-left',
 *   viewportWidth?: number,
 *   viewportHeight?: number,
 *   birdSize?: number,
 *   insets?: { top?: number, right?: number, bottom?: number, left?: number },
 *   visual?: BirdVisualAnchor,
 *   whatsappRect?: BirdWhatsAppRect | null,
 *   whatsappSize?: number,
 *   whatsappInset?: number,
 *   whatsappBottom?: number,
 *   touchOverlap?: number,
 * }} [input]
 * @returns {{ x: number, y: number }}
 */
export function perchedHomePoint(input = {}) {
  const {
    corner = 'bottom-right',
    viewportWidth = 0,
    viewportHeight = 0,
    birdSize = 84,
    insets = {},
    visual = DEFAULT_BIRD_VISUAL_ANCHOR,
    whatsappRect,
    whatsappSize = 48,
    whatsappInset = 16,
    whatsappBottom = 16,
    touchOverlap = 1,
  } = input || {};
  const width = Math.max(0, finite(viewportWidth, 0));
  const height = Math.max(0, finite(viewportHeight, 0));
  const bird = Math.max(1, finite(birdSize, 84));
  const anchor = visual && Number.isFinite(visual.bottom) ? visual : DEFAULT_BIRD_VISUAL_ANCHOR;
  const hasRect = whatsappRect
    && Number.isFinite(whatsappRect.left)
    && Number.isFinite(whatsappRect.top)
    && Number.isFinite(whatsappRect.width)
    && Number.isFinite(whatsappRect.height)
    && whatsappRect.width > 0
    && whatsappRect.height > 0;
  let waLeft;
  let waTop;
  let waWidth;
  if (hasRect) {
    ({ left: waLeft, top: waTop, width: waWidth } = whatsappRect);
  } else {
    const waSize = Math.max(1, finite(whatsappSize, 48));
    const sideInset = Math.max(0, finite(whatsappInset, 16));
    const bottomInset = Math.max(sideInset, finite(whatsappBottom, 16), Math.max(0, finite(insets?.bottom, 0)));
    waWidth = waSize;
    waTop = height - bottomInset - waSize;
    waLeft = corner === 'bottom-left' ? sideInset : width - sideInset - waSize;
  }
  const waCenterX = waLeft + waWidth / 2;
  // Keep the visible silhouette inside the viewport even on very narrow edges.
  const minX = -anchor.left * bird;
  const maxX = width - anchor.right * bird;
  let x = waCenterX - anchor.centerX * bird;
  if (maxX >= minX) x = clamp(x, minX, maxX);
  // Feet meet the button's upper edge (one pixel of contact overlap removes any
  // sub-pixel light line without covering the WhatsApp icon).
  let y = waTop + finite(touchOverlap, 1) - anchor.bottom * bird;
  y = clamp(y, 0, Math.max(0, height - bird));
  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
  };
}
