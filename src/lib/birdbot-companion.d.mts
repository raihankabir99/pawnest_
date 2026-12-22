export type ReducedMotionMode = 'static' | 'gentle';
export type AnimationIntensity = 'calm' | 'normal' | 'lively';
export type HomeCorner = 'bottom-right' | 'bottom-left';

export const COMPANION_DEFAULTS: Readonly<Record<string, boolean | number | string>>;
export const COMPANION_BOUNDS: Readonly<Record<string, readonly [number, number]>>;
export const COMPANION_ENUMS: Readonly<Record<string, readonly string[]>>;
export const MOBILE_BREAKPOINT: number;
export const DOUBLE_TAP_WINDOW_MS: number;
export const DRAG_THRESHOLD_PX: number;
export const INTENSITY_PROFILES: Readonly<
  Record<string, Readonly<{ idle: number; fun: number; travel: number; flight: number }>>
>;

export function sanitiseCompanionSettings(input: unknown): Record<string, boolean | number | string>;
export function homeCornerFor(dir?: string): HomeCorner;
export function homePointForCorner(input: {
  corner?: HomeCorner;
  viewportWidth?: number;
  viewportHeight?: number;
  birdSize?: number;
  insets?: { top?: number; right?: number; bottom?: number; left?: number };
  horizontalPadding?: number;
  topPadding?: number;
  bottomPadding?: number;
}): { x: number; y: number };

export function mobileHomeCornerPoint(input: {
  corner?: HomeCorner;
  viewportWidth: number;
  viewportHeight: number;
  birdSize?: number;
  insets?: { top?: number; right?: number; bottom?: number; left?: number };
  sideInset?: number;
  whatsappBottom?: number;
  whatsappSize?: number;
  touchOverlap?: number;
  visual?: import('./birdbot-perch.mjs').BirdVisualAnchor;
  whatsappRect?: import('./birdbot-perch.mjs').BirdWhatsAppRect | null;
}): { x: number; y: number };

export function intensityDelay(
  baseMs: number,
  level: AnimationIntensity | string,
  kind?: 'idle' | 'fun' | 'travel' | 'flight',
): number;

export function nextMoveDelay(intervalMs: number, randomValue?: number): number;
export function peekDelayMs(seconds: number, level: AnimationIntensity | string): number;

export interface BirdPolicy {
  corner: HomeCorner;
  defaultCorner: boolean;
  drag: boolean;
  doubleTap: boolean;
  autonomous: boolean;
  mobile: boolean;
  mobileAllowed: boolean;
  travel: boolean;
  idle: boolean;
  staticMode: boolean;
  gentleMode: boolean;
  bubbles: boolean;
  rewards: boolean;
  intensity: AnimationIntensity;
  manualHoldMs: number;
  homeHoldMs: number;
  moveIntervalMs: number;
  dwellMs: number;
  slideMs: number;
}

export function resolveBirdPolicy(
  settings?: object,
  env?: { lang?: string; systemReducedMotion?: boolean; viewportWidth?: number },
): BirdPolicy;

export function birdBlockedReason(state?: {
  now?: number;
  hidden?: boolean;
  chatOpen?: boolean;
  dragging?: boolean;
  manualHoldUntil?: number;
  homeHoldUntil?: number;
  checkout?: boolean;
  dialog?: boolean;
  formFocused?: boolean;
  autonomous?: boolean;
  mobile?: boolean;
  mobileMovement?: boolean;
  staticMode?: boolean;
}): string | null;

export function isMobileViewport(width: number): boolean;
export function isDoubleTap(previousAt: number, nextAt: number, windowMs?: number): boolean;
export function pointerGesture(dx: number, dy: number, threshold?: number): 'drag' | 'tap';
export function holdUntil(now: number, seconds: number): number;
export function holdRemaining(until: number, now: number): number;
