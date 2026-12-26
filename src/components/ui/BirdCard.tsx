import { memo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, Heart, ShieldCheck } from 'lucide-react';
import type { Bird } from '../../types';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { familyLabels, temperamentLabels, vocalLabels } from '../../data/birds';
import { waLink, waMessages } from '../../lib/whatsapp';
import WhatsAppIcon from './WhatsAppIcon';
import Arrow from './Arrow';
import ResponsiveImage from './ResponsiveImage';

function formatCompactAge(ageMonths?: number, fallback?: string): string {
  if (!ageMonths || ageMonths <= 0) return fallback ?? '';
  const years = Math.floor(ageMonths / 12);
  const months = ageMonths % 12;
  if (years === 0) return `${months}m`;
  if (months === 0) return `${years}y`;
  if (months === 6) return `${years}.5y`;
  return `${years}y ${months}m`;
}

/** Memoised for the same reason as ProductCard: filters and compare state
 * change above the grid far more often than a bird itself does. */
function BirdCard({ bird, compact = false }: { bird: Bird; compact?: boolean }) {
  const { t, L, lang } = useLocale();
  const { toggleWishlist, isWishlisted, notify, toggleCompare, isComparing } = useStore();
  const saved = isWishlisted('bird', bird.id);
  const comparing = isComparing(bird.id);
  const compactAge = lang === 'ar' ? L(bird.ageLabel ?? { en: '' }) : formatCompactAge(bird.ageMonths, L(bird.ageLabel ?? { en: '' }));

  if (compact) {
    return (
      <article className="group flex h-full w-full min-w-0 flex-col overflow-hidden rounded-[16px] border border-hairline/90 bg-ivory shadow-card transition duration-500 hover:-translate-y-1 hover:border-gold/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:rounded-[22px] sm:border-hairline sm:bg-white sm:shadow-none sm:hover:shadow-card">
        <div className="relative aspect-square w-full shrink-0 overflow-hidden bg-sand sm:aspect-[4/5]">
          <Link to={`/birds/${bird.id}`} aria-label={L(bird.name)} className="block h-full w-full">
            <ResponsiveImage
              src={bird.images[0]}
              alt={bird.latinName ? `${L(bird.name)} — ${bird.latinName}` : L(bird.name)}
              sizes="(min-width: 1024px) 24vw, (min-width: 768px) 31vw, 46vw"
              className="h-full w-full object-cover object-[50%_20%] transition-transform duration-200 ease-out group-hover:scale-[1.05] motion-reduce:transition-none motion-reduce:group-hover:scale-100 sm:object-center"
            />
          </Link>

          <span className="pointer-events-none absolute start-3 top-3 hidden max-w-[calc(100%-3.75rem)] items-center gap-1.5 rounded-full border border-gold/50 bg-emerald-deep/90 px-2.5 py-1 text-[9.5px] font-semibold text-gold-soft backdrop-blur xl:inline-flex">
            <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('birdsShowcase.inquiryBadge')}</span>
          </span>

          <button
            type="button"
            onClick={() => {
              toggleWishlist('bird', bird.id);
              notify(saved ? t('toast.wishlistRemoved') : t('toast.wishlistAdded'));
            }}
            aria-label={`${t('common.wishlist')}: ${L(bird.name)}`}
            aria-pressed={saved}
            className="absolute end-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border border-white/35 bg-black/25 text-white backdrop-blur-sm transition hover:bg-black/35 sm:end-3 sm:top-3 sm:h-8 sm:w-8 sm:border-hairline sm:bg-ivory/90 sm:text-emerald sm:hover:border-terracotta sm:hover:bg-ivory/90 sm:hover:text-terracotta"
          >
            <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-terracotta text-terracotta' : ''}`} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              const result = toggleCompare(bird.id);
              if (result === 'added') notify(t('toast.compareAdded'));
              else if (result === 'removed') notify(t('toast.compareRemoved'));
              else notify(t('toast.compareLimit'));
            }}
            aria-label={`${comparing ? t('compare.added') : t('compare.add')}: ${L(bird.name)}`}
            aria-pressed={comparing}
            className={`absolute end-2 top-[40px] flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-sm transition sm:end-3 sm:top-[52px] sm:h-8 sm:w-8 sm:backdrop-blur ${
              comparing
                ? 'border-emerald bg-emerald text-ivory'
                : 'border-white/35 bg-black/25 text-white hover:bg-black/35 sm:border-hairline sm:bg-ivory/90 sm:text-emerald sm:hover:border-emerald/40 sm:hover:bg-ivory/90'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-3 text-start sm:p-4">
          <span className="hidden text-[9.5px] font-semibold uppercase tracking-[0.16em] text-gold-ink sm:block">
            {L(familyLabels[bird.family])}
          </span>

          <h3
            className={`line-clamp-2 sm:mt-1 sm:min-h-0 sm:font-sans sm:text-sm sm:font-bold sm:leading-snug sm:text-ink ${
              lang === 'ar'
                ? 'min-h-[2.4rem] text-[13.5px] font-bold leading-snug text-emerald-deep'
                : 'min-h-[2.3rem] font-editorial text-[16px] font-semibold leading-[1.15] tracking-[-0.01em] text-emerald-deep min-[390px]:text-[17px]'
            }`}
          >
            <Link to={`/birds/${bird.id}`} className="transition hover:text-emerald">
              {L(bird.name)}
            </Link>
          </h3>

          {bird.latinName ? (
            <p className="mt-1 truncate text-[11px] italic leading-tight text-stone">
              <bdi>{bird.latinName}</bdi>
            </p>
          ) : null}

          {/* Mobile specs: concise single-line traits + sand age pill (no description/price on mobile) */}
          <div className="mt-2 sm:hidden">
            <p className="truncate text-[11px] font-medium leading-tight text-ink/90">
              {L(temperamentLabels[bird.temperament])}
              <span className="mx-1 text-stone/60" aria-hidden="true">·</span>
              <span className="text-stone">{L(vocalLabels[bird.vocal])}</span>
            </p>
            {compactAge ? (
              <span className="mt-1.5 inline-flex w-fit items-center rounded-full bg-sand px-2.5 py-0.5 text-[10.5px] font-medium tabular-nums text-stone">
                {t('birdsShowcase.age')}: {compactAge}
              </span>
            ) : null}
          </div>

          {/* Description shown on tablet/desktop only */}
          <p className="mt-1.5 hidden text-[11.5px] leading-relaxed text-stone sm:line-clamp-3">
            {L(bird.summary)}
          </p>

          <div className="mt-auto pt-3 sm:space-y-2.5 sm:pt-3">
            {/* Tablet & desktop specs table */}
            <dl className="hidden space-y-1.5 border-t border-hairline pt-2.5 text-[10.5px] leading-tight sm:block">
              <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0">
                <dt className="text-stone">{t('birdsShowcase.temperament')}</dt>
                <dd className="font-semibold text-ink">{L(temperamentLabels[bird.temperament])}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0">
                <dt className="text-stone">{t('birdsShowcase.vocal')}</dt>
                <dd className="font-semibold text-ink">{L(vocalLabels[bird.vocal])}</dd>
              </div>
              {bird.ageLabel?.en ? (
                <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0">
                  <dt className="text-stone">{t('birdsShowcase.age')}</dt>
                  <dd className="font-semibold text-ink">{L(bird.ageLabel)}</dd>
                </div>
              ) : null}
            </dl>

            {/* Price & availability block shown on tablet/desktop only */}
            <div className="hidden border-t border-hairline pt-2.5 sm:block">
              <p className="text-[11.5px] font-bold leading-tight text-ink">
                {t('common.priceOnRequest')}
              </p>
              <p className="mt-0.5 text-[10px] font-medium leading-tight text-gold-ink">
                {t('common.availableForInquiry')}
              </p>
            </div>

            {/* Mobile: single-row circular WhatsApp icon + Bird profile button. Tablet/desktop unchanged. */}
            <div className="flex flex-row items-center gap-2 sm:flex-col sm:items-stretch sm:gap-1.5 sm:pt-1 xl:flex-row xl:items-center xl:gap-2">
              <a
                href={waLink(waMessages.bird(L(bird.name)))}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${t('birdsShowcase.whatsappCta')}: ${L(bird.name)}`}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0B6E4F] text-white transition hover:bg-[#08553C] sm:h-[38px] sm:w-full sm:gap-1.5 sm:whitespace-nowrap sm:px-3 sm:text-[11px] sm:font-semibold xl:flex-1"
              >
                <WhatsAppIcon className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('birdsShowcase.whatsappCta')}</span>
              </a>
              <Link
                to={`/birds/${bird.id}`}
                className="inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-hairline bg-white/70 px-1.5 text-[10.5px] font-semibold text-emerald-deep transition hover:border-emerald hover:bg-emerald hover:text-ivory min-[390px]:px-2 min-[390px]:text-[11px] sm:h-[34px] sm:w-full sm:flex-none sm:rounded-full sm:border-emerald/25 sm:bg-transparent sm:px-2.5 sm:text-[11px] sm:text-emerald xl:h-[38px] xl:w-auto xl:shrink-0 xl:px-3"
                aria-label={`${t('birdsShowcase.profileCta')}: ${L(bird.name)}`}
              >
                <span className="xl:hidden">{t('birdsShowcase.profileCta')}</span>
                <Arrow className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[22px] border border-hairline bg-white transition duration-500 hover:-translate-y-1 hover:border-gold/40 hover:shadow-card motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div className="relative aspect-[4/5] overflow-hidden bg-sand">
        <Link to={`/birds/${bird.id}`} aria-label={L(bird.name)} className="block h-full w-full">
          <ResponsiveImage
            src={bird.images[0]}
            alt={`${L(bird.name)} — ${bird.latinName}`}
            sizes="(min-width: 1024px) 400px, (min-width: 640px) 45vw, 92vw"
            className="h-full w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.05]"
          />
        </Link>

        <span className="pointer-events-none absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-emerald-deep/90 px-2.5 py-1 text-[9.5px] font-semibold text-gold-soft backdrop-blur">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          {t('birdsShowcase.inquiryBadge')}
        </span>

        <button
          type="button"
          onClick={() => {
            toggleWishlist('bird', bird.id);
            notify(saved ? t('toast.wishlistRemoved') : t('toast.wishlistAdded'));
          }}
          aria-label={`${t('common.wishlist')}: ${L(bird.name)}`}
          aria-pressed={saved}
          className="absolute end-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-ivory/90 text-emerald backdrop-blur transition hover:border-terracotta hover:text-terracotta"
        >
          <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-terracotta text-terracotta' : ''}`} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => {
            const result = toggleCompare(bird.id);
            if (result === 'added') notify(t('toast.compareAdded'));
            else if (result === 'removed') notify(t('toast.compareRemoved'));
            else notify(t('toast.compareLimit'));
          }}
          aria-label={`${comparing ? t('compare.added') : t('compare.add')}: ${L(bird.name)}`}
          aria-pressed={comparing}
          className={`absolute end-3 top-[52px] flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur transition ${
            comparing
              ? 'border-emerald bg-emerald text-ivory'
              : 'border-hairline bg-ivory/90 text-emerald hover:border-emerald/40'
          }`}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="shrink-0 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-gold-ink">
            {L(familyLabels[bird.family])}
          </span>
          <span className="min-w-0 truncate text-[10px] italic text-stone">{bird.latinName || ''}</span>
        </div>

        <h3 className="mt-1.5 text-[14px] font-bold leading-snug text-ink">
          <Link to={`/birds/${bird.id}`} className="transition hover:text-emerald">
            {L(bird.name)}
          </Link>
        </h3>

        <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-stone">{L(bird.summary)}</p>

        <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-hairline pt-3 text-[10.5px]">
          <div>
            <dt className="text-stone">{t('birdsShowcase.temperament')}</dt>
            <dd className="mt-0.5 font-semibold text-ink">{L(temperamentLabels[bird.temperament])}</dd>
          </div>
          <div>
            <dt className="text-stone">{t('birdsShowcase.vocal')}</dt>
            <dd className="mt-0.5 font-semibold text-ink">{L(vocalLabels[bird.vocal])}</dd>
          </div>
          {bird.ageLabel?.en ? (
            <div>
              <dt className="text-stone">{t('birdsShowcase.age')}</dt>
              <dd className="mt-0.5 font-semibold text-ink">{L(bird.ageLabel)}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-stone">{t('common.priceOnRequest')}</dt>
            <dd className="mt-0.5 font-semibold text-gold-ink">{t('common.availableForInquiry')}</dd>
          </div>
        </dl>

        <div className="mt-auto flex items-center gap-2 pt-4">
          <a
            href={waLink(waMessages.bird(L(bird.name)))}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#0B6E4F] px-3 py-2.5 text-[11px] font-semibold text-white transition hover:bg-[#08553C]"
          >
            <WhatsAppIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {t('birdsShowcase.whatsappCta')}
          </a>
          <Link
            to={`/birds/${bird.id}`}
            className="inline-flex items-center justify-center gap-1 rounded-full border border-emerald/25 px-3 py-2.5 text-[11px] font-semibold text-emerald transition hover:border-emerald hover:bg-emerald hover:text-ivory"
            aria-label={`${t('birdsShowcase.profileCta')}: ${L(bird.name)}`}
          >
            <Arrow className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}

export default memo(BirdCard);
