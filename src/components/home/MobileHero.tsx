import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Sparkles } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import {
  getActiveMobileHeroSlides,
  resolveMobileHeroObjectPosition,
  shouldRotateMobileHero,
} from '../../lib/mobileHeroRules.mjs';
import type { MobileHeroCarouselConfig } from '../../types';
import Arrow from '../ui/Arrow';

/**
 * Independent phone-only Hero Carousel (below 768px).
 *
 * It reads only `mobileHeroCarousel` and shares the existing global Hero copy
 * (headline, subtitle, buttons, trust stats). It has its own timer, state,
 * layout, and image focal point, so it cannot change the tablet/desktop Hero.
 */
export default function MobileHero({ config }: { config: MobileHeroCarouselConfig }) {
  const { t, L, isRTL } = useLocale();
  const slides = getActiveMobileHeroSlides(config);
  const durationSeconds = Number.isFinite(Number(config.durationSeconds))
    ? Number(config.durationSeconds)
    : 5;

  const [activeIndex, setActiveIndex] = useState(0);
  const [timerCycle, setTimerCycle] = useState(0);
  const [isInteracting, setIsInteracting] = useState(false);
  const [failedId, setFailedId] = useState<string | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );

  const safeIndex = activeIndex >= slides.length ? 0 : activeIndex;
  const activeSlide = slides[safeIndex];
  const hasMultipleSlides = slides.length > 1;
  const slideCount = slides.length;

  useEffect(() => {
    if (activeIndex >= slideCount) setActiveIndex(0);
  }, [activeIndex, slideCount]);

  useEffect(() => {
    setFailedId(null);
  }, [activeSlide?.id, activeSlide?.image]);

  const goToSlide = (index: number) => {
    if (!hasMultipleSlides) return;
    setActiveIndex(((index % slideCount) + slideCount) % slideCount);
    setTimerCycle((cycle) => cycle + 1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!hasMultipleSlides) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToSlide(safeIndex + (isRTL ? -1 : 1));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToSlide(safeIndex + (isRTL ? 1 : -1));
    }
  };

  const handleTouchStart = (event: TouchEvent<HTMLElement>) => {
    if (!hasMultipleSlides) return;
    touchStartXRef.current = event.touches[0]?.clientX ?? null;
    setIsInteracting(true);
  };

  const handleTouchEnd = (event: TouchEvent<HTMLElement>) => {
    if (!hasMultipleSlides) return;
    const startX = touchStartXRef.current;
    const endX = event.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    setIsInteracting(false);
    if (startX === null || endX === null) return;
    const delta = endX - startX;
    if (Math.abs(delta) < 48) return;
    const direction = delta < 0 ? 1 : -1;
    goToSlide(safeIndex + (isRTL ? -direction : direction));
  };

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    const onVisibilityChange = () => setTabVisible(document.visibilityState === 'visible');

    setReducedMotion(media.matches);
    setTabVisible(document.visibilityState === 'visible');
    media.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      media.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // One timer only. Manual navigation bumps timerCycle, so the next slide waits
  // for a full independent mobile duration. Cleanup clears on every change.
  useEffect(() => {
    if (
      !shouldRotateMobileHero({
        slideCount,
        reducedMotion,
        tabVisible,
        isInteracting,
      })
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % slideCount);
    }, Math.max(1, durationSeconds) * 1000);

    return () => window.clearTimeout(timer);
  }, [activeIndex, timerCycle, slideCount, durationSeconds, reducedMotion, tabVisible, isInteracting]);

  return (
    <section
      className="relative overflow-hidden bg-ivory"
      data-mobile-hero="true"
      aria-roledescription="carousel"
      aria-label={L({ en: 'Mobile hero carousel', ar: 'واجهة الجوال المتحركة' })}
      onKeyDown={handleKeyDown}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {activeSlide && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {activeSlide.image && failedId !== activeSlide.id ? (
            <img
              key={`${activeSlide.id}-${activeSlide.image}`}
              src={activeSlide.image}
              alt={activeSlide.alt ? L(activeSlide.alt) : ''}
              loading="eager"
              decoding="sync"
              {...({ fetchpriority: 'high' } as Record<string, string>)}
              className={`h-full w-full object-cover ${
                reducedMotion ? '' : 'transition-opacity duration-500'
              }`}
              style={{ objectPosition: resolveMobileHeroObjectPosition(activeSlide.objectPosition) }}
              onError={() => setFailedId(activeSlide.id)}
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-b from-emerald-deep via-emerald to-emerald-deep" />
          )}
          <div
            className="absolute inset-0 bg-gradient-to-b from-emerald-deep/75 via-emerald-deep/55 to-emerald-deep/80"
            aria-hidden="true"
          />
        </div>
      )}

      <div className="container-page relative grid items-center gap-8 pb-10 pt-7 sm:pb-12 sm:pt-10">
        <div className="min-w-0 animate-fade-up">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/55 bg-ivory/92 px-3 py-1.5 text-[10.5px] font-semibold text-gold-ink backdrop-blur">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              {t('hero.locationBadge')}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory/25 bg-emerald-deep/65 px-3 py-1.5 text-[10.5px] font-medium text-ivory/95 backdrop-blur-sm">
              <Sparkles className="h-3 w-3 shrink-0 text-gold" aria-hidden="true" />
              {t('hero.since')}
            </span>
          </div>

          <h1 className="mt-4 font-editorial text-[36px] font-medium leading-[1.06] tracking-[-0.015em] text-ivory drop-shadow-[0_2px_10px_rgba(8,42,32,0.45)] min-[390px]:text-[40px] sm:text-[54px]">
            {t('hero.titleLine1')}
            <span className="mt-1 block italic text-gold-soft">{t('hero.titleLine2')}</span>
            <span className="mt-1 block text-ivory/95">{t('hero.titleAccent')}</span>
          </h1>

          <p className="mt-3.5 max-w-xl text-pretty text-[13px] leading-[1.85] text-ivory/90 sm:mt-4 sm:text-[14.5px] sm:leading-[1.9]">
            {t('hero.subtitle')}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
            <Link
              to="/shop"
              className="btn-primary group min-h-[44px] max-lg:bg-gold max-lg:text-emerald-deep max-lg:hover:bg-gold-soft"
            >
              {t('common.shopSupplies')}
              <span className="transition-transform duration-300 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5">
                <Arrow className="h-4 w-4" />
              </span>
            </Link>
            <Link
              to="/birds"
              className="btn-outline min-h-[44px] max-lg:border-ivory/50 max-lg:bg-emerald-deep/40 max-lg:text-ivory max-lg:backdrop-blur-sm max-lg:hover:border-ivory max-lg:hover:bg-ivory max-lg:hover:text-emerald-deep"
            >
              {t('common.exploreBirds')}
            </Link>
          </div>

          <div className="mt-7 max-w-lg border-t border-ivory/20 pt-4 sm:mt-8">
            <dl className="grid grid-cols-2 items-start gap-x-4 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-6">
              <div className="min-w-0">
                <dt className="sr-only">{t('hero.statBirds')}</dt>
                <dd>
                  <span className="block text-[21px] font-bold leading-none tabular-nums text-gold-soft sm:text-[26px]">
                    24
                  </span>
                  <span className="mt-1.5 block text-[10.5px] leading-snug text-ivory/85">
                    {t('hero.statBirds')}
                  </span>
                </dd>
              </div>
              <div className="order-last col-span-2 min-w-0 border-t border-ivory/15 pt-3 sm:order-none sm:col-span-1 sm:border-e sm:border-s sm:border-t-0 sm:border-ivory/20 sm:px-5 sm:pt-0">
                <dt className="sr-only">{t('hero.statClients')}</dt>
                <dd className="text-balance text-[12px] font-semibold leading-relaxed text-gold-soft sm:text-center">
                  <span className="sm:hidden">{t('hero.statClients')}</span>
                  <span className="hidden items-center justify-center gap-1.5 text-[18px] font-bold leading-none sm:inline-flex">
                    <MapPin className="h-5 w-5 shrink-0 text-gold-soft" aria-hidden="true" />
                    <span>{L({ en: 'Al Ahsa', ar: 'الأحساء' })}</span>
                  </span>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="sr-only">{t('hero.statYears')}</dt>
                <dd>
                  <span className="block text-[21px] font-bold leading-none tabular-nums text-gold-soft sm:text-[26px]">
                    12
                  </span>
                  <span className="mt-1.5 block text-[10.5px] leading-snug text-ivory/85">
                    {t('hero.statYears')}
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {hasMultipleSlides && (
          <div className="flex items-center justify-between gap-3 border-t border-ivory/15 pt-3">
            <div className="flex items-center gap-1" aria-label={L({ en: 'Choose a mobile slide', ar: 'اختر شريحة الجوال' })}>
              {slides.map((slide, index) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => goToSlide(index)}
                  aria-label={L({
                    en: `Show mobile slide ${index + 1}`,
                    ar: `عرض شريحة الجوال ${index + 1}`,
                  })}
                  aria-current={index === safeIndex ? 'true' : undefined}
                  className="flex h-11 min-w-[22px] items-center justify-center px-1"
                >
                  <span
                    className={`block h-2 rounded-full transition-all ${
                      index === safeIndex ? 'w-5 bg-gold-soft' : 'w-2 bg-ivory/45'
                    }`}
                  />
                </button>
              ))}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => goToSlide(safeIndex - 1)}
                aria-label={L({ en: 'Previous mobile slide', ar: 'شريحة الجوال السابقة' })}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-ivory/25 bg-emerald-deep/65 text-ivory"
              >
                <span className="inline-flex rotate-180">
                  <Arrow className="h-3 w-3" />
                </span>
              </button>
              <span
                className="min-w-[28px] text-center text-[10.5px] font-semibold tabular-nums text-gold-soft"
                aria-live="polite"
              >
                {safeIndex + 1}/{slides.length}
              </span>
              <button
                type="button"
                onClick={() => goToSlide(safeIndex + 1)}
                aria-label={L({ en: 'Next mobile slide', ar: 'شريحة الجوال التالية' })}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-ivory/25 bg-emerald-deep/65 text-ivory"
              >
                <Arrow className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
