import { useLocale } from '../../context/LocaleContext';
import { products } from '../../data/products';
import ProductCard from '../ui/ProductCard';
import SectionHeading from '../ui/SectionHeading';

export default function FeaturedProducts() {
  const { t } = useLocale();
  const featured = products.filter((product) => product.featured).slice(0, 4);

  return (
    <section className="border-y border-hairline bg-white/60 py-16 sm:py-20">
      <div className="container-page">
        <SectionHeading
          eyebrow={t('featured.eyebrow')}
          title={t('featured.title')}
          subtitle={t('featured.subtitle')}
          action={{ label: t('featured.viewAll'), to: '/shop' }}
        />

        <div className="mt-8 grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
          {featured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
}
