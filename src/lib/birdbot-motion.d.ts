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
export const CLIP_PLAYBACK: Readonly<Record<string, { loop: 'once' | 'repeat'; repeats?: number }>>;
export const LOOPING_CLIPS: readonly string[];
export const CLIP_TRIGGERS: Readonly<Record<string, string>>;
export const GESTURE_COOLDOWN_MS: Readonly<Record<string, number>>;
export function resolveAnimation(
  candidates: Array<string | null | undefined>,
  fallback?: string,
): string;
export function resolveBirdAnimation(state?: {
  takingOff?: boolean;
  flying?: boolean;
  flightClip?: string | null;
  requested?: string | null;
  chat?: string | null;
  rest?: string;
}): string;
export function shouldAnimateBird(state?: {
  reducedMotion?: boolean;
  disposed?: boolean;
  hidden?: boolean;
}): boolean;
export function canPlayGesture(
  name: string,
  now: number,
  lastPlayedAt: number,
  cooldowns?: Readonly<Record<string, number>>,
): boolean;
export function restClipFor(input?: { quietMs?: number; landed?: boolean }): 'Idle' | 'FoldedIdle';
export function restAfterClip(completedClip: string, rest?: string): 'Idle' | 'FoldedIdle';
export function cornerFromPoint(
  point: BirdPoint,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
): BirdCorner;
export function glideClipForCorner(corner: BirdCorner | string): string;
export function glideClipForVertical(direction: BirdVerticalDirection | string): 'GlideUp' | 'GlideDown';
export function flapBurstMs(flightMs: number): number;
export function clipTimeScale(clipMs: number, travelMs: number): number;
export function shouldWalkTo(distance: number, randomValue: number): boolean;
export function walkDuration(distance: number): number;
export function chooseHoverClip(randomValue: number): 'Surprised' | 'LookAround';
export function chooseChatCloseReaction(randomValue: number): 'Dance' | 'Happy' | 'Idle';
export function chooseFunGesture(randomValue: number): 'Peck' | 'TailWag' | 'LookAround' | null;
export function nextFunDelay(randomValue: number): number;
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

export interface BirdZoneBounds { minX: number; maxX: number; minY: number; maxY: number; }
export function cornerZoneBounds(
  corner: BirdCorner | string,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
  margins?: { horizontal?: number; top?: number; bottom?: number },
  zoneSize?: number,
): BirdZoneBounds;
export function clampToCornerZone(
  point: BirdPoint,
  corner: BirdCorner | string,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
  margins?: { horizontal?: number; top?: number; bottom?: number },
  zoneSize?: number,
): BirdPoint;
export function isInCornerZone(
  point: BirdPoint,
  corner: BirdCorner | string,
  viewportWidth: number,
  viewportHeight: number,
  birdSize: number,
  margins?: { horizontal?: number; top?: number; bottom?: number },
  zoneSize?: number,
): boolean;
