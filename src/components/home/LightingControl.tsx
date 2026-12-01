import { Moon, Sun, Sunrise } from 'lucide-react';
import type { LightingMood } from '../../types';
import { useLocale } from '../../context/LocaleContext';

export const LIGHTING_MOODS: Array<{
  id: LightingMood;
  labelKey: string;
  descKey: string;
  Icon: typeof Sun;
}> = [
  { id: 'morning', labelKey: 'lighting.morningLabel', descKey: 'lighting.morningDesc', Icon: Sunrise },
  { id: 'golden', labelKey: 'lighting.goldenLabel', descKey: 'lighting.goldenDesc', Icon: Sun },
  { id: 'evening', labelKey: 'lighting.eveningLabel', descKey: 'lighting.eveningDesc', Icon: Moon },
];

/** How long each salon mood stays on screen before the automatic advance. */
export const LIGHTING_CYCLE_MS = 3000;

interface Props {
  mood: LightingMood;
  showHeading?: boolean;
  className?: string;
}

export default function LightingControl({ mood, showHeading = false, className = '' }: Props) {
  const { t } = useLocale();
  const active = LIGHTING_MOODS.find((item) => item.id === mood) ?? LIGHTING_MOODS[0];
  const Icon = active.Icon;

  return (
    <div className={className}>
      {showHeading && (
        <div className="mb-3">
          <p className="eyebrow">{t('lighting.eyebrow')}</p>
          <h3 className="mt-1.5 text-[15px] font-bold text-emerald">{t('lighting.title')}</h3>
        </div>
      )}

      {/* The moods cycle on their own; this panel only announces the one the
          images are currently showing, and re-animates on each change. */}
      <div key={active.id} className="mood-label">
        <div className="flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-gold-ink">
            {t(active.labelKey)}
          </span>
          <span className="ms-auto flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.1em] text-stone">
            <span className="h-1 w-1 animate-pulse rounded-full bg-gold" aria-hidden="true" />
            {t('lighting.autoCycle')}
          </span>
        </div>
        <p className="mt-1 text-[10px] leading-snug text-stone">{t(active.descKey)}</p>
      </div>

      <p className="mt-2.5 flex items-start gap-1.5 text-[10px] leading-relaxed text-stone">
        <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold" aria-hidden="true" />
        <span>{t('lighting.note')}</span>
      </p>
    </div>
  );
}
