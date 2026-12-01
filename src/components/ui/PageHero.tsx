import type { ReactNode } from 'react';

interface Props {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: ReactNode;
}

export default function PageHero({ eyebrow, title, subtitle, children }: Props) {
  return (
    <section className="relative overflow-hidden border-b border-hairline bg-ivory">
      <div className="weave pointer-events-none absolute inset-0 opacity-30" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-24 end-[-6%] h-[320px] w-[320px] rounded-full opacity-70 blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(197,160,89,0.16), transparent 70%)' }}
        aria-hidden="true"
      />
      <div className="container-page relative py-10 sm:py-14">
        {eyebrow && (
          <p className="mb-3 flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-gold-ink">
            <span className="h-px w-7 bg-gold/60" aria-hidden="true" />
            {eyebrow}
          </p>
        )}
        <h1 className="max-w-3xl text-balance text-[30px] font-bold leading-[1.15] text-emerald sm:text-[40px]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-3 max-w-2xl text-pretty text-[13px] leading-relaxed text-stone sm:text-[14px]">
            {subtitle}
          </p>
        )}
        {children}
      </div>
    </section>
  );
}
