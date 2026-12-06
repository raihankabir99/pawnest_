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
