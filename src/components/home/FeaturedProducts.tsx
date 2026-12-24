import { useLocale } from '../../context/LocaleContext';
import { useCatalog } from '../../lib/catalog';
import { featuredCatalogueItems } from '../../lib/liveCatalogue.mjs';
import ProductCard from '../ui/ProductCard';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import SectionHeading from '../ui/SectionHeading';

export default function FeaturedProducts() {
  const { t } = useLocale();
  const { products } = useCatalog();
  const featuredPool = featuredCatalogueItems(products).filter((product) => product.productType !== 'bird');
  const distinctFeatured: typeof featuredPool = [];
  const seenImages = new Set<string>();

  for (const item of featuredPool) {
    const primaryImage = item.images[0];
    if (primaryImage && !seenImages.has(primaryImage)) {
      seenImages.add(primaryImage);
      distinctFeatured.push(item);
      if (distinctFeatured.length === 4) break;
    }
  }

  if (distinctFeatured.length < 4) {
    for (const item of featuredPool) {
      if (!distinctFeatured.some((picked) => picked.id === item.id)) {
        distinctFeatured.push(item);
        if (distinctFeatured.length === 4) break;
      }
    }
  }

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
          mode="grid-4-md-3"
          className="mt-8"
          ariaLabel={t('featured.title')}
        >
          {distinctFeatured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </ResponsiveCarousel>
      </div>
    </section>
  );
}
