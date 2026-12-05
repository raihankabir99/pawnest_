/**
 * Event bus between the fixed GLB/SVG bird assistant and the existing chat
 * panel, keeping the assistant as the single entry point in the shop corner.
 */
export const MASCOT_ASK_EVENT = 'birdlovers:ask';
export const MASCOT_CLOSED_EVENT = 'birdlovers:ask-closed';

export function askConcierge(): void {
  window.dispatchEvent(new CustomEvent(MASCOT_ASK_EVENT));
}

export function announceConciergeClosed(): void {
  window.dispatchEvent(new CustomEvent(MASCOT_CLOSED_EVENT));
}


export type MascotBehavior =
  | 'Idle'
  | 'Flap'
  | 'Dance'
  | 'Walk'
  | 'Talk'
  | 'LookAround'
  | 'Blink'
  | 'Fly'
  | 'Peck'
  | 'Wave'
  | 'Everything'
  | 'Happy'
  | 'Surprised'
  | 'Hop'
  | 'TailWag'
  | 'Listening'
  | 'Thinking';

export const MASCOT_BEHAVIOR_EVENT = 'birdlovers:mascot-behavior';

/** Publish a real chatbot lifecycle state for the existing bird assistant. */
export function signalMascotBehavior(state: MascotBehavior): void {
  window.dispatchEvent(new CustomEvent<MascotBehavior>(MASCOT_BEHAVIOR_EVENT, { detail: state }));
}
