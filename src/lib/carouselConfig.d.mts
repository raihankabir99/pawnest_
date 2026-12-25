export const CAROUSEL_AUTOPLAY_MS: Readonly<{
  hero: number;
  categoryBento: null;
  featuredProducts: number;
  latestArrivals: number;
  accessoriesCabinet: number;
  birdsShowcase: number;
  nutritionSpotlight: null;
  habitatShowcase: number;
  offersSection: number;
  storyTrust: null;
  testimonials: number;
}>;

export interface AutoplayGuardInput {
  autoplayMs: number | null | undefined;
  count: number;
  isScrollable: boolean;
  userStopped: boolean;
  reducedMotion: boolean;
  inView: boolean;
  tabVisible: boolean;
  isHovering: boolean;
}

export function shouldAutoplayRun(input: AutoplayGuardInput): boolean;
export function nextAutoplayIndex(currentIndex: number, maxIndex: number): number;
