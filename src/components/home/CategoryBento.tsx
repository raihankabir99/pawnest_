import { Link } from 'react-router-dom';
import { Feather, Fish, Package, Shell } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { categories } from '../../data/categories';
import Arrow from '../ui/Arrow';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import SectionHeading from '../ui/SectionHeading';

const SPECIES_CARDS = [
  {
    id: 'birds',
    labelKey: 'nav.birds',
    tagline: { en: 'Documented profiles & care', ar: 'ملفات موثّقة وعناية متخصصة' },
    image: '/images/hero-macaw.jpg',
    href: '/birds',
    Icon: Feather,
  },
  {
    id: 'aquarium-fish',
    labelKey: 'nav.aquarium',
    tagline: { en: 'Rimless tanks & freshwater care', ar: 'أحواض زجاجية وعناية مائية' },
    image: '/images/hero-aquarium.jpg',
    href: '/shop?species=aquarium-fish',
    Icon: Fish,
  },
  {
    id: 'tortoises',
    labelKey: 'nav.tortoises',
    tagline: { en: 'Oak habitats & UVB lighting', ar: 'موائل البلوط وإضاءة UVB' },
    image: '/images/hero-tortoise.jpg',
    href: '/shop?species=tortoises',
    Icon: Shell,
  },
  {
    id: 'accessories',
    labelKey: 'nav.accessories',
    tagline: { en: 'Species-matched daily gear', ar: 'مستلزمات متناغمة لكل نوع' },
    image: '/images/hero-accessories.jpg',
    href: '/shop?species=accessories',
    Icon: Package,
  },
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

        <ResponsiveCarousel
          mode="category-4"
          className="mt-9"
          showDots={false}
          ariaLabel={t('categories.departmentsLabel')}
        >
          {SPECIES_CARDS.map(({ id, labelKey, tagline, image, href, Icon }) => (
            <Link
              key={id}
              to={href}
              className="group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-[22px] border border-hairline bg-emerald-deep sm:aspect-[4/4.3]"
            >
              <img
                src={image}
                alt={t(labelKey)}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1100ms] ease-out group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(8,42,32,0.06) 0%, rgba(8,42,32,0.28) 48%, rgba(8,42,32,0.88) 100%)',
                }}
                aria-hidden="true"
              />
              <div className="relative flex flex-col justify-end p-5">
                <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl border border-gold/40 bg-emerald-deep/65 text-gold-soft backdrop-blur">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <h3 className="text-[19px] font-bold leading-tight text-ivory sm:text-[20px]">
                  {t(labelKey)}
                </h3>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ivory/80">
                  {L(tagline)}
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-gold-soft">
                  {t('categories.exploreSection')}
                  <Arrow className="h-3 w-3 transition-transform duration-300 group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
                </span>
              </div>
            </Link>
          ))}
        </ResponsiveCarousel>

        {/* Preserve direct links to established shop category collections */}
        <nav
          aria-label={t('categories.eyebrow')}
          className="mt-6 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4"
        >
          {categories.map((category) => (
            <Link
              key={category.id}
              to={category.href}
              className="group flex items-center justify-between gap-2 rounded-2xl border border-hairline bg-white px-4 py-3 transition hover:border-gold/55 hover:shadow-card"
            >
              <span className="min-w-0">
                <span className="block truncate text-[12px] font-bold text-ink">{L(category.name)}</span>
                <span className="block truncate text-[10px] text-stone">{L(category.tagline)}</span>
              </span>
              <Arrow className="h-3.5 w-3.5 shrink-0 text-stone transition group-hover:text-emerald" />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
