import { memo } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Plus, Star } from 'lucide-react';
import type { Product } from '../../types';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { discountPercent, formatSAR } from '../../lib/format';
import ResponsiveImage from './ResponsiveImage';

/**
 * Memoised: a filter change, a price-slider tick or a locale update above the
 * grid must not re-render 22 unchanged cards. The card still follows the store
 * through context, so the bag and wishlist stay live.
 */
function ProductCard({ product }: { product: Product }) {
  const { t, L } = useLocale();
  const { addToCart, toggleWishlist, isWishlisted, notify } = useStore();
  const saved = isWishlisted('product', product.id);
  const discount = discountPercent(product.price, product.compareAt);
  const badge = product.badges?.[0];
  const secondaryImage = product.images[1];

  return (
    <article
      data-mascot-hover="true"
      className="group relative flex flex-col overflow-hidden rounded-[22px] border border-hairline bg-white transition duration-500 hover:-translate-y-1 hover:border-gold/40 hover:shadow-card"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-sand">
        <Link to={`/product/${product.id}`} aria-label={L(product.name)} className="block h-full w-full">
          <ResponsiveImage
            src={product.images[0]}
            alt={L(product.name)}
            sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 46vw"
            className="h-full w-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.05]"
          />
          {secondaryImage && (
            <ResponsiveImage
              src={secondaryImage}
              alt=""
              sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 46vw"
              className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-700 group-hover:opacity-100"
            />
          )}
        </Link>

        {(badge || discount > 0) && (
          <div className="pointer-events-none absolute start-3 top-3">
            {badge ? (
              <span className="inline-flex h-6 items-center rounded-full bg-emerald px-2.5 text-[10px] font-semibold tracking-wide text-ivory shadow-sm">
                {L(badge)}
              </span>
            ) : (
              <span className="inline-flex h-6 items-center rounded-full bg-terracotta px-2.5 text-[10px] font-semibold tabular-nums tracking-wide text-white shadow-sm">
                −{discount}%
              </span>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            toggleWishlist('product', product.id);
            notify(saved ? t('toast.wishlistRemoved') : t('toast.wishlistAdded'));
          }}
          aria-label={`${t('common.wishlist')}: ${L(product.name)}`}
          aria-pressed={saved}
          className="absolute end-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-ivory/90 text-emerald backdrop-blur transition hover:border-terracotta hover:text-terracotta"
        >
          <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-terracotta text-terracotta' : ''}`} aria-hidden="true" />
        </button>

        <div className="absolute inset-x-3 bottom-3 translate-y-0 opacity-100 transition duration-300 sm:translate-y-2 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100">
          <button
            type="button"
            onClick={() => {
              addToCart(product.id);
              notify(t('toast.addedToCart'));
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-full bg-ivory/95 py-2.5 text-[11.5px] font-semibold text-emerald shadow-lift backdrop-blur transition hover:bg-emerald hover:text-ivory"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t('common.addToCartShort')}
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="truncate text-[9.5px] font-semibold uppercase tracking-[0.16em] text-gold-ink">
            {product.brand}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[10px] text-stone">
            <Star className="h-3 w-3 fill-gold text-gold" aria-hidden="true" />
            {product.rating.toFixed(1)}
          </span>
        </div>

        <Link
          to={`/product/${product.id}`}
          className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink transition hover:text-emerald"
        >
          {L(product.name)}
        </Link>

        <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-stone">
          {L(product.shortDescription)}
        </p>

        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="text-[14px] font-bold tabular-nums text-emerald">
                {formatSAR(product.price)}
              </span>
              {product.compareAt && (
                <span className="text-[10.5px] tabular-nums text-stone/70 line-through">
                  {formatSAR(product.compareAt)}
                </span>
              )}
              {badge && discount > 0 && (
                <span className="text-[10px] font-semibold tabular-nums text-terracotta">
                  −{discount}%
                </span>
              )}
            </div>
            <span className="mt-0.5 block text-[10px] text-stone">
              {product.stock > 0 ? t('common.inStock') : t('common.outOfStock')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              addToCart(product.id);
              notify(t('toast.addedToCart'));
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald text-ivory transition hover:bg-gold hover:text-emerald-deep sm:hidden"
            aria-label={`${t('common.addToCart')}: ${L(product.name)}`}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}

export default memo(ProductCard);
