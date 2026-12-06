export interface BirdPoint { x: number; y: number; }
export function clampBirdPoint(
  point: BirdPoint,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
  horizontalPadding?: number,
  topPadding?: number,
  bottomPadding?: number,
): BirdPoint;
export function chooseIdleGesture(randomValue: number): 'Blink' | 'LookAround';
export function getBirdFacingYaw(direction: number, gazeX?: number): number;
export type BirdCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type BirdVerticalDirection = 'up' | 'down';
export interface BirdObstacleRect { left: number; top: number; right: number; bottom: number; }
export function getBirdCornerPoint(
  corner: BirdCorner,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
  horizontalPadding?: number,
  topPadding?: number,
  bottomPadding?: number,
): BirdPoint;
export function getBirdVerticalGlideTarget(
  point: BirdPoint,
  direction: BirdVerticalDirection,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
  drift?: number,
  horizontalPadding?: number,
  topPadding?: number,
  bottomPadding?: number,
): BirdPoint;
export function getBirdSafeArcControl(
  from: BirdPoint,
  to: BirdPoint,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
  side?: number,
  horizontalPadding?: number,
  topPadding?: number,
  bottomPadding?: number,
): BirdPoint;
export function isBirdPointClear(point: BirdPoint, birdSize: number, obstacles: BirdObstacleRect[], clearance?: number): boolean;
export function isBirdPathClear(from: BirdPoint, to: BirdPoint, control: BirdPoint, birdSize: number, obstacles: BirdObstacleRect[], clearance?: number): boolean;
