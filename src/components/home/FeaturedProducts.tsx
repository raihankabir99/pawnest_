import { useLocale } from '../../context/LocaleContext';
import { useCatalog } from '../../lib/catalog';
import { CAROUSEL_AUTOPLAY_MS } from '../../lib/carouselConfig.mjs';
import { featuredCatalogueItems } from '../../lib/liveCatalogue.mjs';
import ProductCard from '../ui/ProductCard';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import SectionHeading from '../ui/SectionHeading';

export default function FeaturedProducts() {
  const { t } = useLocale();
  const { products } = useCatalog();
  const featuredPool = featuredCatalogueItems(products).filter((product) => product.productType !== 'bird');
  const orderedFeatured: typeof featuredPool = [];
  const seenImages = new Set<string>();

  // Put items with unique primary images first so adjacent slides feel visually distinct.
  for (const item of featuredPool) {
    const primaryImage = item.images[0];
    if (primaryImage && !seenImages.has(primaryImage)) {
      seenImages.add(primaryImage);
      orderedFeatured.push(item);
    }
  }
  for (const item of featuredPool) {
    if (!orderedFeatured.some((picked) => picked.id === item.id)) {
      orderedFeatured.push(item);
    }
  }

  if (orderedFeatured.length === 0) return null;

  return (
    <section className="border-y border-hairline bg-white/60 py-16 sm:py-20">
      <div className="container-page">
        <SectionHeading
          eyebrow={t('featured.eyebrow')}
          title={t('featured.title')}
          subtitle={t('featured.subtitle')}
          action={{ label: t('featured.viewAll'), to: '/shop' }}
        />

        <ResponsiveCarousel
          mode="carousel-4"
          className="mt-8"
          autoplayIntervalMs={CAROUSEL_AUTOPLAY_MS.featuredProducts}
          ariaLabel={t('featured.title')}
        >
          {orderedFeatured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </ResponsiveCarousel>
      </div>
    </section>
  );
}
