/**
 * Confirmed-action bus for the launcher.
 *
 * The bird may only celebrate something the application has actually done, so
 * these events are dispatched after the state change — never from a click
 * handler that might still fail. The existing `pawnest:analytics` bus already
 * carries inquiry, WhatsApp and newsletter events; this module adds the two
 * actions that had no bus of their own (cart add, review submit).
 */
export const MASCOT_ACTION_EVENT = 'pawnest:mascot';

export type MascotActionKind = 'cart-add' | 'review-submit';

export interface MascotActionDetail {
  kind: MascotActionKind;
}

/** Called by a store after the change is committed, not before. */
export function announceMascotAction(kind: MascotActionKind): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent<MascotActionDetail>(MASCOT_ACTION_EVENT, { detail: { kind } }));
  } catch {
    /* a missing CustomEvent must never break the cart or a review */
  }
}
