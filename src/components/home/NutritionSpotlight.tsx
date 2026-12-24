import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Leaf, Plus, Stethoscope } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { useCatalog } from '../../lib/catalog';
import { formatSAR } from '../../lib/format';
import { collectHighlightedProductIds, selectDistinctCategoryProducts } from '../../lib/homepageSelection.mjs';
import Arrow from '../ui/Arrow';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';

export default function NutritionSpotlight() {
  const { t, L } = useLocale();
  const { addToCart, notify, openCart } = useStore();
  const { products } = useCatalog();

  const lineup = useMemo(() => {
    const excludeIds = collectHighlightedProductIds(products, 4, 4);
    return selectDistinctCategoryProducts(products, 'food-nutrition', excludeIds, 2);
  }, [products]);

  const addNutritionSet = () => {
    const available = lineup.filter((product) => product.stock > 0);
    if (available.length === 0) {
      notify(t('common.outOfStock'));
      return;
    }
    available.forEach((product) => addToCart(product.id));
    notify(t('toast.addedToCart'));
    openCart();
  };

  if (lineup.length === 0) return null;

  return (
    <section className="bg-sand py-16 sm:py-20">
      <div className="container-page grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
        <div className="relative">
          <div className="overflow-hidden rounded-t-[180px] rounded-b-[24px] border border-hairline bg-white">
            <div className="aspect-[4/5] sm:aspect-[5/5]">
              <img
                src="/images/nutrition-bowls.jpg"
                alt={L({
                  en: 'Ceramic bowls of pellets, nuts and dried fruit on travertine',
                  ar: 'أطباق سيراميك من الحبيبات والمكسرات والفواكه المجففة على الحجر',
                })}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
          <div className="absolute bottom-4 start-4 flex items-center gap-2 rounded-full bg-ivory/95 px-3.5 py-2 shadow-lift backdrop-blur">
            <Leaf className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
            <span className="text-[10.5px] font-semibold text-ink">{t('nutrition.perks')}</span>
          </div>
        </div>

        <div className="min-w-0">
          <p className="mb-3 flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-gold-ink">
            <span className="h-px w-7 bg-gold/60" aria-hidden="true" />
            {t('nutrition.eyebrow')}
          </p>
          <h2 className="text-balance text-[26px] font-bold leading-[1.2] text-emerald sm:text-[34px]">
            {t('nutrition.title')}
          </h2>
          <p className="mt-3 max-w-xl text-pretty text-[13px] leading-relaxed text-stone">{t('nutrition.subtitle')}</p>

          <ResponsiveCarousel
            mode="spotlight-2"
            className="mt-6"
            showDots={false}
            ariaLabel={t('nutrition.title')}
          >
            {lineup.map((product) => {
              const outOfStock = product.stock <= 0;
              return (
                <article
                  key={product.id}
                  className="flex h-full flex-col overflow-hidden rounded-[20px] border border-hairline bg-white transition hover:border-gold/45 hover:shadow-card"
                >
                  <Link to={`/product/${product.id}`} className="relative aspect-[4/3] overflow-hidden bg-sand">
                    <img
                      src={product.images[0]}
                      alt={L(product.name)}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition duration-500 hover:scale-[1.03]"
                    />
                    <span
                      className={`absolute end-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[9.5px] font-semibold backdrop-blur ${
                        outOfStock
                          ? 'bg-ivory/95 text-terracotta'
                          : 'bg-ivory/90 text-emerald'
                      }`}
                    >
                      {outOfStock ? t('common.outOfStock') : t('common.inStock')}
                    </span>
                  </Link>
                  <div className="flex flex-1 flex-col p-3.5">
                    <Link
                      to={`/product/${product.id}`}
                      className="line-clamp-2 min-h-[2.5em] text-[12.5px] font-semibold leading-snug text-ink transition hover:text-emerald"
                    >
                      {L(product.name)}
                    </Link>
                    <p className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed text-stone">
                      {L(product.shortDescription)}
                    </p>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-hairline/75 pt-3">
                      <span className="text-[12.5px] font-bold tabular-nums text-emerald">
                        {formatSAR(product.price)}
                      </span>
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => {
                          if (outOfStock) return;
                          addToCart(product.id);
                          notify(t('toast.addedToCart'));
                        }}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
                          outOfStock
                            ? 'cursor-not-allowed border-hairline bg-ivory/75 text-stone/50'
                            : 'border-emerald/25 text-emerald hover:bg-emerald hover:text-ivory'
                        }`}
                        aria-label={
                          outOfStock
                            ? `${t('common.outOfStock')}: ${L(product.name)}`
                            : `${t('common.addToCart')}: ${L(product.name)}`
                        }
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </ResponsiveCarousel>

          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-gold/35 bg-ivory/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[12.5px] font-bold text-ink">{t('nutrition.bundleTitle')}</p>
              <p className="mt-0.5 text-[11px] text-stone">{t('nutrition.bundleDesc')}</p>
            </div>
            <button type="button" onClick={addNutritionSet} className="btn-primary shrink-0 px-5 py-3 text-[11.5px]">
              {t('nutrition.addBundle')}
              <Arrow className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-[10.5px] text-stone">
            <Stethoscope className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
            {t('nutrition.vetNote')}
          </p>
        </div>
      </div>
    </section>
  );
}
