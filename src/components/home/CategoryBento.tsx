import { Link } from 'react-router-dom';
import { useLocale } from '../../context/LocaleContext';
import { categories } from '../../data/categories';
import SectionHeading from '../ui/SectionHeading';
import Arrow from '../ui/Arrow';

const spans = [
  'sm:col-span-2 lg:row-span-2',
  'lg:row-span-2',
  'sm:col-span-1',
  'sm:col-span-1',
];

export default function CategoryBento() {
  const { t, L } = useLocale();

  return (
    <section className="bg-ivory py-16 sm:py-20">
      <div className="container-page">
        <SectionHeading
          eyebrow={t('categories.eyebrow')}
          title={t('categories.title')}
          subtitle={t('categories.subtitle')}
        />

        <div className="mt-9 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4 lg:auto-rows-[228px]">
          {categories.map((category, index) => (
            <Link
              key={category.id}
              to={category.href}
              className={`group relative overflow-hidden rounded-[22px] border border-hairline bg-emerald-deep ${spans[index] ?? ''}`}
            >
              <img
                src={category.image}
                alt={L(category.name)}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1100ms] ease-out group-hover:scale-[1.06]"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(8,42,32,0.08) 0%, rgba(8,42,32,0.30) 48%, rgba(8,42,32,0.88) 100%)',
                }}
                aria-hidden="true"
              />
              <div className="relative flex h-full min-h-[220px] flex-col justify-end p-5">
                <span className="mb-2 w-fit rounded-full border border-gold/40 bg-emerald-deep/50 px-2.5 py-1 text-[9px] font-semibold text-gold-soft backdrop-blur">
                  {L(category.itemCountLabel)}
                </span>
                <h3
                  className={`text-[19px] font-bold leading-tight text-ivory ${
                    index === 0 ? 'sm:text-[24px]' : 'sm:text-[20px]'
                  }`}
                >
                  {L(category.name)}
                </h3>
                <p className="mt-1 max-w-sm text-[11.5px] leading-relaxed text-ivory/70">
                  {L(category.tagline)}
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-gold-soft">
                  {t('categories.exploreSection')}
                  <Arrow className="h-3 w-3 transition-transform duration-300 group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
