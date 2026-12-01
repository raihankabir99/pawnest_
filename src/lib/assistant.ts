/**
 * Small event bus between the flying mascot and the assistant panel, so the
 * mascot stays the single entry point in the corner of the shop.
 */
export const MASCOT_ASK_EVENT = 'birdlovers:ask';
export const MASCOT_CLOSED_EVENT = 'birdlovers:ask-closed';

export function askConcierge(): void {
  window.dispatchEvent(new CustomEvent(MASCOT_ASK_EVENT));
}

export function announceConciergeClosed(): void {
  window.dispatchEvent(new CustomEvent(MASCOT_CLOSED_EVENT));
}
