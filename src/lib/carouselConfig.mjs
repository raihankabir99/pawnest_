/**
 * Shared homepage carousel configuration and pure autoplay eligibility logic.
 * Single source of truth for per-section autoplay timings (null = manual only).
 * There is intentionally NO pause/play button: manual interaction permanently
 * stops autoplay for that section for the remainder of the page session.
 */

export const CAROUSEL_AUTOPLAY_MS = Object.freeze({
  hero: 6500,
  categoryBento: null,
  featuredProducts: 7000,
  latestArrivals: 6000,
  accessoriesCabinet: 7000,
  birdsShowcase: 8000,
  nutritionSpotlight: null,
  habitatShowcase: 8000,
  offersSection: 7000,
  storyTrust: null,
  testimonials: 8000,
});

/**
 * Pure guard deciding whether a section's autoplay timer should run right now.
 * Returns false once the user manually interacts with that section (`userStopped`).
 */
export function shouldAutoplayRun({
  autoplayMs,
  count,
  isScrollable,
  userStopped,
  reducedMotion,
  inView,
  tabVisible,
  isHovering,
}) {
  if (!Number.isFinite(autoplayMs) || autoplayMs <= 0) return false;
  if (!isScrollable || count <= 1) return false;
  if (userStopped) return false;
  if (reducedMotion) return false;
  if (!inView) return false;
  if (!tabVisible) return false;
  if (isHovering) return false;
  return true;
}

/**
 * Resolves the next index for autoplay without duplicating DOM slides.
 * Loops cleanly back to 0 when advancing past the last position.
 */
export function nextAutoplayIndex(currentIndex, maxIndex) {
  if (maxIndex <= 0) return 0;
  return currentIndex >= maxIndex ? 0 : currentIndex + 1;
}
