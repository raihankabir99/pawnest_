import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { cx } from '../../lib/format';
import { useLocale } from '../../context/LocaleContext';

type Tone = 'emerald' | 'gold' | 'terracotta' | 'stone' | 'sand';

const TONE_CLASS: Record<Tone, string> = {
  emerald: 'bg-emerald-mist text-emerald',
  gold: 'bg-gold-soft/40 text-gold-ink',
  terracotta: 'bg-terracotta/10 text-terracotta',
  stone: 'bg-stone/10 text-stone',
  sand: 'bg-sand text-gold-ink',
};

export function Pill({ tone = 'stone', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.12em]',
        TONE_CLASS[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Panel({
  title,
  description,
  action,
  children,
  className,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('rounded-[22px] border border-hairline bg-white', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div>
            {title && <h2 className="text-[13.5px] font-bold text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-[11px] text-stone">{description}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'sand',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: Tone;
}) {
  return (
    <div className="rounded-[20px] border border-hairline bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone">{label}</p>
        {Icon && (
          <span className={cx('flex h-7 w-7 items-center justify-center rounded-full', TONE_CLASS[tone])}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </div>
      <p className="mt-2 text-[22px] font-bold leading-none tabular-nums text-emerald">{value}</p>
      {hint && <p className="mt-1.5 text-[10.5px] text-stone">{hint}</p>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const { L } = useLocale();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      const first = panelRef.current?.querySelector<HTMLElement>(
        'input, select, textarea, button, [href], [tabindex]:not([tabindex="-1"])',
      );
      (first ?? panelRef.current)?.focus();
    }, 0);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label={L({ en: 'Close dialog', ar: 'إغلاق النافذة' })}
        onClick={onClose}
        className="absolute inset-0 bg-emerald-deep/45 backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          'relative max-h-[92vh] w-full overflow-y-auto rounded-t-[24px] border border-hairline bg-white p-5 shadow-drawer sm:rounded-[24px]',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-[15px] font-bold text-emerald">{title}</h2>
            {description && <p className="mt-1 text-[11px] leading-relaxed text-stone">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="btn-icon h-8 w-8 shrink-0" aria-label={L({ en: 'Close', ar: 'إغلاق' })}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
        {footer && <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
  className,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="field-label">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-[10px] text-stone">{hint}</p>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[18px] border border-dashed border-hairline bg-ivory/60 px-6 py-10 text-center">
      {Icon && (
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sand text-gold-ink">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
      <p className="text-[12.5px] font-semibold text-ink">{title}</p>
      {body && <p className="max-w-sm text-[11px] leading-relaxed text-stone">{body}</p>}
      {action}
    </div>
  );
}

export function MiniBars({
  data,
  emptyLabel,
}: {
  data: Array<{ label: string; value: number; caption?: string }>;
  emptyLabel?: string;
}) {
  const { L } = useLocale();
  const max = Math.max(1, ...data.map((item) => item.value));
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) {
    return (
      <p className="px-5 py-8 text-center text-[11px] text-stone">
        {emptyLabel ?? L({ en: 'No activity in this period', ar: 'لا يوجد نشاط في هذه الفترة' })}
      </p>
    );
  }
  return (
    <div className="flex h-36 items-end gap-1.5 px-5 pb-3 pt-5">
      {data.map((item) => (
        <div key={item.label} className="group flex h-full flex-1 flex-col items-center justify-end gap-1">
          <span className="text-[9px] font-semibold tabular-nums text-stone opacity-0 transition group-hover:opacity-100">
            {item.value}
          </span>
          <div
            className="w-full rounded-t-[3px] bg-emerald/80 transition group-hover:bg-gold"
            style={{ height: `${Math.max(3, (item.value / max) * 100)}%` }}
            title={`${item.caption ?? item.label}: ${item.value}`}
          />
          <span className="text-[8.5px] text-stone">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div className={cx('flex flex-wrap gap-1 rounded-full border border-hairline bg-ivory p-1', className)}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChange(option.id)}
          className={cx(
            'rounded-full px-3 py-1.5 text-[10.5px] font-semibold transition',
            value === option.id ? 'bg-emerald text-ivory' : 'text-stone hover:text-emerald',
          )}
        >
          {option.label}
          {option.count !== undefined && (
            <span className={cx('ms-1.5 tabular-nums', value === option.id ? 'text-gold-soft' : 'text-stone/70')}>
              {option.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <input
      type="search"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="input-field h-9 max-w-xs py-1.5 text-[12px]"
      aria-label={placeholder}
    />
  );
}
