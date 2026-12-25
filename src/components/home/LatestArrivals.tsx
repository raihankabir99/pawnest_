import { useLocale } from '../../context/LocaleContext';
import { useCatalog } from '../../lib/catalog';
import { CAROUSEL_AUTOPLAY_MS } from '../../lib/carouselConfig.mjs';
import { latestCatalogueItems } from '../../lib/liveCatalogue.mjs';
import { birdById } from '../../data/birds';
import BirdCard from '../ui/BirdCard';
import ProductCard from '../ui/ProductCard';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import SectionHeading from '../ui/SectionHeading';

/**
 * Home Latest: the newest published items from the shared catalogue, sorted by
 * publication/creation time. Birds use the inquiry-only BirdCard.
 */
export default function LatestArrivals() {
  const { t } = useLocale();
  const { products } = useCatalog();
  const latest = latestCatalogueItems(products, 4);

  if (latest.length === 0) return null;

  return (
    <section className="py-16 sm:py-20" aria-label={t('latest.title')}>
      <div className="container-page">
        <SectionHeading
          eyebrow={t('latest.eyebrow')}
          title={t('latest.title')}
          subtitle={t('latest.subtitle')}
          action={{ label: t('latest.viewAll'), to: '/shop' }}
        />

        <ResponsiveCarousel
          mode="grid-4"
          className="mt-8"
          autoplayIntervalMs={CAROUSEL_AUTOPLAY_MS.latestArrivals}
          ariaLabel={t('latest.title')}
        >
          {latest.map((item) => {
            if (item.productType === 'bird') {
              const bird = birdById(item.id);
              return bird ? (
                <div key={item.id} className="flex h-full min-w-0 flex-col">
                  <BirdCard bird={bird} />
                </div>
              ) : null;
            }
            return (
              <div key={item.id} className="flex h-full min-w-0 flex-col">
                <ProductCard product={item} />
              </div>
            );
          })}
        </ResponsiveCarousel>
      </div>
    </section>
  );
}
