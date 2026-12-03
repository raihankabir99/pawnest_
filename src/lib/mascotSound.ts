/**
 * One chirp for every Aseel: the flying mascot and the admin preview share
 * this module, and the visitor's mute choice is layered on top of the admin
 * "Peekaboo chirp" switch. Browsers only allow audio after a real gesture, so
 * the context is created lazily by `unlockSound()` on pointerdown/click.
 */
import { useSyncExternalStore } from 'react';

export const MASCOT_SOUND_KEY = 'birdlovers.mascot.sound.v1';
const SOUND_EVENT = 'birdlovers:mascot-sound';

let preference: boolean | null = null;
let audio: AudioContext | null = null;

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

export function isSoundEnabled(): boolean {
  if (preference !== null) return preference;
  if (typeof window === 'undefined') return false;
  try {
    preference = window.localStorage.getItem(MASCOT_SOUND_KEY) === 'on';
  } catch {
    preference = false;
  }
  return preference;
}

export function setSoundEnabled(on: boolean): void {
  preference = on;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MASCOT_SOUND_KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: the choice lasts for this page view */
  }
  window.dispatchEvent(new CustomEvent(SOUND_EVENT));
}

function subscribe(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (event: Event): void => {
    const key = (event as StorageEvent).key;
    if (key && key !== MASCOT_SOUND_KEY) return;
    preference = null;
    listener();
  };
  window.addEventListener(SOUND_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(SOUND_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribe, isSoundEnabled, () => false);
}

/** Create or resume the shared context. Must run inside a user gesture. */
export function unlockSound(): void {
  if (typeof window === 'undefined') return;
  try {
    const Ctor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Ctor) return;
    if (!audio) audio = new Ctor();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    /* audio is a nicety, never a failure */
  }
}

/** Quiet three-note chirp. Silent when muted or still locked by the browser. */
export function playChirp(): void {
  if (!isSoundEnabled()) return;
  if (!audio || audio.state !== 'running') return;
  try {
    const now = audio.currentTime;
    const master = audio.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.05, now + 0.015);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    master.connect(audio.destination);
    [1046.5, 1318.5, 1568].forEach((freq, index) => {
      const start = now + index * 0.09;
      const osc = audio!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      const note = audio!.createGain();
      note.gain.setValueAtTime(0.0001, start);
      note.gain.exponentialRampToValueAtTime(0.5, start + 0.012);
      note.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
      osc.connect(note);
      note.connect(master);
      osc.start(start);
      osc.stop(start + 0.1);
    });
  } catch {
    /* ignore */
  }
}
