import { useLocale } from '../../context/LocaleContext';
import { resolveHeroImages } from '../../lib/heroImages.mjs';
import type { HeroSlide } from '../../types';
import Arrow from '../ui/Arrow';

/** Small Admin previews that mirror the public Hero at desktop and mobile widths. */
export default function HeroSlidePreview({ slide }: { slide: HeroSlide }) {
  const { t, L, isRTL } = useLocale();
  const images = resolveHeroImages(slide);
  const direction = isRTL ? 'rtl' : 'ltr';

  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px]">
      <figure className="min-w-0">
        <figcaption className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone">
          {L({ en: 'Desktop preview · about 1440px', ar: 'معاينة الكمبيوتر · نحو 1440 بكسل' })}
        </figcaption>
        <div
          dir={direction}
          className="relative mt-1.5 overflow-hidden rounded-xl border border-hairline bg-ivory"
        >
          <div className="grid aspect-[1440/620] grid-cols-[1.04fr_0.96fr] items-center gap-3 p-3 sm:gap-4 sm:p-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1">
                <span className="inline-flex rounded-full border border-gold/45 bg-white/75 px-1.5 py-0.5 text-[7px] font-semibold text-gold-ink">
                  {t('hero.locationBadge')}
                </span>
                <span className="inline-flex rounded-full border border-hairline bg-white/65 px-1.5 py-0.5 text-[7px] font-medium text-stone">
                  {t('hero.since')}
                </span>
              </div>
              <p className="mt-2 font-editorial text-[clamp(11px,1.7vw,20px)] font-medium leading-[1.06] tracking-[-0.015em] text-emerald">
                {t('hero.titleLine1')}
                <span className="mt-0.5 block italic text-terracotta">{t('hero.titleLine2')}</span>
                <span className="mt-0.5 block text-ink">{t('hero.titleAccent')}</span>
              </p>
              <p className="mt-1.5 hidden line-clamp-2 text-[9px] leading-relaxed text-stone sm:block">
                {t('hero.subtitle')}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald px-2 py-1 text-[7.5px] font-semibold text-gold-soft">
                  {t('common.shopSupplies')}
                  <Arrow className="h-2 w-2" />
                </span>
                <span className="inline-flex items-center rounded-full border border-hairline px-2 py-1 text-[7.5px] font-semibold text-emerald">
                  {t('common.exploreBirds')}
                </span>
              </div>
            </div>

            <div className="relative h-[88%] min-h-0">
              <div className="h-full overflow-hidden rounded-t-[999px] rounded-b-[12px] border border-hairline bg-sand shadow-card">
                {images.desktop ? (
                  <img
                    src={images.desktop}
                    alt={L(slide.alt)}
                    className="h-full w-full object-cover object-center"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center px-2 text-center text-[8px] text-stone">
                    {L({ en: 'No image selected', ar: 'لم تُحدد صورة' })}
                  </div>
                )}
              </div>
              <div className="absolute bottom-1 start-1 z-10 w-[62%] rounded-lg border border-gold/25 bg-ivory/95 p-1.5 shadow-card">
                <p className="truncate text-[7px] font-semibold uppercase tracking-[0.12em] text-gold-ink">
                  {L(slide.badge)}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[8px] font-bold leading-snug text-ink">
                  {L(slide.title)}
                </p>
                <p className="mt-0.5 truncate text-[7px] leading-snug text-stone">
                  {L(slide.specLabel)} · {L(slide.specDetail)}
                </p>
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald px-1.5 py-0.5 text-[7px] font-semibold text-gold-soft">
                  {L(slide.ctaLabel)}
                  <Arrow className="h-2 w-2" />
                </span>
              </div>
            </div>
          </div>
        </div>
        {images.usesLegacyDesktop && (
          <p className="mt-1 text-[10px] leading-relaxed text-stone">
            {L({
              en: 'Using the existing slide image as the Desktop image.',
              ar: 'تُستخدم صورة الشريحة الحالية صورةً لواجهة الكمبيوتر.',
            })}
          </p>
        )}
      </figure>

      <figure className="min-w-0">
        <figcaption className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone">
          {L({ en: 'Mobile preview · about 390px', ar: 'معاينة الجوال · نحو 390 بكسل' })}
        </figcaption>
        <div className="mx-auto mt-1.5 w-[170px] max-w-full overflow-hidden rounded-[24px] border-[5px] border-emerald-deep bg-emerald-deep shadow-card sm:mx-0">
          <div
            dir={direction}
            className="relative flex aspect-[390/760] flex-col justify-center overflow-hidden p-3"
          >
            {images.mobile ? (
              <img
                src={images.mobile}
                alt={L(slide.alt)}
                className="absolute inset-0 h-full w-full object-cover object-center"
              />
            ) : (
              <div className="absolute inset-0 bg-emerald-deep" aria-hidden="true" />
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
            <div className="relative mt-3 border-t border-ivory/20 pt-2">
              <p className="truncate text-[8px] font-medium text-ivory/90">{L(slide.title)}</p>
            </div>
          </div>
        </div>
        {images.usesDesktopForMobile && (
          <p className="mt-1 text-[10px] leading-relaxed text-stone">
            {L({
              en: 'Using the Desktop image because no Mobile image is uploaded.',
              ar: 'تُستخدم صورة الكمبيوتر لعدم رفع صورة للجوال.',
            })}
          </p>
        )}
      </figure>
    </div>
  );
}
