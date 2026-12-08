import { useRef, type KeyboardEvent } from 'react';
import { Moon, Sun, Sunrise } from 'lucide-react';
import type { LightingMood } from '../../types';
import { useLocale } from '../../context/LocaleContext';

export const LIGHTING_MOODS: Array<{
  id: LightingMood;
  labelKey: string;
  shortKey: string;
  descKey: string;
  Icon: typeof Sun;
}> = [
  {
    id: 'morning',
    labelKey: 'lighting.morningLabel',
    shortKey: 'lighting.morningShort',
    descKey: 'lighting.morningDesc',
    Icon: Sunrise,
  },
  {
    id: 'golden',
    labelKey: 'lighting.goldenLabel',
    shortKey: 'lighting.goldenShort',
    descKey: 'lighting.goldenDesc',
    Icon: Sun,
  },
  {
    id: 'evening',
    labelKey: 'lighting.eveningLabel',
    shortKey: 'lighting.eveningShort',
    descKey: 'lighting.eveningDesc',
    Icon: Moon,
  },
];

/** How long each salon mood stays on screen before advancing automatically when idle. */
export const LIGHTING_CYCLE_MS = 4500;

interface Props {
  mood: LightingMood;
  onSelectMood?: (mood: LightingMood) => void;
  showHeading?: boolean;
  compact?: boolean;
  className?: string;
}

export default function LightingControl({
  mood,
  onSelectMood,
  showHeading = false,
  compact = false,
  className = '',
}: Props) {
  const { t, isRTL } = useLocale();
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    LIGHTING_MOODS.findIndex((item) => item.id === mood),
  );
  const active = LIGHTING_MOODS[activeIndex] ?? LIGHTING_MOODS[0];

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!onSelectMood) return;
    let delta = 0;
    if (event.key === 'ArrowRight') delta = isRTL ? -1 : 1;
    else if (event.key === 'ArrowLeft') delta = isRTL ? 1 : -1;
    else if (event.key === 'ArrowDown') delta = 1;
    else if (event.key === 'ArrowUp') delta = -1;
    else if (event.key === 'Home') {
      event.preventDefault();
      onSelectMood(LIGHTING_MOODS[0].id);
      buttonRefs.current[0]?.focus();
      return;
    } else if (event.key === 'End') {
      event.preventDefault();
      const last = LIGHTING_MOODS.length - 1;
      onSelectMood(LIGHTING_MOODS[last].id);
      buttonRefs.current[last]?.focus();
      return;
    }

    if (delta !== 0) {
      event.preventDefault();
      const nextIndex = (index + delta + LIGHTING_MOODS.length) % LIGHTING_MOODS.length;
      onSelectMood(LIGHTING_MOODS[nextIndex].id);
      buttonRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className={className}>
      {showHeading && (
        <div className="mb-2.5">
          <p className="eyebrow">{t('lighting.eyebrow')}</p>
          <h3 className="mt-1 text-[15px] font-bold text-emerald">{t('lighting.title')}</h3>
        </div>
      )}

      <div
        role="radiogroup"
        aria-label={t('lighting.title')}
        className="grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-sand/75 p-1"
      >
        {LIGHTING_MOODS.map((item, index) => {
          const isSelected = item.id === active.id;
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onSelectMood?.(item.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[10.5px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:px-2.5 sm:text-[11px] ${
                isSelected
                  ? 'bg-emerald text-gold-soft shadow-sm'
                  : 'text-ink/80 hover:bg-white/75 hover:text-emerald'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t(compact ? item.shortKey : item.labelKey)}</span>
            </button>
          );
        })}
      </div>

      <p className="mt-2.5 text-[11px] leading-snug text-ink/85" aria-live="polite">
        <span className="font-semibold text-emerald">{t(active.labelKey)}:</span>{' '}
        <span className="text-stone">{t(active.descKey)}</span>
      </p>

      <p className="mt-1.5 text-[10px] leading-relaxed text-stone">
        {t('lighting.note')}
      </p>
    </div>
  );
}
