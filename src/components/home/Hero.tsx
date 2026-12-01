import { Link } from 'react-router-dom';
import { MapPin, Sparkles } from 'lucide-react';
import type { LightingMood } from '../../types';
import { useLocale } from '../../context/LocaleContext';
import Arrow from '../ui/Arrow';
import ResponsiveImage from '../ui/ResponsiveImage';
import LightingControl from './LightingControl';

interface Props {
  mood: LightingMood;
}

export default function Hero({ mood }: Props) {
  const { t } = useLocale();

  return (
    <section className="relative overflow-hidden bg-ivory">
      <div
        className="pointer-events-none absolute -top-40 end-[-10%] h-[520px] w-[520px] rounded-full opacity-60 blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(197,160,89,0.18), transparent 68%)' }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-[-18%] start-[-12%] h-[460px] w-[460px] rounded-full opacity-70 blur-3xl"
        style={{ background: 'radial-gradient(circle, rgba(14,59,46,0.10), transparent 70%)' }}
        aria-hidden="true"
      />
      <div className="weave pointer-events-none absolute inset-0 opacity-[0.35]" aria-hidden="true" />

      <div className="container-page relative grid items-center gap-10 pb-20 pt-10 sm:pt-14 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14 lg:pb-24 lg:pt-16">
        <div className="animate-fade-up">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-white/70 px-3 py-1.5 text-[10.5px] font-semibold text-gold-ink backdrop-blur">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {t('hero.locationBadge')}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-white/60 px-3 py-1.5 text-[10.5px] font-medium text-stone">
              <Sparkles className="h-3 w-3 text-gold" aria-hidden="true" />
              {t('hero.since')}
            </span>
          </div>

          <h1 className="mt-5 font-editorial text-[42px] font-medium leading-[1.02] tracking-[-0.015em] text-emerald sm:text-[56px] lg:text-[66px]">
            {t('hero.titleLine1')}
            <span className="mt-1 block italic text-terracotta">{t('hero.titleLine2')}</span>
            <span className="mt-1 block text-ink">{t('hero.titleAccent')}</span>
          </h1>

          <p className="mt-5 max-w-xl text-pretty text-[13px] leading-[1.9] text-stone sm:text-[14.5px]">
            {t('hero.subtitle')}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link to="/shop" className="btn-primary group">
              {t('common.shopSupplies')}
              <span className="transition-transform duration-300 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5">
                <Arrow className="h-4 w-4" />
              </span>
            </Link>
            <Link to="/birds" className="btn-outline">
              {t('common.exploreBirds')}
            </Link>
          </div>

          <dl className="mt-9 grid max-w-lg grid-cols-3 gap-4 border-t border-hairline pt-5">
            {[
              { value: '24', label: t('hero.statBirds') },
              { value: '1,900', label: t('hero.statClients') },
              { value: '12', label: t('hero.statYears') },
            ].map((stat) => (
              <div key={stat.label}>
                <dt className="sr-only">{stat.label}</dt>
                <dd>
                  <span className="block text-[22px] font-bold leading-none tabular-nums text-emerald sm:text-[26px]">
                    {stat.value}
                  </span>
                  <span className="mt-1.5 block text-[10.5px] leading-snug text-stone">{stat.label}</span>
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-7">
            <LightingControl mood={mood} />
          </div>
        </div>

        <div className="relative animate-fade-up [animation-delay:120ms]">
          <div
            className="mood-stage relative overflow-hidden rounded-t-[230px] rounded-b-[26px] border border-hairline bg-sand shadow-lift"
            data-mood={mood}
          >
            <div className="aspect-[4/5] w-full sm:aspect-[5/6] lg:aspect-[4/5]">
              <ResponsiveImage
                src="/images/hero-macaw.jpg"
                alt={
                  'A blue-and-gold macaw on a brass perch in the PawNest studio'
                }
                priority
                sizes="(min-width: 1024px) 620px, 100vw"
                className="mood-media h-full w-full object-cover"
              />
            </div>
            <div className="mood-scrim" aria-hidden="true" />
            <div className="pointer-events-none absolute inset-0 rounded-t-[230px] ring-1 ring-inset ring-white/20" aria-hidden="true" />
          </div>

          <div className="relative z-10 mx-3 -mt-14 rounded-2xl border border-gold/35 bg-ivory/95 p-4 shadow-lift backdrop-blur-md sm:absolute sm:bottom-5 sm:start-5 sm:mx-0 sm:mt-0 sm:w-[264px] sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-gold-ink">
                {t('hero.specTitle')}
              </p>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-[13px] font-bold text-ink">{t('hero.specBird')}</p>
            <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-hairline pt-3 text-[9.5px]">
              <div>
                <dt className="text-stone">{t('hero.specAgeLabel')}</dt>
                <dd className="mt-0.5 font-semibold text-ink">{t('hero.specAgeValue')}</dd>
              </div>
              <div>
                <dt className="text-stone">{t('hero.specSizeLabel')}</dt>
                <dd className="mt-0.5 font-semibold text-ink">{t('hero.specSizeValue')}</dd>
              </div>
              <div>
                <dt className="text-stone">{t('hero.specDietLabel')}</dt>
                <dd className="mt-0.5 font-semibold text-ink">{t('hero.specDietValue')}</dd>
              </div>
            </dl>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald px-2.5 py-1 text-[9px] font-semibold text-gold-soft">
              <span className="h-1 w-1 rounded-full bg-gold" aria-hidden="true" />
              {t('hero.specStatus')}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
