import { BadgeCheck, MessagesSquare, Stethoscope, Truck } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import BrandMark from '../brand/BrandMark';
import { trustPillars } from '../../data/content';

const ICONS = {
  vet: Stethoscope,
  delivery: Truck,
  guidance: MessagesSquare,
  brands: BadgeCheck,
} as const;

export default function StoryTrust() {
  const { t, L } = useLocale();

  return (
    <section className="bg-ivory py-16 sm:py-20">
      <div className="container-page">
        <div className="grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
          <div className="relative">
            <div className="overflow-hidden rounded-[24px] rounded-t-[170px] border border-hairline bg-sand">
              <div className="aspect-[4/5] sm:aspect-[6/5] lg:aspect-[4/5]">
                <img
                  src="/images/salon-interior.jpg"
                  alt={
                    'Inside the PawNest showroom in Al Hofuf with golden light'
                  }
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
            <div className="absolute -bottom-5 end-4 rounded-2xl border border-gold/40 bg-ivory px-5 py-3 shadow-lift sm:end-6">
              <p className="font-editorial text-[26px] leading-none text-emerald">2014</p>
              <p className="mt-1 text-[9.5px] uppercase tracking-[0.18em] text-stone">
                {'Al Hofuf · Al Ahsa'}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-3 flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-gold-ink">
              <span className="h-px w-7 bg-gold/60" aria-hidden="true" />
              {t('story.eyebrow')}
            </p>
            <h2 className="text-balance text-[26px] font-bold leading-[1.2] text-emerald sm:text-[34px]">
              {t('story.title')}
            </h2>
            <p className="mt-4 text-pretty text-[13px] leading-[1.9] text-stone">{t('story.paragraph1')}</p>
            <p className="mt-3 text-pretty text-[13px] leading-[1.9] text-stone">{t('story.paragraph2')}</p>

            <div className="mt-6 flex items-center gap-3 border-t border-hairline pt-5">
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-gold/40 bg-sand p-1.5">
                <BrandMark className="h-full w-full" />
              </span>
              <div>
                <p className="text-[12.5px] font-bold text-ink">{t('story.founder')}</p>
                <p className="text-[10.5px] text-stone">{t('story.founderTitle')}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-14 border-t border-hairline pt-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-[18px] font-bold text-emerald sm:text-[21px]">{t('story.pillarsTitle')}</h2>
            <p className="eyebrow">{t('story.pillarsEyebrow')}</p>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {trustPillars.map((pillar) => {
              const Icon = ICONS[pillar.id as keyof typeof ICONS] ?? BadgeCheck;
              return (
                <div
                  key={pillar.id}
                  className="group rounded-2xl border border-hairline bg-white p-5 transition duration-500 hover:border-gold/45 hover:shadow-card"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-mist text-emerald transition group-hover:bg-emerald group-hover:text-gold-soft">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3.5 text-[12.5px] font-bold leading-snug text-ink">{L(pillar.title)}</h3>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-stone">{L(pillar.description)}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
