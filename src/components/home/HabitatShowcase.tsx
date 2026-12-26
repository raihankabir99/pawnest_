import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Ruler } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { sizeLabels } from '../../data/products';
import { useCatalog } from '../../lib/catalog';
import { CAROUSEL_AUTOPLAY_MS } from '../../lib/carouselConfig.mjs';
import { formatSAR } from '../../lib/format';
import { collectHighlightedProductIds, selectDistinctCategoryProducts } from '../../lib/homepageSelection.mjs';
import Arrow from '../ui/Arrow';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import ResponsiveImage from '../ui/ResponsiveImage';
import SectionHeading from '../ui/SectionHeading';

export default function HabitatShowcase() {
  const { t, L } = useLocale();
  const { products } = useCatalog();

  const curated = useMemo(() => {
    const excludeIds = collectHighlightedProductIds(products, 4, 0);
    return selectDistinctCategoryProducts(products, 'cages-habitats', excludeIds, 6);
  }, [products]);

  if (curated.length === 0) return null;

  return (
    <section className="bg-ivory py-16 sm:py-20">
      <div className="container-page">
        <SectionHeading
          eyebrow={t('habitats.eyebrow')}
          title={t('habitats.title')}
          subtitle={t('habitats.subtitle')}
          action={{ label: t('habitats.viewAll'), to: '/shop?category=cages-habitats' }}
        />

        <ResponsiveCarousel
          mode="carousel-3"
          className="mt-8"
          autoplayIntervalMs={CAROUSEL_AUTOPLAY_MS.habitatShowcase}
          ariaLabel={t('habitats.title')}
        >
          {curated.map((product) => (
            <article
              key={product.id}
              className="group flex h-full flex-col overflow-hidden rounded-[22px] border border-hairline bg-white transition-[border-color,box-shadow] duration-200 hover:border-gold/40 hover:shadow-card"
            >
              <Link to={`/product/${product.id}`} className="relative aspect-[4/3] overflow-hidden bg-sand">
                <ResponsiveImage
                  src={product.images[0]}
                  alt={L(product.name)}
                  priority={false}
                  sizes="(min-width: 1024px) 32vw, (min-width: 640px) 46vw, 82vw"
                  className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.05] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                />
                <span
                  className={`absolute end-3 top-3 rounded-full px-2.5 py-1 text-[9.5px] font-semibold backdrop-blur ${
                    product.stock > 0
                      ? 'bg-ivory/90 text-emerald'
                      : 'bg-ivory/95 text-terracotta'
                  }`}
                >
                  {product.stock > 0 ? t('common.inStock') : t('common.outOfStock')}
                </span>
              </Link>

              <div className="flex flex-1 flex-col p-4">
                <h3 className="text-[13px] font-bold leading-snug text-ink">
                  <Link to={`/product/${product.id}`} className="line-clamp-2 transition hover:text-emerald">
                    {L(product.name)}
                  </Link>
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(product.sizes ?? []).map((size) => (
                    <span
                      key={size}
                      className="inline-flex items-center gap-1 rounded-full border border-hairline bg-sand/70 px-2 py-0.5 text-[9.5px] font-medium text-stone"
                    >
                      <Ruler className="h-2.5 w-2.5" aria-hidden="true" />
                      {L(sizeLabels[size])}
                    </span>
                  ))}
                </div>
                <div className="mt-auto flex items-end justify-between pt-4">
                  <span className="text-[13px] font-bold tabular-nums text-emerald">
                    {formatSAR(product.price)}
                  </span>
                  <Link
                    to={`/product/${product.id}`}
                    className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-emerald transition hover:text-gold-ink"
                  >
                    {t('common.viewDetails')}
                    <Arrow className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </ResponsiveCarousel>
      </div>
    </section>
  );
}
