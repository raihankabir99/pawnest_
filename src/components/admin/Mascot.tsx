import { useEffect, useRef, useState } from 'react';
import { Copy, Home, Power, RotateCcw, Sparkles } from 'lucide-react';
import {
  MASCOT_CONFIG_FILE,
  mascotConfigIsShipped,
  mascotOverrideKeys,
  readBotState,
  resetMascotSettings,
  updateMascotSettings,
  useBotState,
  type MascotSettings,
} from '../../lib/botStore';
import { publishMascotSettings, requestBirdsHome, startMascotSync } from '../../lib/birdbotConfig';
import { isSupabaseConfigured } from '../../lib/supabase';
import { Panel } from './ui';
import MascotPreview from './MascotPreview';

type SwitchKey =
  | 'enabled'
  | 'greet'
  | 'peekaboo'
  | 'sound'
  | 'voice'
  | 'chatter'
  | 'slideOnScroll'
  | 'avoidContent'
  | 'defaultCorner'
  | 'autonomous'
  | 'dragEnabled'
  | 'doubleTapReturn'
  | 'rewardAnimations'
  | 'bubbles'
  | 'mobileMovement';

type NumberKey =
  | 'dwellSeconds'
  | 'slideSeconds'
  | 'peekAfterSeconds'
  | 'chatterSeconds'
  | 'moveIntervalSeconds'
  | 'manualHoldSeconds'
  | 'doubleTapHoldSeconds';

type EnumKey = 'reducedMotion' | 'animationIntensity';

const SWITCHES: Array<{ key: SwitchKey; label: string; hint: string }> = [
  {
    key: 'enabled',
    label: 'Show Aseel on the storefront',
    hint: 'Off hides the flying bird everywhere; the chat panel keeps working.',
  },
  {
    key: 'greet',
    label: 'Greet each new visitor',
    hint: 'One welcome bubble per browser session, after the first landing.',
  },
  {
    key: 'peekaboo',
    label: 'Peekaboo',
    hint: 'The periodic “Peekaboo!” bubble and the idle peek-in from the screen edge.',
  },
  {
    key: 'sound',
    label: 'Peekaboo chirp',
    hint: 'Short three-note chirp with each Peekaboo. Browsers allow it only after the first click.',
  },
  {
    key: 'voice',
    label: 'Recorded bird voice',
    hint: 'Plays public/sounds/bird-voice.m4a instead of the chirp. Falls back to the chirp if the clip cannot play.',
  },
  {
    key: 'chatter',
    label: 'Occasional chatter',
    hint: 'Page-aware lines about the collection, habitats, journal and visits.',
  },
  {
    key: 'slideOnScroll',
    label: 'Slide aside while scrolling',
    hint: 'Glides to the right edge and keeps half its body visible until the scroll stops.',
  },
  {
    key: 'avoidContent',
    label: 'Keep clear of products & text',
    hint: 'Lands only in gutters. Off still never covers a card; it only allows grazing its edge.',
  },
  {
    key: 'defaultCorner',
    label: 'Default corner position',
    hint: 'Uses the bottom corner as the preferred home (mirrored in Arabic). Off lets the bird rest wherever it is.',
  },
  {
    key: 'autonomous',
    label: 'Autonomous movement',
    hint: 'Explore, hop and return home on its own. Off keeps idle gestures but no travel.',
  },
  {
    key: 'dragEnabled',
    label: 'Allow visitors to drag the bird',
    hint: 'Drag anywhere safe; the bird then holds that spot for the manual hold time.',
  },
  {
    key: 'doubleTapReturn',
    label: 'Double-tap returns home',
    hint: 'Two quick taps send it home and hold it there. One tap still opens the chat.',
  },
  {
    key: 'rewardAnimations',
    label: 'Celebrate confirmed rewards',
    hint: 'Cart adds, reviews and confirmed inquiries. Never fires on a failed action.',
  },
  {
    key: 'bubbles',
    label: 'Speech bubbles',
    hint: 'Greetings, hints and reward lines. Off keeps the bird silent but interactive.',
  },
  {
    key: 'mobileMovement',
    label: 'Move on phones',
    hint: 'Off keeps the bird parked on narrow screens while it still reacts and greets.',
  },
];

const SLIDERS: Array<{
  key: NumberKey;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  suffix: string;
}> = [
  {
    key: 'dwellSeconds',
    label: 'Rest time in one spot',
    hint: 'How long it settles before moving on. Shorter keeps products readable.',
    min: 1,
    max: 6,
    step: 0.2,
    suffix: 's',
  },
  {
    key: 'slideSeconds',
    label: 'Scroll slide speed',
    hint: 'Time to glide from the middle of the page to the edge.',
    min: 0.6,
    max: 2.5,
    step: 0.1,
    suffix: 's',
  },
  {
    key: 'peekAfterSeconds',
    label: 'Idle before a peek',
    hint: 'How long the visitor must be still before Aseel peeks in.',
    min: 5,
    max: 40,
    step: 1,
    suffix: 's',
  },
  {
    key: 'chatterSeconds',
    label: 'Chatter interval',
    hint: 'Gap between brand lines while the visitor is browsing.',
    min: 20,
    max: 180,
    step: 5,
    suffix: 's',
  },
  {
    key: 'moveIntervalSeconds',
    label: 'Roam interval',
    hint: 'Centre of the calm gap between autonomous moves, jittered on both sides.',
    min: 10,
    max: 60,
    step: 5,
    suffix: 's',
  },
  {
    key: 'manualHoldSeconds',
    label: 'Manual position hold',
    hint: 'How long a dragged bird stays where the visitor put it.',
    min: 10,
    max: 300,
    step: 5,
    suffix: 's',
  },
  {
    key: 'doubleTapHoldSeconds',
    label: 'Double-tap home hold',
    hint: 'How long it rests at home after a deliberate double-tap.',
    min: 5,
    max: 120,
    step: 5,
    suffix: 's',
  },
];

const ENUMS: Array<{
  key: EnumKey;
  label: string;
  hint: string;
  options: Array<{ value: string; label: string }>;
}> = [
  {
    key: 'animationIntensity',
    label: 'Animation intensity',
    hint: 'Scales idle flourishes and how often the bird travels. Calm is restful; lively is playful.',
    options: [
      { value: 'calm', label: 'Calm' },
      { value: 'normal', label: 'Normal' },
      { value: 'lively', label: 'Lively' },
    ],
  },
  {
    key: 'reducedMotion',
    label: 'Reduced-motion behaviour',
    hint: 'What prefers-reduced-motion means. Gentle keeps drag and idle poses, but never flights.',
    options: [
      { value: 'static', label: 'Fully static' },
      { value: 'gentle', label: 'Gentle idle' },
    ],
  },
];

const BEHAVIOURS: Array<{ title: string; body: string }> = [
  {
    title: 'Scrolling',
    body: 'Slides to the right edge and holds with about half its body on screen, silent, until the page stops.',
  },
  {
    title: 'Reading',
    body: 'Pointer resting and no scroll: stays still at the side and says nothing, so text is never covered.',
  },
  {
    title: 'Browsing',
    body: 'Pointer active: hops between the side bands with quick exits and may offer a page-relevant line.',
  },
  {
    title: 'Idle',
    body: 'No input for the idle threshold: peeks in with the chirp, then returns to its rounds.',
  },
];

export default function MascotView() {
  const bot = useBotState();
  const mascot = bot.mascot;
  const [copied, setCopied] = useState(false);
  const [remote, setRemote] = useState<'idle' | 'saving' | 'saved' | 'local' | 'error'>('idle');
  const [remoteError, setRemoteError] = useState('');
  const [homeBusy, setHomeBusy] = useState(false);
  const [homeNote, setHomeNote] = useState('');
  const mascotRef = useRef(mascot);
  mascotRef.current = mascot;
  const pushTimer = useRef<number | null>(null);

  useEffect(() => startMascotSync(), []);

  useEffect(() => () => {
    if (pushTimer.current !== null) window.clearTimeout(pushTimer.current);
  }, []);

  /**
   * Local changes apply instantly (the bird reads the store on every hop). The
   * shared write is debounced and reports exactly what happened, so a failed
   * publication is never silently swallowed.
   */
  const schedulePush = (): void => {
    if (!isSupabaseConfigured) {
      setRemote('local');
      return;
    }
    if (pushTimer.current !== null) window.clearTimeout(pushTimer.current);
    setRemote('saving');
    pushTimer.current = window.setTimeout(async () => {
      pushTimer.current = null;
      const latest = readBotState().mascot;
      const result = await publishMascotSettings(latest);
      if (result.ok) {
        setRemote('saved');
        setRemoteError('');
      } else {
        setRemote('error');
        setRemoteError(result.error ?? 'Could not publish these settings.');
      }
    }, 700);
  };

  const saveLabel = remote === 'saving'
    ? 'Publishing to every device…'
    : remote === 'saved'
      ? 'Published to every device'
      : remote === 'local'
        ? 'Saved on this device — Supabase is not configured'
        : remote === 'error'
          ? `Save failed: ${remoteError}`
          : 'Changes apply live and publish automatically';

  const sendHome = async (): Promise<void> => {
    setHomeBusy(true);
    setHomeNote('');
    const result = await requestBirdsHome();
    setHomeBusy(false);
    if (!result.ok) {
      setHomeNote(result.error ?? 'Could not reach the storefronts.');
      return;
    }
    setHomeNote(result.local
      ? 'Sent to this device. Add Supabase settings to reach every screen.'
      : 'Sent to every open storefront.');
  };

  const resetAll = (): void => {
    resetMascotSettings();
    schedulePush();
  };

  /** Handy for the deploy: the exact block for public/mascot.config.json. */
  const copyConfig = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(mascot, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const toggle = (key: SwitchKey): void => {
    updateMascotSettings({ [key]: !mascot[key] } as Partial<MascotSettings>);
    schedulePush();
  };

  const setNumber = (key: NumberKey, value: number): void => {
    updateMascotSettings({ [key]: value } as Partial<MascotSettings>);
    schedulePush();
  };

  const setEnum = (key: EnumKey, value: string): void => {
    updateMascotSettings({ [key]: value } as Partial<MascotSettings>);
    schedulePush();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-hairline bg-white px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] ${
              mascot.enabled ? 'bg-emerald-mist text-emerald' : 'bg-terracotta/10 text-terracotta'
            }`}
          >
            <Power className="h-3 w-3" aria-hidden="true" />
            {mascot.enabled ? 'Flying on the storefront' : 'Hidden from the storefront'}
          </span>
          <span className="text-[10.5px] text-stone">
            {SWITCHES.filter((item) => item.key !== 'enabled' && mascot[item.key]).length} of{' '}
            {SWITCHES.filter((item) => item.key !== 'enabled').length} behaviours on
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`text-[10px] ${
              remote === 'error' ? 'font-semibold text-terracotta' : 'text-stone'
            }`}
            role="status"
            aria-live="polite"
          >
            {saveLabel}
          </span>
          {remote === 'error' && (
            <button type="button" onClick={schedulePush} className="btn-outline px-2.5 py-1 text-[10px]">
              Retry
            </button>
          )}
          <button
            type="button"
            onClick={() => void sendHome()}
            disabled={homeBusy}
            className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-50"
            title="Ask every open storefront to fly its bird back to the default corner"
          >
            <Home className="h-3 w-3" aria-hidden="true" /> Return bird to default corner
          </button>
          <button
            type="button"
            onClick={resetAll}
            className="btn-outline px-3 py-1.5 text-[10.5px]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" /> Reset defaults
          </button>
        </div>
        {homeNote && (
          <p className="w-full text-[10px] text-stone" role="status" aria-live="polite">{homeNote}</p>
        )}
      </div>

      <MascotPreview />

      <div className="rounded-[20px] border border-hairline bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-ink">Where these settings apply</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">
              Every change applies instantly in this browser and is published to the shared
              configuration when a staff Supabase session is signed in. Visitors receive it on their
              next poll without a reload; the shipped JSON remains the offline fallback.
            </p>
          </div>
          <button type="button" onClick={copyConfig} className="btn-outline px-3 py-1.5 text-[10.5px]">
            <Copy className="h-3 w-3" aria-hidden="true" />
            {copied ? 'Copied' : 'Copy shipped JSON'}
          </button>
        </div>
        <ul className="mt-3 grid gap-2 text-[10.5px] leading-relaxed text-stone sm:grid-cols-3">
          <li className="rounded-xl bg-ivory px-3 py-2">
            <p className="font-semibold text-ink">Shipped configuration</p>
            <code className="text-[10px] text-emerald">{MASCOT_CONFIG_FILE}</code> is deployed with
            the build and seen by every visitor.{' '}
            {mascotConfigIsShipped()
              ? ' Currently loaded.'
              : ' Not found, so built-in defaults are in use.'}
          </li>
          <li className="rounded-xl bg-ivory px-3 py-2">
            <p className="font-semibold text-ink">Admin preview</p>
            {mascotOverrideKeys().length} local override
            {mascotOverrideKeys().length === 1 ? '' : 's'} in this browser, layered over the shipped
            values.
          </li>
          <li className="rounded-xl bg-ivory px-3 py-2">
            <p className="font-semibold text-ink">Visitor</p>
            Sees the shipped values plus their own sound on/off choice — never your preview.
          </li>
        </ul>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
        <Panel
          title="Behaviour switches"
          description="Turn any habit on or off — the bird picks it up on its next hop."
        >
          <ul className="divide-y divide-hairline">
            {SWITCHES.map((item) => {
              const on = mascot[item.key];
              return (
                <li key={item.key} className="flex items-start justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-ink">{item.label}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">{item.hint}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(item.key)}
                    aria-pressed={on}
                    aria-label={`${item.label}: ${on ? 'on' : 'off'}`}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[10px] font-semibold transition ${
                      on
                        ? 'border-emerald/25 bg-emerald-mist text-emerald'
                        : 'border-hairline text-stone hover:border-emerald hover:text-emerald'
                    }`}
                  >
                    {on ? 'On' : 'Off'}
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        <div className="space-y-4">
          <Panel title="Timing" description="Fine-tune how often and how slowly it moves.">
            <ul className="divide-y divide-hairline">
              {SLIDERS.map((item) => (
                <li key={item.key} className="px-5 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <label htmlFor={`mascot-${item.key}`} className="text-[12px] font-semibold text-ink">
                      {item.label}
                    </label>
                    <span className="text-[11px] font-bold tabular-nums text-emerald">
                      {mascot[item.key]}
                      {item.suffix}
                    </span>
                  </div>
                  <input
                    id={`mascot-${item.key}`}
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={item.step}
                    value={mascot[item.key]}
                    onChange={(event) => setNumber(item.key, Number(event.target.value))}
                    className="mt-1.5 w-full accent-[#0E3B2E]"
                  />
                  <p className="mt-1 text-[10px] leading-relaxed text-stone">{item.hint}</p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Motion & access" description="How much it moves, and what reduced motion means.">
            <ul className="divide-y divide-hairline">
              {ENUMS.map((item) => (
                <li key={item.key} className="px-5 py-3">
                  <p className="text-[12px] font-semibold text-ink">{item.label}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {item.options.map((option) => {
                      const active = mascot[item.key] === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setEnum(item.key, option.value)}
                          aria-pressed={active}
                          className={`rounded-full border px-3 py-1 text-[10px] font-semibold transition ${
                            active
                              ? 'border-emerald/25 bg-emerald-mist text-emerald'
                              : 'border-hairline text-stone hover:border-emerald hover:text-emerald'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-stone">{item.hint}</p>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title="How Aseel reads the visitor"
            description="The four states behind the behaviour — no camera, just input timing."
          >
            <ul className="space-y-2.5 p-5">
              {BEHAVIOURS.map((item) => (
                <li key={item.title} className="flex gap-2.5">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                  <div>
                    <p className="text-[11.5px] font-semibold text-ink">{item.title}</p>
                    <p className="text-[10.5px] leading-relaxed text-stone">{item.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
