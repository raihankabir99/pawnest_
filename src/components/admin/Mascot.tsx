import { useState } from 'react';
import { Copy, Power, RotateCcw, Sparkles } from 'lucide-react';
import {
  MASCOT_CONFIG_FILE,
  mascotConfigIsShipped,
  mascotOverrideKeys,
  resetMascotSettings,
  updateMascotSettings,
  useBotState,
  type MascotSettings,
} from '../../lib/botStore';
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
  | 'avoidContent';

type NumberKey = 'dwellSeconds' | 'slideSeconds' | 'peekAfterSeconds' | 'chatterSeconds';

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
    hint: 'Lands only in the left and right side bands, never over a card or paragraph.',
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
  };

  const setNumber = (key: NumberKey, value: number): void => {
    updateMascotSettings({ [key]: value } as Partial<MascotSettings>);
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
        <div className="flex items-center gap-3">
          <span className="text-[10px] text-stone">Changes save automatically</span>
          <button
            type="button"
            onClick={resetMascotSettings}
            className="btn-outline px-3 py-1.5 text-[10.5px]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" /> Reset defaults
          </button>
        </div>
      </div>

      <MascotPreview />

      <div className="rounded-[20px] border border-hairline bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-ink">Where these settings apply</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">
              Preview changes save in this browser only. Nothing here is live for visitors until the
              JSON is committed and deployed.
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
