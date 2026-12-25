import { useEffect, useState } from 'react';
import { useLocale } from '../../context/LocaleContext';
import {
  getActiveMobileHeroSlides,
  resolveMobileHeroObjectPosition,
} from '../../lib/mobileHeroRules.mjs';
import type { MobileHeroCarouselConfig } from '../../types';
import Arrow from '../ui/Arrow';

/** Draft phone preview (about 390px) using the shared Hero copy and current language. */
export default function MobileHeroPreview({ config }: { config: MobileHeroCarouselConfig }) {
  const { t, L, isRTL } = useLocale();
  const slides = getActiveMobileHeroSlides(config);
  const [index, setIndex] = useState(0);
  const [failedId, setFailedId] = useState<string | null>(null);
  const direction = isRTL ? 'rtl' : 'ltr';

  useEffect(() => {
    if (index >= slides.length) setIndex(0);
  }, [index, slides.length]);

  const safeIndex = index >= slides.length ? 0 : index;
  const slide = slides[safeIndex];
  const hasMultiple = slides.length > 1;

  useEffect(() => {
    setFailedId(null);
  }, [slide?.id, slide?.image]);

  return (
    <figure className="min-w-0 rounded-xl border border-hairline bg-sand/30 p-3">
      <figcaption className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone">
        {L({ en: 'Mobile preview · about 390px', ar: 'معاينة الجوال · نحو 390 بكسل' })}
      </figcaption>
      <div className="mt-2 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <div className="w-[190px] max-w-full shrink-0 overflow-hidden rounded-[26px] border-[5px] border-emerald-deep bg-emerald-deep shadow-card">
          <div
            dir={direction}
            data-mobile-hero-preview="true"
            className="relative flex aspect-[390/760] flex-col justify-center overflow-hidden p-3"
          >
            {slide && slide.image && failedId !== slide.id ? (
              <img
                src={slide.image}
                alt={slide.alt ? L(slide.alt) : ''}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ objectPosition: resolveMobileHeroObjectPosition(slide.objectPosition) }}
                onError={() => setFailedId(slide.id)}
              />
            ) : (
              <div
                className="absolute inset-0 bg-gradient-to-b from-emerald-deep via-emerald to-emerald-deep"
                aria-hidden="true"
              />
            )}
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-emerald-deep/75 via-emerald-deep/55 to-emerald-deep/80"
              aria-hidden="true"
            />
            <div className="relative">
              <span className="inline-flex rounded-full border border-gold/55 bg-ivory/92 px-1.5 py-0.5 text-[7px] font-semibold text-gold-ink">
                {t('hero.locationBadge')}
              </span>
              <p className="mt-2 font-editorial text-[17px] font-medium leading-[1.06] tracking-[-0.015em] text-ivory">
                {t('hero.titleLine1')}
                <span className="mt-0.5 block italic text-gold-soft">{t('hero.titleLine2')}</span>
                <span className="mt-0.5 block text-ivory/95">{t('hero.titleAccent')}</span>
              </p>
              <p className="mt-1.5 line-clamp-2 text-[8px] leading-relaxed text-ivory/90">
                {t('hero.subtitle')}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-gold px-2 py-1 text-[7.5px] font-semibold text-emerald-deep">
                  {t('common.shopSupplies')}
                  <Arrow className="h-2 w-2" />
                </span>
                <span className="inline-flex items-center rounded-full border border-ivory/50 bg-emerald-deep/40 px-2 py-1 text-[7.5px] font-semibold text-ivory">
                  {t('common.exploreBirds')}
                </span>
              </div>
            </div>
            {hasMultiple && (
              <div className="relative mt-3 flex items-center justify-between gap-2 border-t border-ivory/20 pt-2">
                <div className="flex items-center gap-1">
                  {slides.map((item, slideIndex) => (
                    <span
                      key={item.id}
                      className={`block h-1.5 rounded-full ${
                        slideIndex === safeIndex ? 'w-3 bg-gold-soft' : 'w-1.5 bg-ivory/45'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIndex((safeIndex - 1 + slides.length) % slides.length)}
                    aria-label={L({ en: 'Previous mobile slide', ar: 'شريحة الجوال السابقة' })}
                    className="flex h-5 w-5 items-center justify-center rounded-full border border-ivory/25 bg-emerald-deep/65 text-ivory"
                  >
                    <span className="inline-flex rotate-180">
                      <Arrow className="h-2 w-2" />
                    </span>
                  </button>
                  <span className="text-[7px] font-semibold tabular-nums text-gold-soft">
                    {safeIndex + 1}/{slides.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIndex((safeIndex + 1) % slides.length)}
                    aria-label={L({ en: 'Next mobile slide', ar: 'شريحة الجوال التالية' })}
                    className="flex h-5 w-5 items-center justify-center rounded-full border border-ivory/25 bg-emerald-deep/65 text-ivory"
                  >
                    <Arrow className="h-2 w-2" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-1.5 text-[10.5px] leading-relaxed text-stone">
          {slide ? (
            <p className="font-semibold text-ink">
              {L({
                en: `Slide ${safeIndex + 1} of ${slides.length} · ${config.durationSeconds}s per slide`,
                ar: `الشريحة ${safeIndex + 1} من ${slides.length} · ${config.durationSeconds} ثوانٍ لكل شريحة`,
              })}
            </p>
          ) : (
            <p className="font-semibold text-ink">
              {L({ en: 'No visible mobile slide yet.', ar: 'لا توجد شريحة جوال ظاهرة بعد.' })}
            </p>
          )}
          <p>
            {L({
              en: 'Preview uses the shared Hero headline, buttons, trust stats, and the current language.',
              ar: 'تستخدم المعاينة عنوان الواجهة والأزرار وإحصاءات الثقة المشتركة واللغة الحالية.',
            })}
          </p>
          <p>
            {L({
              en: `Draft max: ${config.maxSlides} slides. Phone only (below 768px).`,
              ar: `الحد الأقصى في المسودة: ${config.maxSlides} شرائح. للهواتف فقط (أقل من 768 بكسل).`,
            })}
          </p>
        </div>
      </div>
    </figure>
  );
}
