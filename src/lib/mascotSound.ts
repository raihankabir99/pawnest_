/**
 * One voice for every Aseel: the flying mascot and the admin preview share this
 * module, and the visitor's mute choice is layered on top of the admin
 * "Peekaboo chirp" and "Bird voice" switches.
 *
 * Two sounds live here:
 *  - the recorded call shipped in `public/sounds/bird-voice.m4a` (the real
 *    bird), and
 *  - a three-note synth chirp that every browser can produce.
 *
 * Browsers only allow audio after a real gesture, so both the AudioContext and
 * the media element are created — and warmed — by `unlockSound()` on the first
 * pointerdown. `playBirdCall()` prefers the recording and falls back to the
 * synth chirp whenever the file cannot be fetched, decoded or played, so a
 * device with a broken AAC decoder hears the chirp instead of nothing.
 */
import { useSyncExternalStore } from 'react';

export const MASCOT_SOUND_KEY = 'birdlovers.mascot.sound.v1';
/** Served from /public, so the clip can be retuned by a deploy alone. */
export const MASCOT_VOICE_SRC = `${import.meta.env.BASE_URL}sounds/bird-voice.m4a`;
const VOICE_VOLUME = 0.5;
/** Two calls never stack on top of each other. */
const VOICE_GAP_MS = 2400;
const SOUND_EVENT = 'birdlovers:mascot-sound';

let preference: boolean | null = null;
let audio: AudioContext | null = null;
let voice: HTMLAudioElement | null = null;
let voiceBroken = false;
let voicePrimed = false;
let voiceStartedAt = 0;
let chirpBus: GainNode | null = null;
/** Wired once, on first use: leaving the page must silence the bird at once. */
let presenceWired = false;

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

/**
 * True only while the visitor is actually looking at a focused PawNest tab.
 * Sounds are unprompted, so a backgrounded tab or a window they have clicked
 * away from stays completely silent — including any call already playing.
 */
export function isSiteActive(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.hidden) return false;
  try {
    if (typeof document.hasFocus === 'function' && !document.hasFocus()) return false;
  } catch {
    /* an old browser that cannot tell us: assume the visitor is here */
  }
  return true;
}

/** Pause the recording and drop anything already scheduled. */
export function stopBirdSound(): void {
  if (voice) {
    try {
      voice.pause();
    } catch {
      /* nothing to pause */
    }
    try {
      if (voice.currentTime !== 0) voice.currentTime = 0;
    } catch {
      /* not seekable yet: pausing is what matters */
    }
  }
  // The de-dupe window restarts, so returning never resumes an old call.
  voiceStartedAt = 0;
  const bus = chirpBus;
  chirpBus = null;
  if (bus && audio) {
    try {
      bus.gain.setValueAtTime(0.0001, audio.currentTime);
      bus.disconnect();
    } catch {
      /* ignore */
    }
  }
}

function onPresenceChange(): void {
  if (!isSiteActive()) stopBirdSound();
}

/**
 * Listen for every way a visitor can stop looking at the page: another tab,
 * another window, a hidden page, or the page being put away entirely.
 */
function watchPresence(): void {
  if (presenceWired || typeof window === 'undefined') return;
  presenceWired = true;
  document.addEventListener('visibilitychange', onPresenceChange);
  window.addEventListener('blur', onPresenceChange);
  window.addEventListener('focus', onPresenceChange);
  window.addEventListener('pagehide', onPresenceChange);
  window.addEventListener('pageshow', onPresenceChange);
}

/** Read live: the visitor can flip this in the OS while the page is open. */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** One shared element per page: two calls can never overlap. */
function voiceElement(): HTMLAudioElement | null {
  if (voiceBroken || typeof window === 'undefined') return null;
  if (voice) return voice;
  try {
    if (typeof Audio === 'undefined') {
      voiceBroken = true;
      return null;
    }
    const element = new Audio();
    element.preload = 'none'; // nothing is downloaded before the visitor acts
    element.volume = VOICE_VOLUME;
    element.src = MASCOT_VOICE_SRC;
    // A 404 or a codec this device cannot decode lands here, once.
    element.addEventListener('error', () => {
      voiceBroken = true;
    });
    voice = element;
    return element;
  } catch {
    voiceBroken = true;
    return null;
  }
}

/**
 * Fetch the recording inside a real gesture, so the first call is instant
 * instead of stuttering. Playback itself stays in `playBirdVoice()`, where the
 * browser's user-activation window is still open.
 */
export function primeVoice(): void {
  watchPresence();
  // A reduced-motion visitor will never hear it: do not spend the bytes.
  if (voicePrimed || !isSoundEnabled() || prefersReducedMotion()) return;
  // Never fetch the clip into a page the visitor has already left.
  if (!isSiteActive()) return;
  const element = voiceElement();
  if (!element) return;
  voicePrimed = true;
  try {
    element.preload = 'auto';
    element.load();
  } catch {
    voiceBroken = true;
  }
}

/** Create or resume the shared context, then warm the recorded call. */
export function unlockSound(): void {
  watchPresence();
  if (typeof window !== 'undefined') {
    try {
      const Ctor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
      if (Ctor) {
        if (!audio) audio = new Ctor();
        if (audio.state === 'suspended') void audio.resume();
      }
    } catch {
      /* audio is a nicety, never a failure */
    }
  }
  primeVoice();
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
    chirpBus = master;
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

/**
 * The recorded call. Returns false when it could not start at all, so the
 * caller can fall back to the synth chirp. Also false — before any network
 * request — for a muted visitor or a backgrounded tab.
 *
 * This is deliberately net of reduced motion: an explicit test button may ask
 * for the voice, while the automatic triggers go through `playBirdCall()`.
 */
export function playBirdVoice(): boolean {
  watchPresence();
  if (!isSoundEnabled()) return false;
  if (!isSiteActive()) return false;
  const now = Date.now();
  if (now - voiceStartedAt < VOICE_GAP_MS) return true;
  const element = voiceElement();
  if (!element) return false;
  voiceStartedAt = now;
  try {
    element.muted = false;
    element.currentTime = 0;
    const started = element.play();
    if (started && typeof started.catch === 'function') {
      started.catch((error: unknown) => {
        // A locked element (no gesture yet) must stay usable for the next tap;
        // anything else — bad codec, blocked file — retires the recording.
        const name = (error as { name?: string } | null)?.name;
        if (name !== 'NotAllowedError') voiceBroken = true;
      });
    }
    return true;
  } catch {
    voiceBroken = true;
    return false;
  }
}

/**
 * The mascot's automatic call: the recording when it plays, the synth chirp
 * otherwise. Silent when the visitor muted the bird, when the tab is hidden,
 * or when reduced motion is requested — this is unprompted sound.
 */
export function playBirdCall(): void {
  watchPresence();
  if (!isSoundEnabled()) return;
  if (!isSiteActive()) return;
  if (prefersReducedMotion()) return;
  if (playBirdVoice()) return;
  playChirp();
}
