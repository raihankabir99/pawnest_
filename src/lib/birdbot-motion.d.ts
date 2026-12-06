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
export const BIRD_CLIPS: readonly string[];
export const ANIMATION_PRIORITY: Readonly<Record<string, number>>;
export function resolveAnimation(
  candidates: Array<string | null | undefined>,
  fallback?: string,
): string;
export function nextIdleDelay(randomValue: number): number;
export function directionFromDelta(
  dx: number,
  previousDirection?: number,
  threshold?: number,
): 1 | -1;
export function normalizeRoutePath(pathname: unknown): string;
export function shouldGreetRoute(input?: {
  pathname?: unknown;
  greetedRoutes?: Iterable<string> | null;
  now?: number;
  lastGreetedAt?: number;
  cooldownMs?: number;
  blocked?: boolean;
}): boolean;
export function hopInterval(randomValue: number): number;
export function flightTakeoffMs(randomValue: number): number;
export function landingSettleMs(randomValue: number): number;
export function flightDuration(
  distance: number,
  preferred?: number,
  randomValue?: number,
): number;
export function shouldSamplePointer(
  now: number,
  lastSampleAt: number,
  minIntervalMs?: number,
): boolean;
export function bubbleClip(flying: boolean, takingOff: boolean): 'Talk' | null;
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
