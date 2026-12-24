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

/** Memoised for the same reason as ProductCard: filters and compare state
 * change above the grid far more often than a bird itself does. */
function BirdCard({ bird }: { bird: Bird }) {
  const { t, L, lang } = useLocale();
  const { toggleWishlist, isWishlisted, notify, toggleCompare, isComparing } = useStore();
  const saved = isWishlisted('bird', bird.id);
  const comparing = isComparing(bird.id);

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
