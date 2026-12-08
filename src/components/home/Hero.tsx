import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Sparkles } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStorefrontConfig } from '../../lib/storefrontConfig';
import Arrow from '../ui/Arrow';
import ResponsiveImage from '../ui/ResponsiveImage';

export default function Hero() {
  const { t, L } = useLocale();
  const { heroCarousel } = useStorefrontConfig();

  const visibleSlides = heroCarousel.slides.filter((slide) => slide.visible);
  const slides = visibleSlides.length > 0 ? visibleSlides : heroCarousel.slides.slice(0, 1);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isInteracting, setIsInteracting] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [tabVisible, setTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );

  const safeIndex = activeIndex >= slides.length ? 0 : activeIndex;
  const activeSlide = slides[safeIndex];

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
    if (slides.length <= 1 || !heroCarousel.autoplay || isInteracting || reducedMotion || !tabVisible) {
      return;
    }

    const delay = Math.max(3000, heroCarousel.intervalMs || 5500);
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, delay);

    return () => window.clearInterval(timer);
  }, [slides.length, heroCarousel.autoplay, heroCarousel.intervalMs, isInteracting, reducedMotion, tabVisible]);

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

      <div className="container-page relative grid items-center gap-10 pb-16 pt-10 sm:pt-14 lg:grid-cols-[1.04fr_0.96fr] lg:gap-14 lg:pb-20 lg:pt-14">
        <div className="animate-fade-up">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-white/75 px-3 py-1.5 text-[10.5px] font-semibold text-gold-ink backdrop-blur">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {t('hero.locationBadge')}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-white/65 px-3 py-1.5 text-[10.5px] font-medium text-stone">
              <Sparkles className="h-3 w-3 text-gold" aria-hidden="true" />
              {t('hero.since')}
            </span>
          </div>

          <h1 className="mt-5 font-editorial text-[40px] font-medium leading-[1.03] tracking-[-0.015em] text-emerald sm:text-[54px] lg:text-[64px]">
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
        </div>

        <div
          className="relative animate-fade-up [animation-delay:120ms]"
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
            <div className="aspect-[4/5] w-full sm:aspect-[5/6] lg:aspect-[4/5]">
              {activeSlide && (
                <ResponsiveImage
                  key={activeSlide.id}
                  src={activeSlide.image}
                  alt={L(activeSlide.alt)}
                  priority
                  sizes="(min-width: 1024px) 620px, 100vw"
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
            <div className="relative z-10 mx-3 -mt-10 rounded-2xl border border-gold/25 bg-ivory/95 p-3.5 shadow-card backdrop-blur-md sm:absolute sm:bottom-3.5 sm:start-3.5 sm:mx-0 sm:mt-0 sm:w-[252px] sm:p-3.5">
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gold-ink">
                {L(activeSlide.badge)}
              </p>
              <p className="mt-1 text-[13px] font-bold leading-snug text-ink">
                {L(activeSlide.title)}
              </p>
              <p className="mt-0.5 text-[10.5px] leading-snug text-stone">
                {L(activeSlide.specLabel)} · {L(activeSlide.specDetail)}
              </p>
              <div className="mt-2.5 border-t border-hairline pt-2">
                <Link
                  to={activeSlide.ctaHref || '/shop'}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald px-3 py-1 text-[10px] font-semibold text-gold-soft transition hover:bg-emerald-deep"
                >
                  <span>{L(activeSlide.ctaLabel)}</span>
                  <Arrow className="h-3 w-3" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
