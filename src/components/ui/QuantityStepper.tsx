import { Minus, Plus } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';

interface Props {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  size?: 'sm' | 'md';
  label?: string;
}

export default function QuantityStepper({ value, onChange, min = 1, max = 20, size = 'md', label }: Props) {
  const { t } = useLocale();
  const compact = size === 'sm';

  return (
    <div
      className={`inline-flex items-center rounded-full border border-hairline bg-white ${
        compact ? 'h-8' : 'h-11'
      }`}
      role="group"
      aria-label={label ?? t('common.quantity')}
    >
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        className={`flex items-center justify-center rounded-full text-emerald transition hover:bg-sand disabled:opacity-30 ${
          compact ? 'h-7 w-7' : 'h-9 w-9'
        }`}
        aria-label={`${t('common.quantity')} −`}
      >
        <Minus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true" />
      </button>
      <span
        className={`min-w-[2rem] text-center font-semibold tabular-nums text-ink ${
          compact ? 'text-[12px]' : 'text-[13px]'
        }`}
        aria-live="polite"
      >
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        className={`flex items-center justify-center rounded-full text-emerald transition hover:bg-sand disabled:opacity-30 ${
          compact ? 'h-7 w-7' : 'h-9 w-9'
        }`}
        aria-label={`${t('common.quantity')} +`}
      >
        <Plus className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true" />
      </button>
    </div>
  );
}
