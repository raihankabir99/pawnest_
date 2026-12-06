import { useLocale } from '../../context/LocaleContext';
import { cx } from '../../lib/format';

interface Props {
  /** `pill` sits in the announcement bar; `block` fills the mobile menu card. */
  variant?: 'pill' | 'block';
  className?: string;
}

/**
 * One control, one source of truth: it writes through `LocaleProvider`, which
 * persists the choice and flips `<html lang dir>` — no reload, no second state.
 */
export default function LanguageSwitcher({ variant = 'pill', className }: Props) {
  const { lang, setLang, t } = useLocale();

  const options: Array<{ id: 'en' | 'ar'; label: string; aria: string }> = [
    { id: 'en', label: t('language.shortEn'), aria: t('language.english') },
    { id: 'ar', label: t('language.shortAr'), aria: t('language.arabic') },
  ];

  return (
    <div
      role="group"
      aria-label={t('language.label')}
      className={cx(
        'flex items-center',
        variant === 'pill' ? 'gap-0.5 rounded-full border border-gold/30 p-0.5' : 'gap-1 rounded-full bg-white/70 p-2',
        className,
      )}
    >
      {options.map((option) => {
        const active = lang === option.id;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => setLang(option.id)}
            aria-pressed={active}
            aria-label={option.aria}
            lang={option.id}
            dir={option.id === 'ar' ? 'rtl' : 'ltr'}
            className={cx(
              'flex items-center justify-center rounded-full font-semibold transition',
              variant === 'pill' ? 'h-6 min-w-[26px] px-2 text-[10.5px]' : 'h-9 min-w-[54px] px-4 text-[12px]',
              active
                ? variant === 'pill'
                  ? 'bg-gold text-emerald-deep'
                  : 'bg-emerald text-ivory'
                : variant === 'pill'
                  ? 'text-gold-soft/80 hover:text-gold-soft'
                  : 'text-stone hover:text-emerald',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
