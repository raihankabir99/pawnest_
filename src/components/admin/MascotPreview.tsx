import { useEffect, useRef, useState } from 'react';
import { Play, Volume2, VolumeX } from 'lucide-react';
import BirdAvatar from '../bot/BirdAvatar';
import { useBotState } from '../../lib/botStore';
import { playBirdVoice, playChirp, unlockSound, useSoundEnabled } from '../../lib/mascotSound';

type Side = 'left' | 'right';
type PreviewPose = 'soar' | 'rest' | 'perk';

/**
 * A bounded sketch of the storefront mascot for the admin desk. It is not a
 * second flight engine: it reuses the same bird, pose classes and chirp, and
 * only reads the stored settings, so nothing here mounts on the public pages.
 */
export default function MascotPreview() {
  const { mascot } = useBotState();
  const soundOn = useSoundEnabled();
  const [side, setSide] = useState<Side>('right');
  const [pose, setPose] = useState<PreviewPose>('rest');
  const timers = useRef<number[]>([]);

  const glideMs = Math.max(500, Math.round(mascot.slideSeconds * 1800));
  const restMs = Math.max(400, Math.round(mascot.dwellSeconds * 1000));

  useEffect(() => {
    const clear = (): void => {
      timers.current.forEach((id) => window.clearTimeout(id));
      timers.current = [];
    };
    clear();
    if (!mascot.enabled) {
      setPose('rest');
      return clear;
    }
    let cancelled = false;
    const later = (fn: () => void, ms: number): void => {
      timers.current.push(window.setTimeout(fn, ms));
    };
    const cycle = (to: Side): void => {
      if (cancelled) return;
      setSide(to);
      setPose('soar');
      later(() => {
        if (cancelled) return;
        setPose(mascot.peekaboo && Math.random() < 0.45 ? 'perk' : 'rest');
        later(() => cycle(to === 'left' ? 'right' : 'left'), restMs);
      }, glideMs);
    };
    later(() => cycle('left'), 260);
    return () => {
      cancelled = true;
      clear();
    };
  }, [mascot.enabled, mascot.peekaboo, glideMs, restMs]);

  const left = mascot.avoidContent
    ? side === 'left'
      ? 4
      : 78
    : side === 'left'
      ? 10
      : 52;

  const chirpTitle = !mascot.sound
    ? 'The chirp is switched off in the behaviour settings above'
    : soundOn
      ? 'Play the chirp once'
      : 'The visitor sound toggle is off — enable it in the chat panel';

  return (
    <div className="rounded-[20px] border border-hairline bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-ink">Live preview</p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">
            Follows these settings instantly. This is your browser only — visitors keep the
            shipped configuration until it is deployed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            unlockSound();
            // The desk hears exactly what a visitor hears, chirp fallback aside.
            window.setTimeout(() => {
              if (mascot.voice && playBirdVoice()) return;
              playChirp();
            }, 160);
          }}
          disabled={!mascot.sound || !soundOn}
          title={chirpTitle}
          className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-40"
        >
          {soundOn ? (
            <Volume2 className="h-3 w-3" aria-hidden="true" />
          ) : (
            <VolumeX className="h-3 w-3" aria-hidden="true" />
          )}
          Test chirp
          <Play className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      <div className="mascot-preview mt-3" aria-hidden="true">
        <span className="mascot-preview-block" />
        <span className="mascot-preview-label">Products &amp; text</span>
        {mascot.enabled ? (
          <span
            className="mascot-preview-bird bot-poses"
            data-pose={pose}
            data-blink="false"
            style={{ left: `${left}%`, transitionDuration: `${glideMs}ms` }}
          >
            <BirdAvatar className="h-full w-full" idPrefix="preview" decorative />
          </span>
        ) : (
          <span className="mascot-preview-off">3D Bird is hidden on the storefront</span>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-stone sm:grid-cols-4">
        <div>
          <dt className="uppercase tracking-[0.12em]">Glide</dt>
          <dd className="text-[11.5px] font-semibold tabular-nums text-emerald">
            {mascot.slideSeconds}s
          </dd>
        </div>
        <div>
          <dt className="uppercase tracking-[0.12em]">Dwell</dt>
          <dd className="text-[11.5px] font-semibold tabular-nums text-emerald">
            {mascot.dwellSeconds}s
          </dd>
        </div>
        <div>
          <dt className="uppercase tracking-[0.12em]">Peekaboo</dt>
          <dd className="text-[11.5px] font-semibold text-emerald">
            {mascot.peekaboo ? 'On' : 'Off'}
          </dd>
        </div>
        <div>
          <dt className="uppercase tracking-[0.12em]">Landing</dt>
          <dd className="text-[11.5px] font-semibold text-emerald">
            {mascot.avoidContent ? 'Side bands' : 'Free roam'}
          </dd>
        </div>
      </dl>
    </div>
  );
}
