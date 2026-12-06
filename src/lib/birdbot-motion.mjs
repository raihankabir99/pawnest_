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
