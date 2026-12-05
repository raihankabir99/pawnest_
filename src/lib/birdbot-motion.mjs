export interface BirdPoint { x: number; y: number; }

/** Keep the complete fixed-size bird inside the visible viewport. */
export function clampBirdPoint(
  point: BirdPoint,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
  horizontalPadding = 10,
  topPadding = 70,
  bottomPadding = 88,
): BirdPoint {
  const maxX = Math.max(horizontalPadding, viewportWidth - birdSize - horizontalPadding);
  const maxY = Math.max(topPadding, viewportHeight - birdSize - bottomPadding);
  return {
    x: Math.min(maxX, Math.max(horizontalPadding, point.x)),
    y: Math.min(maxY, Math.max(topPadding, point.y)),
  };
}
