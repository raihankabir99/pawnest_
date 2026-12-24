import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Pause, Play, Sparkles } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStorefrontConfig } from '../../lib/storefrontConfig';
import Arrow from '../ui/Arrow';
import ResponsiveImage from '../ui/ResponsiveImage';

export default function Hero() {
  const { t, L, isRTL } = useLocale();
  const { heroCarousel } = useStorefrontConfig();

  const visibleSlides = heroCarousel.slides.filter((slide) => slide.visible);
  const slides = visibleSlides.length > 0 ? visibleSlides : heroCarousel.slides.slice(0, 1);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isInteracting, setIsInteracting] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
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

  const goToSlide = (index: number) => {
    if (!hasMultipleSlides) return;
    setActiveIndex((index + slides.length) % slides.length);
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
    media.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      media.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!hasMultipleSlides || !heroCarousel.autoplay || isPaused || isInteracting || reducedMotion || !tabVisible) {
      return;
    }

    const delay = Math.max(5000, heroCarousel.intervalMs || 6000);
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, delay);

    return () => window.clearInterval(timer);
  }, [hasMultipleSlides, slides.length, heroCarousel.autoplay, heroCarousel.intervalMs, isPaused, isInteracting, reducedMotion, tabVisible]);

  return (
    <section
      className="relative overflow-hidden bg-ivory"
      onKeyDown={handleKeyDown}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Mobile borderless background slide with subtle dark scrim for readable contrast */}
      {activeSlide && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden lg:hidden" aria-hidden="true">
          <ResponsiveImage
            key={`mobile-${activeSlide.id}`}
            src={activeSlide.image}
            alt=""
            ariaHidden
            priority
            sizes="100vw"
            className="h-full w-full object-cover object-center transition-opacity duration-500"
          />
          <div
            className="absolute inset-0 bg-gradient-to-b from-emerald-deep/75 via-emerald-deep/55 to-emerald-deep/80"
            aria-hidden="true"
          />
        </div>
      )}

      {/* Desktop atmospheric accents */}
      <div
        className="pointer-events-none absolute -top-40 end-[-10%] hidden h-[520px] w-[520px] rounded-full opacity-60 blur-3xl lg:block"
        style={{ background: 'radial-gradient(circle, rgba(197,160,89,0.18), transparent 68%)' }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-[-18%] start-[-12%] hidden h-[460px] w-[460px] rounded-full opacity-70 blur-3xl lg:block"
        style={{ background: 'radial-gradient(circle, rgba(14,59,46,0.10), transparent 70%)' }}
        aria-hidden="true"
      />
      <div className="weave pointer-events-none absolute inset-0 hidden opacity-[0.35] lg:block" aria-hidden="true" />

      <div className="container-page relative grid items-center gap-10 pb-12 pt-9 sm:pb-16 sm:pt-12 lg:grid-cols-[1.04fr_0.96fr] lg:gap-14 lg:pb-20 lg:pt-14">
        <div className="min-w-0 animate-fade-up">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/55 bg-ivory/92 px-3 py-1.5 text-[10.5px] font-semibold text-gold-ink backdrop-blur lg:border-gold/45 lg:bg-white/75">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              {t('hero.locationBadge')}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory/25 bg-emerald-deep/65 px-3 py-1.5 text-[10.5px] font-medium text-ivory/95 backdrop-blur-sm lg:border-hairline lg:bg-white/65 lg:text-stone lg:backdrop-blur-none">
              <Sparkles className="h-3 w-3 shrink-0 text-gold" aria-hidden="true" />
              {t('hero.since')}
            </span>
          </div>

          <h1 className="mt-5 font-editorial text-[36px] font-medium leading-[1.06] tracking-[-0.015em] text-ivory drop-shadow-[0_2px_10px_rgba(8,42,32,0.45)] min-[390px]:text-[40px] sm:text-[54px] lg:text-[64px] lg:leading-[1.03] lg:text-emerald lg:drop-shadow-none">
            {t('hero.titleLine1')}
            <span className="mt-1 block italic text-gold-soft lg:text-terracotta">{t('hero.titleLine2')}</span>
            <span className="mt-1 block text-ivory/95 lg:text-ink">{t('hero.titleAccent')}</span>
          </h1>

          <p className="mt-4 max-w-xl text-pretty text-[13px] leading-[1.85] text-ivory/90 sm:mt-5 sm:text-[14.5px] sm:leading-[1.9] lg:text-stone">
            {t('hero.subtitle')}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-2.5 sm:gap-3">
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

          <div className="mt-8 max-w-lg border-t border-ivory/20 pt-5 sm:mt-9 lg:border-hairline">
            <dl className="grid grid-cols-2 items-start gap-x-4 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-6">
              <div className="min-w-0">
                <dt className="sr-only">{t('hero.statBirds')}</dt>
                <dd>
                  <span className="block text-[21px] font-bold leading-none tabular-nums text-gold-soft sm:text-[26px] lg:text-emerald">
                    24
                  </span>
                  <span className="mt-1.5 block text-[10.5px] leading-snug text-ivory/85 lg:text-stone">
                    {t('hero.statBirds')}
                  </span>
                </dd>
              </div>
              <div className="order-last col-span-2 min-w-0 border-t border-ivory/15 pt-3 sm:order-none sm:col-span-1 sm:border-e sm:border-s sm:border-t-0 sm:border-ivory/20 sm:px-5 sm:pt-0 lg:border-hairline">
                <dt className="sr-only">{t('hero.statClients')}</dt>
                <dd className="text-balance text-[12px] font-semibold leading-relaxed text-gold-soft sm:text-center lg:text-emerald">
                  <span className="sm:hidden">{t('hero.statClients')}</span>
                  <span className="hidden items-center justify-center gap-1.5 text-[18px] font-bold leading-none sm:inline-flex">
                    <MapPin className="h-5 w-5 shrink-0 text-gold-soft lg:text-gold-ink" aria-hidden="true" />
                    <span>{L({ en: 'Al Ahsa', ar: 'الأحساء' })}</span>
                  </span>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="sr-only">{t('hero.statYears')}</dt>
                <dd>
                  <span className="block text-[21px] font-bold leading-none tabular-nums text-gold-soft sm:text-[26px] lg:text-emerald">
                    12
                  </span>
                  <span className="mt-1.5 block text-[10.5px] leading-snug text-ivory/85 lg:text-stone">
                    {t('hero.statYears')}
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Desktop framed hero showcase & slide caption card */}
        <div
          className="relative hidden animate-fade-up [animation-delay:120ms] lg:block"
          onMouseEnter={() => setIsInteracting(true)}
          onMouseLeave={() => setIsInteracting(false)}
          onFocus={() => setIsInteracting(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setIsInteracting(false);
            }
          }}
          aria-roledescription="carousel"
          aria-label={L({ en: 'Featured species showcase', ar: 'معرض الأنواع المختارة' })}
        >
          <div className="relative overflow-hidden rounded-t-[230px] rounded-b-[26px] border border-hairline bg-sand shadow-card">
            <div className="aspect-[4/5]">
              {activeSlide && (
                <ResponsiveImage
                  key={activeSlide.id}
                  src={activeSlide.image}
                  alt={L(activeSlide.alt)}
                  priority
                  sizes="620px"
                  className="h-full w-full object-cover transition-opacity duration-500"
                />
              )}
            </div>
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-emerald-deep/45 via-emerald-deep/10 to-transparent"
              aria-hidden="true"
            />
            <div className="pointer-events-none absolute inset-0 rounded-t-[230px] ring-1 ring-inset ring-white/20" aria-hidden="true" />
          </div>

          {activeSlide && (
            <div className="absolute bottom-3.5 start-3.5 z-10 w-[252px] rounded-2xl border border-gold/25 bg-ivory/95 p-3.5 shadow-card backdrop-blur-md">
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gold-ink">
                {L(activeSlide.badge)}
              </p>
              <p className="mt-1 text-[13px] font-bold leading-snug text-ink">
                {L(activeSlide.title)}
              </p>
              <p className="mt-0.5 text-[10.5px] leading-snug text-stone">
                {L(activeSlide.specLabel)} · {L(activeSlide.specDetail)}
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-hairline pt-2">
                <Link
                  to={activeSlide.ctaHref || '/shop'}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald px-3 py-1 text-[10px] font-semibold text-gold-soft transition hover:bg-emerald-deep"
                >
                  <span>{L(activeSlide.ctaLabel)}</span>
                  <Arrow className="h-3 w-3" />
                </Link>
                {hasMultipleSlides && (
                  <span className="text-[10px] font-semibold tabular-nums text-stone" aria-live="polite">
                    {safeIndex + 1}/{slides.length}
                  </span>
                )}
              </div>
            </div>
          )}

          {hasMultipleSlides && (
            <div className="absolute bottom-3.5 end-3.5 z-10 flex items-center gap-1.5 rounded-full border border-ivory/25 bg-emerald-deep/80 p-1.5 backdrop-blur-md">
              {heroCarousel.autoplay && !reducedMotion && (
                <button
                  type="button"
                  onClick={() => setIsPaused((prev) => !prev)}
                  aria-pressed={isPaused}
                  aria-label={
                    isPaused
                      ? L({ en: 'Resume banner rotation', ar: 'استئناف تبديل الشرائح' })
                      : L({ en: 'Pause banner rotation', ar: 'إيقاف تبديل الشرائح' })
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-full text-ivory transition hover:bg-ivory/15 hover:text-gold-soft"
                >
                  {isPaused ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => goToSlide(safeIndex - 1)}
                aria-label={L({ en: 'Previous banner', ar: 'الشريحة السابقة' })}
                className="flex h-8 w-8 items-center justify-center rounded-full text-ivory transition hover:bg-ivory/15 hover:text-gold-soft"
              >
                <span className="inline-flex rotate-180">
                  <Arrow className="h-3.5 w-3.5" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => goToSlide(safeIndex + 1)}
                aria-label={L({ en: 'Next banner', ar: 'الشريحة التالية' })}
                className="flex h-8 w-8 items-center justify-center rounded-full text-ivory transition hover:bg-ivory/15 hover:text-gold-soft"
              >
                <Arrow className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {hasMultipleSlides && (
          <div className="flex items-center justify-between gap-3 border-t border-ivory/15 pt-3 lg:hidden">
            <span className="truncate text-[11px] font-medium text-ivory/90">
              {activeSlide ? L(activeSlide.title) : ''}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {heroCarousel.autoplay && !reducedMotion && (
                <button
                  type="button"
                  onClick={() => setIsPaused((prev) => !prev)}
                  aria-pressed={isPaused}
                  aria-label={
                    isPaused
                      ? L({ en: 'Resume banner rotation', ar: 'استئناف تبديل الشرائح' })
                      : L({ en: 'Pause banner rotation', ar: 'إيقاف تبديل الشرائح' })
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-ivory/25 bg-emerald-deep/65 text-ivory"
                >
                  {isPaused ? (
                    <Play className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => goToSlide(safeIndex - 1)}
                aria-label={L({ en: 'Previous banner', ar: 'الشريحة السابقة' })}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-ivory/25 bg-emerald-deep/65 text-ivory"
              >
                <span className="inline-flex rotate-180">
                  <Arrow className="h-3 w-3" />
                </span>
              </button>
              <span className="min-w-[28px] text-center text-[10.5px] font-semibold tabular-nums text-gold-soft" aria-live="polite">
                {safeIndex + 1}/{slides.length}
              </span>
              <button
                type="button"
                onClick={() => goToSlide(safeIndex + 1)}
                aria-label={L({ en: 'Next banner', ar: 'الشريحة التالية' })}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-ivory/25 bg-emerald-deep/65 text-ivory"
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
