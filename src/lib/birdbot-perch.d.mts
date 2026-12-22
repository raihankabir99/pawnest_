export interface BirdVisualAnchor {
  left: number;
  right: number;
  top: number;
  bottom: number;
  centerX: number;
  feetInset: number;
}

export interface BirdWhatsAppRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BirdVisualRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  centerX: number;
}

export const DEFAULT_BIRD_VISUAL_ANCHOR: Readonly<BirdVisualAnchor>;

export function visualAnchorFromNdc(ndc: {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}): BirdVisualAnchor;

export function birdVisualRect(
  point: { x: number; y: number },
  birdSize: number,
  visual?: BirdVisualAnchor,
): BirdVisualRect;

export function perchedHomePoint(input?: {
  corner?: 'bottom-right' | 'bottom-left';
  viewportWidth?: number;
  viewportHeight?: number;
  birdSize?: number;
  insets?: { top?: number; right?: number; bottom?: number; left?: number };
  visual?: BirdVisualAnchor;
  whatsappRect?: BirdWhatsAppRect | null;
  whatsappSize?: number;
  whatsappInset?: number;
  whatsappBottom?: number;
  touchOverlap?: number;
}): { x: number; y: number };
