import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Sparkles } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { CAROUSEL_AUTOPLAY_MS } from '../../lib/carouselConfig.mjs';
import { useStorefrontConfig } from '../../lib/storefrontConfig';
import { categoryLabels, productById } from '../../data/products';
import Arrow from '../ui/Arrow';
import ResponsiveImage from '../ui/ResponsiveImage';
import {
  getMobileFallbackCandidates,
  isValidHeroImageSrc,
  resolveMobileImageObjectClass,
  resolveMobileImageTone,
  resolveMobileLightScrimClass,
  resolveSlideMobileFrames,
} from '../../lib/mobileHeroImages.mjs';
import HeroBotanicalLeaves from './HeroBotanicalLeaves';

const DEFAULT_HERO_BIRD_IMAGE = '/images/hero-macaw.jpg';
const DEFAULT_HERO_NUTRITION_IMAGE = '/images/nutrition-bowls.jpg';
const DEFAULT_HERO_HABITAT_IMAGE = '/images/habitat-tower.jpg';

export default function Hero() {
  const { t, L, isRTL } = useLocale();
  const { heroCarousel } = useStorefrontConfig();

  const visibleSlides = heroCarousel.slides.filter((slide) => slide.visible);
  const slides = visibleSlides.length > 0 ? visibleSlides : heroCarousel.slides.slice(0, 1);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isInteracting, setIsInteracting] = useState(false);
  const [userStopped, setUserStopped] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches,
  );

  const safeIndex = activeIndex >= slides.length ? 0 : activeIndex;
  const activeSlide = slides[safeIndex];
  const hasMultipleSlides = slides.length > 1;
  const slideMobileFrames = resolveSlideMobileFrames(activeSlide);
  const mobileCandidates = getMobileFallbackCandidates(slideMobileFrames, activeSlide?.image);

  // Rotate each slide's mobile portrait collection when that slide comes back
  // around on the existing single carousel timer (never adds a second timer).
  const [slideFrameCounts, setSlideFrameCounts] = useState<Record<string, number>>(() =>
    activeSlide?.id ? { [activeSlide.id]: 0 } : {},
  );
  const [failedMobileSrcs, setFailedMobileSrcs] = useState<string[]>([]);
  const prevSlideIdRef = useRef<string | null>(activeSlide?.id ?? null);

  useEffect(() => {
    const id = activeSlide?.id ?? null;
    if (id && prevSlideIdRef.current !== id) {
      setSlideFrameCounts((prev) => ({
        ...prev,
        [id]: prev[id] === undefined ? 0 : prev[id] + 1,
      }));
    }
    prevSlideIdRef.current = id;
  }, [activeSlide?.id]);

  useEffect(() => {
    setFailedMobileSrcs([]);
  }, [heroCarousel.slides]);

  const activeFrameOffset =
    activeSlide && slideMobileFrames.length > 0
      ? (slideFrameCounts[activeSlide.id] ?? 0) % slideMobileFrames.length
      : 0;
  const rotatedMobileCandidates =
    mobileCandidates.length > 1 && activeFrameOffset > 0
      ? [
          ...slideMobileFrames.slice(activeFrameOffset),
          ...slideMobileFrames.slice(0, activeFrameOffset),
          ...mobileCandidates.slice(slideMobileFrames.length),
        ]
      : mobileCandidates;
  const activeMobileImage =
    rotatedMobileCandidates.find((src) => !failedMobileSrcs.includes(src)) ??
    activeSlide?.image ??
    '';
  const activeMobileObjectClass = resolveMobileImageObjectClass(activeMobileImage, activeSlide);
  const activeMobileLightScrimClass = resolveMobileLightScrimClass(activeMobileImage);
  const hasLightMobileHero =
    !isDesktop && resolveMobileImageTone(activeMobileImage, activeSlide) === 'light';

  // Desktop Panel 1 always resolves to the Admin-configured Birds slide (never
  // blindly falling back to activeSlide, which may be aquarium or tortoise).
  const birdsSlide =
    slides.find((slide) => slide.speciesKey === 'birds') ??
    heroCarousel.slides.find((slide) => slide.speciesKey === 'birds');
  const configuredBirdSrc =
    birdsSlide && isValidHeroImageSrc(birdsSlide.image) ? birdsSlide.image.trim() : DEFAULT_HERO_BIRD_IMAGE;
  const [birdFallback, setBirdFallback] = useState(false);
  const heroBirdSrc = birdFallback ? DEFAULT_HERO_BIRD_IMAGE : configuredBirdSrc;
  const heroBirdAlt = birdsSlide
    ? L(birdsSlide.alt)
    : L({ en: 'Scarlet macaw perched in the PawNest sanctuary', ar: 'ببغاء مكاو سكارليت في ملاذ باونست' });
  const featuredNutrition = productById('cold-pressed-grey-pellets');

  const goToSlide = (index: number) => {
    if (!hasMultipleSlides) return;
    setUserStopped(true);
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
    const desktopMedia = window.matchMedia('(min-width: 1024px)');
    const onMotionChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    const onDesktopChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    const onVisibilityChange = () => setTabVisible(document.visibilityState === 'visible');

    setReducedMotion(media.matches);
    setIsDesktop(desktopMedia.matches);
    media.addEventListener('change', onMotionChange);
    desktopMedia.addEventListener('change', onDesktopChange);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      media.removeEventListener('change', onMotionChange);
      desktopMedia.removeEventListener('change', onDesktopChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    setBirdFallback(false);
  }, [configuredBirdSrc]);

  useEffect(() => {
    if (
      isDesktop ||
      !hasMultipleSlides ||
      !heroCarousel.autoplay ||
      userStopped ||
      isInteracting ||
      reducedMotion ||
      !tabVisible
    ) {
      return;
    }

    const delay = Math.max(5000, heroCarousel.intervalMs || CAROUSEL_AUTOPLAY_MS.hero);
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, delay);

    return () => window.clearInterval(timer);
  }, [isDesktop, hasMultipleSlides, slides.length, heroCarousel.autoplay, heroCarousel.intervalMs, userStopped, isInteracting, reducedMotion, tabVisible]);

  return (
    <section
      className="relative overflow-hidden bg-ivory"
      onKeyDown={handleKeyDown}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Mobile/Tablet borderless background slide with contrast veil tuned to the active image */}
      {activeSlide && !isDesktop && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden lg:hidden" aria-hidden="true">
          <ResponsiveImage
            key={`mobile-${activeSlide.id}-${activeMobileImage}`}
            src={activeMobileImage}
            alt=""
            ariaHidden
            priority={safeIndex === 0}
            sizes="100vw"
            className={`h-full w-full object-cover transition-opacity duration-200 ${activeMobileObjectClass}`}
            onError={() => {
              if (!activeMobileImage) return;
              setFailedMobileSrcs((prev) =>
                prev.includes(activeMobileImage) ? prev : [...prev, activeMobileImage],
              );
            }}
          />
          {hasLightMobileHero ? (
            <div
              className={`absolute inset-0 ${activeMobileLightScrimClass}`}
              aria-hidden="true"
            />
          ) : (
            <div
              className="absolute inset-0 bg-gradient-to-b from-emerald-deep/75 via-emerald-deep/55 to-emerald-deep/80"
              aria-hidden="true"
            />
          )}
        </div>
      )}

      {/* Desktop warm ivory surface with subtle botanical outlines */}
      <HeroBotanicalLeaves />
      <div className="weave pointer-events-none absolute inset-0 hidden opacity-[0.22] lg:block" aria-hidden="true" />

      <div className="container-page relative grid items-center gap-10 pb-12 pt-9 sm:pb-16 sm:pt-12 max-lg:gap-7 max-lg:pb-24 max-lg:pt-9 sm:max-lg:pb-20 lg:grid-cols-[0.94fr_1.06fr] lg:gap-10 lg:pb-14 lg:pt-10 xl:grid-cols-[0.92fr_1.08fr] xl:gap-14 xl:pb-16 xl:pt-12">
        <div className="min-w-0 animate-fade-up">
          <div className="flex flex-wrap items-center gap-2 max-lg:justify-center sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/55 bg-ivory/95 px-3 py-1.5 text-[10.5px] font-semibold text-gold-ink backdrop-blur lg:border-gold/45 lg:bg-white/75">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              {t('hero.locationBadge')}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10.5px] font-medium lg:border-hairline lg:bg-white/65 lg:text-stone lg:backdrop-blur-none ${
                hasLightMobileHero
                  ? 'border-hairline bg-ivory/85 text-stone backdrop-blur-sm'
                  : 'border-ivory/25 bg-emerald-deep/65 text-ivory/95 backdrop-blur-sm'
              }`}
            >
              <Sparkles className="h-3 w-3 shrink-0 text-gold" aria-hidden="true" />
              {t('hero.since')}
            </span>
          </div>

          <h1
            className={`mt-5 font-editorial text-[36px] font-medium leading-[1.06] tracking-[-0.015em] min-[390px]:text-[40px] sm:text-[54px] lg:text-[50px] lg:leading-[1.03] lg:text-emerald lg:drop-shadow-none xl:text-[64px] max-lg:mx-auto max-lg:max-w-[22rem] max-lg:text-center max-lg:leading-[1.08] sm:max-lg:max-w-[36rem] rtl:max-lg:mt-2 rtl:max-lg:text-[32px] rtl:max-lg:!leading-[1.08] sm:rtl:max-lg:text-[37px] ${
              hasLightMobileHero
                ? 'text-emerald drop-shadow-none max-lg:text-[#1f3a2e]'
                : 'text-ivory drop-shadow-[0_2px_10px_rgba(8,42,32,0.45)]'
            }`}
          >
            {t('hero.titleLine1')}
            <span
              className={`mt-1 block italic lg:text-terracotta ${
                hasLightMobileHero
                  ? 'text-terracotta max-lg:not-italic max-lg:text-[#b6954c]'
                  : 'text-gold-soft'
              }`}
            >
              {t('hero.titleLine2')}
            </span>
            <span
              className={`mt-1 block lg:text-ink ${
                hasLightMobileHero ? 'text-ink max-lg:text-[#1f3a2e]' : 'text-ivory/95'
              }`}
            >
              {t('hero.titleAccent')}
            </span>
          </h1>

          <p
            className={`mt-4 max-w-xl text-pretty text-[13px] leading-[1.85] sm:mt-5 sm:text-[14.5px] sm:leading-[1.9] lg:max-w-xl lg:text-stone max-lg:max-w-[50%] max-lg:text-start max-lg:text-[12.5px] max-lg:leading-[1.75] ltr:max-lg:mt-4 ltr:max-lg:max-w-[52%] ltr:max-lg:border-s-2 ltr:max-lg:ps-3 ltr:max-lg:text-[12.5px] ltr:max-lg:leading-[1.55] ltr:max-lg:tracking-[-0.005em] min-[390px]:ltr:max-lg:text-[13px] min-[390px]:ltr:max-lg:leading-[1.58] rtl:max-lg:ms-auto sm:max-lg:max-w-[46%] sm:max-lg:text-[14px] sm:ltr:max-lg:max-w-[46%] sm:ltr:max-lg:ps-3.5 sm:ltr:max-lg:text-[14px] sm:ltr:max-lg:leading-relaxed ${
              hasLightMobileHero
                ? 'font-medium text-ink/90 max-lg:font-semibold max-lg:text-[#1f3a2e] ltr:max-lg:border-[#b6954c]/75 ltr:max-lg:text-[#1a3328]'
                : 'text-ivory/90 ltr:max-lg:border-gold-soft/75 ltr:max-lg:text-ivory/95'
            }`}
          >
            {!isRTL ? (
              <>
                <span className="lg:hidden">{t('hero.mobileSubtitle')}</span>
                <span className="hidden lg:inline">{t('hero.subtitle')}</span>
              </>
            ) : (
              t('hero.subtitle')
            )}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-2.5 max-lg:justify-center sm:gap-3">
            <Link
              to="/shop"
              className={`btn-primary group min-h-[44px] max-lg:whitespace-nowrap max-lg:px-4 max-lg:py-3 max-lg:text-[12.5px] ${
                hasLightMobileHero
                  ? 'max-lg:bg-[#b6954c] max-lg:text-ivory max-lg:hover:bg-[#a4843f]'
                  : 'max-lg:bg-gold max-lg:text-emerald-deep max-lg:hover:bg-gold-soft'
              }`}
            >
              {t('common.shopSupplies')}
              <span className="transition-transform duration-300 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5">
                <Arrow className="h-4 w-4" />
              </span>
            </Link>
            <Link
              to="/birds"
              className={`btn-outline min-h-[44px] max-lg:whitespace-nowrap max-lg:px-4 max-lg:py-3 max-lg:text-[12.5px] ${
                hasLightMobileHero
                  ? 'max-lg:border-[#1f3a2e] max-lg:bg-[#1f3a2e] max-lg:text-ivory max-lg:hover:border-[#1f3a2e] max-lg:hover:bg-[#14281f] max-lg:hover:text-ivory'
                  : 'max-lg:border-ivory/50 max-lg:bg-emerald-deep/40 max-lg:text-ivory max-lg:backdrop-blur-sm max-lg:hover:border-ivory max-lg:hover:bg-ivory max-lg:hover:text-emerald-deep'
              }`}
            >
              {t('common.exploreBirds')}
            </Link>
          </div>

          <div
            className={`mt-8 max-w-lg border-t pt-5 sm:mt-9 lg:border-hairline max-lg:mt-7 max-lg:max-w-none max-lg:border-t-0 max-lg:pt-0 sm:max-lg:pe-28 ${
              hasLightMobileHero ? 'border-emerald/15' : 'border-ivory/20'
            }`}
          >
            <dl className="grid grid-cols-2 items-start gap-x-4 gap-y-3 max-lg:items-stretch max-lg:gap-x-3 max-lg:gap-y-0 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-6">
              <div
                className={`min-w-0 max-lg:rounded-[18px] max-lg:border max-lg:p-4 max-lg:shadow-[0_16px_34px_-24px_rgba(8,42,32,0.28)] max-lg:backdrop-blur-md sm:max-lg:p-5 ${
                  hasLightMobileHero
                    ? 'max-lg:border-white/70 max-lg:bg-[#f8f6f0]/85'
                    : 'max-lg:border-ivory/20 max-lg:bg-emerald-deep/55'
                }`}
              >
                <dt className="sr-only">{t('hero.statBirds')}</dt>
                <dd>
                  <span
                    className={`block text-[21px] font-bold leading-none tabular-nums max-lg:text-[27px] sm:max-lg:text-[30px] lg:text-[26px] lg:text-emerald ${
                      hasLightMobileHero ? 'text-emerald max-lg:text-[#b6954c]' : 'text-gold-soft'
                    }`}
                  >
                    24
                  </span>
                  <span
                    className={`mt-1.5 block text-[10.5px] leading-snug lg:text-stone max-lg:mt-2 max-lg:text-[12.5px] max-lg:leading-tight sm:max-lg:text-[13.5px] ${
                      hasLightMobileHero
                        ? 'font-medium text-ink/80 max-lg:font-semibold max-lg:text-[#1f3a2e]'
                        : 'text-ivory/85'
                    }`}
                  >
                    {t('hero.statBirds')}
                  </span>
                </dd>
              </div>
              <div
                className={`order-last col-span-2 min-w-0 border-t pt-3 sm:order-none sm:col-span-1 sm:border-e sm:border-s sm:border-t-0 sm:px-5 sm:pt-0 lg:border-hairline max-lg:hidden ${
                  hasLightMobileHero ? 'border-emerald/15 sm:border-emerald/15' : 'border-ivory/15 sm:border-ivory/20'
                }`}
              >
                <dt className="sr-only">{t('hero.statClients')}</dt>
                <dd
                  className={`text-balance text-[12px] font-semibold leading-relaxed sm:text-center lg:text-emerald ${
                    hasLightMobileHero ? 'text-emerald' : 'text-gold-soft'
                  }`}
                >
                  <span className="sm:hidden">{t('hero.statClients')}</span>
                  <span className="hidden items-center justify-center gap-1.5 text-[18px] font-bold leading-none sm:inline-flex">
                    <MapPin
                      className={`h-5 w-5 shrink-0 lg:text-gold-ink ${
                        hasLightMobileHero ? 'text-gold-ink' : 'text-gold-soft'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{L({ en: 'Al Ahsa', ar: 'الأحساء' })}</span>
                  </span>
                </dd>
              </div>
              <div
                className={`min-w-0 max-lg:rounded-[18px] max-lg:border max-lg:p-4 max-lg:shadow-[0_16px_34px_-24px_rgba(8,42,32,0.28)] max-lg:backdrop-blur-md sm:max-lg:p-5 ${
                  hasLightMobileHero
                    ? 'max-lg:border-white/70 max-lg:bg-[#f8f6f0]/85'
                    : 'max-lg:border-ivory/20 max-lg:bg-emerald-deep/55'
                }`}
              >
                <dt className="sr-only">{t('hero.statYears')}</dt>
                <dd>
                  <span
                    className={`block text-[21px] font-bold leading-none tabular-nums max-lg:text-[27px] sm:max-lg:text-[30px] lg:text-[26px] lg:text-emerald ${
                      hasLightMobileHero ? 'text-emerald max-lg:text-[#b6954c]' : 'text-gold-soft'
                    }`}
                  >
                    12
                  </span>
                  <span
                    className={`mt-1.5 block text-[10.5px] leading-snug lg:text-stone max-lg:mt-2 max-lg:text-[12.5px] max-lg:leading-tight sm:max-lg:text-[13.5px] ${
                      hasLightMobileHero
                        ? 'font-medium text-ink/80 max-lg:font-semibold max-lg:text-[#1f3a2e]'
                        : 'text-ivory/85'
                    }`}
                  >
                    {t('hero.statYears')}
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Desktop three-image asymmetric editorial composition */}
        <div
          className="relative hidden animate-fade-up [animation-delay:120ms] lg:block"
          aria-label={L({ en: 'Featured species, nutrition, and habitats', ar: 'الأنواع والتغذية والموائل المختارة' })}
        >
          {isDesktop && (
            <div className="grid grid-cols-12 items-start gap-y-4 pt-3 xl:gap-y-5 xl:pt-4">
              {/* Panel 1 — Main Bird (largest, upper-right visual focus) */}
              <div className="relative z-10 col-span-7 col-start-6 row-start-1">
                <Link
                  to="/birds"
                  className="absolute -top-3 start-4 z-30 inline-flex items-center rounded-full border border-hairline bg-ivory/95 px-3.5 py-1.5 text-[10.5px] font-semibold leading-none text-ink shadow-[0_8px_20px_-10px_rgba(8,42,32,0.28)] backdrop-blur-sm transition hover:border-gold/50 hover:bg-white hover:text-emerald xl:px-4 xl:text-[11px]"
                >
                  {L(categoryLabels['rare-parrots'])}
                </Link>
                <figure className="overflow-hidden rounded-[24px] border border-white/85 bg-sand shadow-[0_26px_54px_-28px_rgba(8,42,32,0.34)] ring-1 ring-gold/15 xl:rounded-[28px]">
                  <div className="aspect-[11/10]">
                    <ResponsiveImage
                      src={heroBirdSrc}
                      alt={heroBirdAlt}
                      priority
                      sizes="(min-width: 1280px) 380px, 32vw"
                      className="h-full w-full object-cover object-[50%_22%]"
                      onError={() => {
                        if (!birdFallback) setBirdFallback(true);
                      }}
                    />
                  </div>
                </figure>
              </div>

              {/* Panel 2 — Pet Food / Nutrition (medium, middle-left) */}
              <div className="relative z-20 col-span-5 col-start-1 row-start-1 -mb-10 -me-5 self-end xl:-mb-14 xl:-me-8">
                <Link
                  to="/shop?category=food-nutrition"
                  className="absolute -top-3 start-4 z-30 inline-flex items-center rounded-full border border-hairline bg-ivory/95 px-3.5 py-1.5 text-[10.5px] font-semibold leading-none text-ink shadow-[0_8px_20px_-10px_rgba(8,42,32,0.28)] backdrop-blur-sm transition hover:border-gold/50 hover:bg-white hover:text-emerald xl:px-4 xl:text-[11px]"
                >
                  {L(categoryLabels['food-nutrition'])}
                </Link>
                <figure className="overflow-hidden rounded-[22px] border border-white/85 bg-sand shadow-[0_24px_48px_-24px_rgba(8,42,32,0.28)] ring-1 ring-gold/15 xl:rounded-[26px]">
                  <div className="aspect-[6/5]">
                    <ResponsiveImage
                      src={DEFAULT_HERO_NUTRITION_IMAGE}
                      alt={L({
                        en: 'Curated bird pellets, seeds, nuts, and dried fruit bowls',
                        ar: 'تشكيلة مختارة من الحبيبات والبذور والمكسرات والفواكه المجففة للطيور',
                      })}
                      sizes="(min-width: 1280px) 360px, 30vw"
                      className="h-full w-full object-cover object-[42%_50%]"
                    />
                  </div>
                </figure>
              </div>

              {/* Panel 3 — Habitat / Accessories (large secondary, lower-right) */}
              <div className="relative z-10 col-span-6 col-start-7 row-start-2">
                <Link
                  to="/shop?category=cages-habitats"
                  className="absolute -top-3 start-4 z-30 inline-flex items-center rounded-full border border-hairline bg-ivory/95 px-3.5 py-1.5 text-[10.5px] font-semibold leading-none text-ink shadow-[0_8px_20px_-10px_rgba(8,42,32,0.28)] backdrop-blur-sm transition hover:border-gold/50 hover:bg-white hover:text-emerald xl:px-4 xl:text-[11px]"
                >
                  {L(categoryLabels['cages-habitats'])}
                </Link>
                <figure className="overflow-hidden rounded-[22px] border border-white/85 bg-sand shadow-[0_22px_48px_-26px_rgba(8,42,32,0.30)] ring-1 ring-gold/15 xl:rounded-[26px]">
                  <div className="aspect-[4/3]">
                    <ResponsiveImage
                      src={DEFAULT_HERO_HABITAT_IMAGE}
                      alt={L({
                        en: 'Deep emerald domed bird habitat with brass finial and natural wood perches',
                        ar: 'مسكن طيور زمردي مقبب بقمة نحاسية ومجاثم خشبية طبيعية',
                      })}
                      sizes="(min-width: 1280px) 420px, 34vw"
                      className="h-full w-full object-cover object-center"
                    />
                  </div>
                </figure>
              </div>

              {/* Floating Featured Food & Nutrition card — sourced directly from site catalog */}
              {featuredNutrition && (
                <div className="relative z-30 col-span-7 col-start-1 row-start-2 -me-4 mb-1 self-end rounded-[20px] border border-hairline bg-ivory/95 p-2.5 shadow-[0_24px_52px_-24px_rgba(8,42,32,0.30)] backdrop-blur-md xl:-me-6 xl:mb-2 xl:p-3">
                  <div className="flex items-center gap-3">
                    <div className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-[14px] bg-sand ring-1 ring-hairline xl:h-[78px] xl:w-[78px]">
                      <ResponsiveImage
                        src={featuredNutrition.images[0]}
                        alt={L(featuredNutrition.name)}
                        sizes="96px"
                        className="h-full w-full object-cover object-[42%_34%]"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-medium leading-tight text-stone xl:text-[11px]">
                        {L(categoryLabels['food-nutrition'])}:
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[12px] font-semibold leading-snug text-ink xl:text-[13px]">
                        {L(featuredNutrition.name)}
                      </p>
                      <Link
                        to={`/product/${featuredNutrition.id}`}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald px-3 py-1.5 text-[10.5px] font-semibold leading-none text-ivory transition hover:bg-emerald-deep xl:px-3.5 xl:text-[11px]"
                      >
                        <span>{L({ en: 'Shop Nutrition', ar: 'تسوق التغذية' })}</span>
                        <Arrow className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
