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
