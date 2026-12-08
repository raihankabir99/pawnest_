import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, MapPin, Sparkles } from 'lucide-react';
import type { LightingMood } from '../../types';
import { useLocale } from '../../context/LocaleContext';
import { useStorefrontConfig } from '../../lib/storefrontConfig';
import Arrow from '../ui/Arrow';
import ResponsiveImage from '../ui/ResponsiveImage';
import LightingControl from './LightingControl';

interface Props {
  mood: LightingMood;
}

export default function Hero({ mood }: Props) {
  const { t, L, isRTL } = useLocale();
  const { heroCarousel } = useStorefrontConfig();

  const visibleSlides = heroCarousel.slides.filter((slide) => slide.visible);
  const slides = visibleSlides.length > 0 ? visibleSlides : heroCarousel.slides.slice(0, 1);

  const [activeIndex, setActiveIndex] = useState(0);
  const [pausedByUser, setPausedByUser] = useState(false);

  const safeIndex = activeIndex >= slides.length ? 0 : activeIndex;
  const activeSlide = slides[safeIndex];

  useEffect(() => {
    if (slides.length <= 1 || !heroCarousel.autoplay || pausedByUser) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const delay = Math.max(2500, heroCarousel.intervalMs || 5500);
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, delay);

    return () => window.clearInterval(timer);
  }, [slides.length, heroCarousel.autoplay, heroCarousel.intervalMs, pausedByUser]);

  const goTo = (nextIndex: number) => {
    setPausedByUser(true);
    setActiveIndex(((nextIndex % slides.length) + slides.length) % slides.length);
  };

  const PrevIcon = isRTL ? ChevronRight : ChevronLeft;
  const NextIcon = isRTL ? ChevronLeft : ChevronRight;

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

        <div
          className="relative animate-fade-up [animation-delay:120ms]"
          onMouseEnter={() => setPausedByUser(true)}
          onFocus={() => setPausedByUser(true)}
          aria-roledescription="carousel"
          aria-label={L({ en: 'Featured species showcase', ar: 'معرض الأنواع المختارة' })}
        >
          <div
            className="mood-stage relative overflow-hidden rounded-t-[230px] rounded-b-[26px] border border-hairline bg-sand shadow-lift"
            data-mood={mood}
          >
            <div className="aspect-[4/5] w-full sm:aspect-[5/6] lg:aspect-[4/5]">
              {activeSlide && (
                <ResponsiveImage
                  key={activeSlide.id}
                  src={activeSlide.image}
                  alt={L(activeSlide.alt)}
                  priority
                  sizes="(min-width: 1024px) 620px, 100vw"
                  className="mood-media h-full w-full object-cover transition-opacity duration-500"
                />
              )}
            </div>
            <div className="mood-scrim" aria-hidden="true" />
            <div className="pointer-events-none absolute inset-0 rounded-t-[230px] ring-1 ring-inset ring-white/20" aria-hidden="true" />

            {slides.length > 1 && (
              <div className="absolute bottom-4 end-4 z-20 flex items-center gap-2 sm:bottom-5 sm:end-5">
                <button
                  type="button"
                  onClick={() => goTo(safeIndex - 1)}
                  aria-label={L({ en: 'Previous slide', ar: 'الشريحة السابقة' })}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-ivory/40 bg-emerald-deep/75 text-ivory backdrop-blur transition hover:bg-emerald-deep"
                >
                  <PrevIcon className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="flex items-center gap-1.5 rounded-full border border-ivory/30 bg-emerald-deep/65 px-2.5 py-1.5 backdrop-blur">
                  {slides.map((slide, index) => (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => goTo(index)}
                      aria-label={L({
                        en: `Slide ${index + 1}: ${slide.title.en}`,
                        ar: `الشريحة ${index + 1}: ${slide.title.ar ?? slide.title.en}`,
                      })}
                      aria-current={index === safeIndex ? 'true' : undefined}
                      className={`h-2 rounded-full transition-all ${
                        index === safeIndex
                          ? 'w-5 bg-gold'
                          : 'w-2 bg-ivory/45 hover:bg-ivory/80'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => goTo(safeIndex + 1)}
                  aria-label={L({ en: 'Next slide', ar: 'الشريحة التالية' })}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-ivory/40 bg-emerald-deep/75 text-ivory backdrop-blur transition hover:bg-emerald-deep"
                >
                  <NextIcon className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {activeSlide && (
            <div className="relative z-10 mx-3 -mt-14 rounded-2xl border border-gold/35 bg-ivory/95 p-4 shadow-lift backdrop-blur-md sm:absolute sm:bottom-5 sm:start-5 sm:mx-0 sm:mt-0 sm:w-[274px] sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-gold-ink">
                  {L(activeSlide.badge)}
                </p>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald" aria-hidden="true" />
              </div>
              <p className="mt-1.5 text-[13.5px] font-bold leading-snug text-ink">
                {L(activeSlide.title)}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-stone">
                {L(activeSlide.specLabel)} · {L(activeSlide.specDetail)}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-hairline pt-2.5">
                <Link
                  to={activeSlide.ctaHref || '/shop'}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald px-3 py-1.5 text-[10px] font-semibold text-gold-soft transition hover:bg-emerald-deep"
                >
                  <span>{L(activeSlide.ctaLabel)}</span>
                  <Arrow className="h-3 w-3" />
                </Link>
                {slides.length > 1 && (
                  <span className="text-[10px] font-semibold tabular-nums text-stone">
                    {safeIndex + 1} / {slides.length}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
