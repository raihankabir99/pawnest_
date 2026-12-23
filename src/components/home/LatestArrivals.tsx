import { useLocale } from '../../context/LocaleContext';
import { useCatalog } from '../../lib/catalog';
import { latestCatalogueItems } from '../../lib/liveCatalogue.mjs';
import { birdById } from '../../data/birds';
import BirdCard from '../ui/BirdCard';
import ProductCard from '../ui/ProductCard';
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

        <div className="mt-8 grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
          {latest.map((item) => {
            if (item.productType === 'bird') {
              const bird = birdById(item.id);
              return bird ? (
                <div key={item.id} className="min-w-0">
                  <BirdCard bird={bird} />
                </div>
              ) : null;
            }
            return (
              <div key={item.id} className="min-w-0">
                <ProductCard product={item} />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
