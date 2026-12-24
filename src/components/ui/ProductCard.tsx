import { memo, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, Eye, Heart, ShoppingBag, Star } from 'lucide-react';
import type { Product } from '../../types';
import { categoryLabels } from '../../data/products';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { discountPercent, formatSAR } from '../../lib/format';
import { priceFor, useProductDiscounts } from '../../lib/productDiscounts';
import ResponsiveImage from './ResponsiveImage';

/**
 * Memoised: a filter change, a price-slider tick or a locale update above the
 * grid must not re-render unchanged cards. The card still follows the store
 * through context, so the bag and wishlist stay live.
 */
function ProductCard({ product }: { product: Product }) {
  const { t, L } = useLocale();
  const { addToCart, toggleWishlist, isWishlisted, notify } = useStore();

  const [isAdding, setIsAdding] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const saved = isWishlisted('product', product.id);
  const outOfStock = product.stock <= 0;
  const lowStock = product.stock > 0 && product.stock <= 5;
  const discounts = useProductDiscounts();
  const sale = priceFor(product, discounts);
  /** A live shop discount wins over the older catalogue comparison price. */
  const comparisonPrice = sale.active ? sale.regularPrice : product.compareAt;
  const discount = sale.active ? sale.percent : discountPercent(product.price, product.compareAt);
  const primaryBadge = product.badges?.[0];
  const secondaryImage = product.images[1];
  const hasRealRating = typeof product.rating === 'number' && product.rating > 0 && product.reviewCount > 0;
  const productName = L(product.name);
  const categoryName = L(categoryLabels[product.category] ?? { en: product.category });

  const handleToggleWishlist = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    toggleWishlist('product', product.id);
    notify(saved ? t('toast.wishlistRemoved') : t('toast.wishlistAdded'));
  };

  const handleQuickAdd = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (outOfStock || isAdding) return;

    setIsAdding(true);
    addToCart(product.id);
    notify(t('toast.addedToCart'));

    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setIsAdding(false);
    }, 700);
  };

  const stockLabel = outOfStock
    ? t('common.outOfStock')
    : lowStock
      ? t('common.lowStock')
      : t('common.inStock');

  const stockTone = outOfStock
    ? 'text-terracotta font-semibold'
    : lowStock
      ? 'text-gold-ink font-medium'
      : 'text-emerald/85 font-medium';

  return (
    <article
      data-mascot-hover="true"
      className="group relative flex h-full flex-col overflow-hidden rounded-[22px] border border-hairline bg-white transition duration-300 hover:-translate-y-0.5 hover:border-gold/45 hover:shadow-card motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <div className="relative aspect-[3/4] overflow-hidden bg-sand sm:aspect-[4/5]">
        <Link
          to={`/product/${product.id}`}
          aria-label={productName}
          className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold"
        >
          <ResponsiveImage
            src={product.images[0]}
            alt={productName}
            sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 46vw"
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
          {secondaryImage && (
            <ResponsiveImage
              src={secondaryImage}
              alt=""
              sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 46vw"
              className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100 motion-reduce:transition-none"
            />
          )}
        </Link>

        {(primaryBadge || discount > 0) && (
          <div className="pointer-events-none absolute start-2.5 top-2.5 z-10 max-w-[calc(100%-3.5rem)] sm:start-3 sm:top-3 sm:max-w-[calc(100%-4rem)]">
            {primaryBadge ? (
              <span className="inline-flex h-6 max-w-full items-center truncate rounded-full bg-emerald/92 px-2.5 text-[9.5px] font-semibold tracking-wide text-ivory shadow-sm backdrop-blur-sm sm:text-[10px]">
                {L(primaryBadge)}
              </span>
            ) : (
              <span className="inline-flex h-6 items-center rounded-full bg-terracotta/95 px-2.5 text-[9.5px] font-semibold tabular-nums tracking-wide text-white shadow-sm sm:text-[10px]">
                −{discount}%
              </span>
            )}
          </div>
        )}

        <div className="absolute end-2.5 top-2.5 z-10 flex flex-col items-center gap-1.5 sm:end-3 sm:top-3">
          <button
            type="button"
            onClick={handleToggleWishlist}
            aria-label={`${t('common.wishlist')}: ${productName}`}
            aria-pressed={saved}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition after:absolute after:-inset-1 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:h-9 sm:w-9 ${
              saved
                ? 'border-terracotta/45 bg-ivory text-terracotta shadow-sm'
                : 'border-hairline bg-ivory/92 text-emerald hover:border-terracotta/50 hover:bg-white hover:text-terracotta'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${saved ? 'fill-terracotta' : ''}`} aria-hidden="true" />
          </button>

          <Link
            to={`/product/${product.id}`}
            onClick={(event) => event.stopPropagation()}
            aria-label={`${t('common.viewDetails')}: ${productName}`}
            title={t('common.viewDetails')}
            className="relative flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-ivory/92 text-emerald backdrop-blur-sm transition after:absolute after:-inset-1 after:content-[''] hover:border-emerald hover:bg-emerald hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:h-9 sm:w-9"
          >
            <Eye className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={handleQuickAdd}
            disabled={outOfStock || isAdding}
            aria-busy={isAdding}
            aria-label={
              outOfStock
                ? `${t('common.outOfStock')}: ${productName}`
                : isAdding
                  ? `${t('common.added')}: ${productName}`
                  : `${t('common.addToCart')}: ${productName}`
            }
            title={outOfStock ? t('common.outOfStock') : t('common.addToCart')}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition after:absolute after:-inset-1 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:h-9 sm:w-9 ${
              outOfStock
                ? 'cursor-not-allowed border-hairline bg-ivory/75 text-stone/55'
                : isAdding
                  ? 'border-emerald bg-emerald text-gold-soft shadow-sm'
                  : 'border-emerald/25 bg-ivory/92 text-emerald hover:border-emerald hover:bg-emerald hover:text-ivory'
            }`}
          >
            {isAdding ? (
              <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            ) : (
              <ShoppingBag className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3.5 md:p-4">
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-[9px] font-semibold uppercase tracking-[0.12em] text-stone sm:text-[10px] sm:tracking-[0.14em]">
            {categoryName}
          </p>
          {hasRealRating && (
            <span className="flex shrink-0 items-center gap-1 text-[10px] font-medium tabular-nums text-stone">
              <Star className="h-3 w-3 fill-gold text-gold" aria-hidden="true" />
              <span>{product.rating.toFixed(1)}</span>
            </span>
          )}
        </div>

        <h3 className="min-h-[2.5em] text-[12.5px] font-semibold leading-[1.3] text-ink sm:min-h-[2.65em] sm:text-[13px] md:text-[13.5px]">
          <Link
            to={`/product/${product.id}`}
            className="line-clamp-2 rounded-sm transition hover:text-emerald focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            {productName}
          </Link>
        </h3>

        <p className="mt-1 min-h-[2.8em] line-clamp-2 text-[10.5px] leading-[1.5] text-stone sm:mt-1.5 sm:min-h-[3.2em] sm:text-[11px] sm:leading-[1.6] md:text-[11.5px]">
          {L(product.shortDescription)}
        </p>

        <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 border-t border-hairline/75 pt-2.5 sm:pt-3">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="text-[13px] font-bold tabular-nums text-emerald sm:text-[13.5px] md:text-[14.5px]">
              {formatSAR(sale.finalPrice)}
            </span>
            {comparisonPrice && comparisonPrice > sale.finalPrice && (
              <span className="text-[9.5px] tabular-nums text-stone/75 line-through sm:text-[10px] md:text-[10.5px]">
                {formatSAR(comparisonPrice)}
              </span>
            )}
            {primaryBadge && discount > 0 && (
              <span className="text-[9.5px] font-semibold tabular-nums text-terracotta sm:text-[10px]">
                −{discount}%
              </span>
            )}
          </div>

          <span className={`whitespace-nowrap text-[9.5px] sm:text-[10px] ${stockTone}`}>{stockLabel}</span>
        </div>
      </div>
    </article>
  );
}

export default memo(ProductCard);
