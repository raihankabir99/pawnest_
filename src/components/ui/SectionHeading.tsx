import { Link } from 'react-router-dom';
import Arrow from './Arrow';

interface Props {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  tone?: 'light' | 'dark';
  align?: 'start' | 'center';
  action?: { label: string; to: string };
}

export default function SectionHeading({
  eyebrow,
  title,
  subtitle,
  tone = 'light',
  align = 'start',
  action,
}: Props) {
  const dark = tone === 'dark';

  return (
    <div
      className={`flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between ${
        align === 'center' ? 'text-center sm:flex-col sm:items-center' : ''
      }`}
    >
      <div className={`max-w-2xl ${align === 'center' ? 'mx-auto' : ''}`}>
        {eyebrow && (
          <p className={`mb-3 flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.24em] ${align === 'center' ? 'justify-center' : ''} ${dark ? 'text-gold-soft' : 'text-gold-ink'}`}>
            <span className={`h-px w-7 ${dark ? 'bg-gold/50' : 'bg-gold/60'}`} aria-hidden="true" />
            {eyebrow}
          </p>
        )}
        <h2
          className={`text-balance text-[26px] font-bold leading-[1.2] sm:text-[34px] lg:text-[38px] ${
            dark ? 'text-ivory' : 'text-emerald'
          }`}
        >
          {title}
        </h2>
        {subtitle && (
          <p className={`mt-3 max-w-xl text-pretty text-[13px] leading-relaxed sm:text-[14px] ${dark ? 'text-ivory/70' : 'text-stone'}`}>
            {subtitle}
          </p>
        )}
      </div>

      {action && (
        <Link
          to={action.to}
          className={`group inline-flex shrink-0 items-center gap-2 self-start text-[12px] font-semibold transition sm:self-auto ${
            dark ? 'text-gold-soft hover:text-ivory' : 'text-emerald hover:text-gold-ink'
          } ${align === 'center' ? 'mx-auto' : ''}`}
        >
          {action.label}
          <span className="transition-transform duration-300 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5">
            <Arrow className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}
    </div>
  );
}
