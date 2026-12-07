import type { BirdPoint } from './birdbot-motion.mjs';

export type { BirdPoint };

export interface BirdObstacleRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface BirdMargins {
  horizontal: number;
  top: number;
  bottom: number;
}

export interface BirdInsets {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export type BirdCorner = 'bottom-right' | 'bottom-left';

export const LANDING_CLEARANCE: Readonly<{ control: number; content: number }>;
export const GRID_CLEARANCE: Readonly<{ control: number; content: number }>;
export const PERCH_GRACE_PX: number;
export const BUBBLE_RANK: Readonly<{ chatter: number; greeting: number }>;

export function rectsOverlap(
  point: BirdPoint,
  birdSize: number,
  rects: BirdObstacleRect[] | undefined,
  margin?: number,
): boolean;

export function isLandingClear(
  point: BirdPoint,
  birdSize: number,
  controlRects?: BirdObstacleRect[],
  contentRects?: BirdObstacleRect[],
): boolean;

export function isTolerablePerch(
  point: BirdPoint,
  birdSize: number,
  controlRects?: BirdObstacleRect[],
  contentRects?: BirdObstacleRect[],
): boolean;

export function nearestClearPoint(
  requested: BirdPoint,
  options?: {
    viewportWidth?: number;
    viewportHeight?: number;
    birdSize?: number;
    margins?: BirdMargins;
    controlRects?: BirdObstacleRect[];
    contentRects?: BirdObstacleRect[];
    verticalWeight?: number;
    step?: number;
  },
): BirdPoint | null;

export const PERCH_SCALES: readonly number[];

export interface BirdPerch {
  point: BirdPoint;
  scale: number;
  birdSize: number;
  /** True when no legal perch exists at any pose; the caller must not show it. */
  hidden: boolean;
}

export function homePoint(options?: {
  viewportWidth?: number;
  viewportHeight?: number;
  birdSize?: number;
  margins?: BirdMargins;
  controlRects?: BirdObstacleRect[];
  contentRects?: BirdObstacleRect[];
  corner?: BirdCorner;
  insets?: BirdInsets;
  preferred?: BirdPoint[];
}): BirdPoint;

export function perchPointsFrom(
  rects: BirdObstacleRect[],
  birdSize: number,
  corner?: BirdCorner,
  inset?: number,
): BirdPoint[];

export function findPerch(options?: {
  viewportWidth?: number;
  viewportHeight?: number;
  birdSize?: number;
  margins?: BirdMargins;
  controlRects?: BirdObstacleRect[];
  contentRects?: BirdObstacleRect[];
  scales?: number[];
  corner?: BirdCorner;
  insets?: BirdInsets;
  preferred?: BirdPoint[];
}): BirdPerch;

export const MINI_LAUNCHER_SIZES: readonly number[];

export interface BirdMiniLauncher {
  point: BirdPoint;
  size: number;
}

/**
 * The chat chip's parking spot while the bird is hidden, or null when the page
 * leaves no legal pixel for it.
 */
export function findMiniLauncher(options?: {
  viewportWidth?: number;
  viewportHeight?: number;
  margins?: BirdMargins;
  controlRects?: BirdObstacleRect[];
  contentRects?: BirdObstacleRect[];
  sizes?: number[];
  corner?: BirdCorner;
  insets?: BirdInsets;
}): BirdMiniLauncher | null;

export function shouldReplaceBubble(input?: {
  now?: number;
  until?: number;
  rank?: number;
  currentRank?: number;
}): boolean;
