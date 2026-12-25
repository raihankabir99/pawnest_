import { Link } from 'react-router-dom';
import { Bird, Feather, Fish, Home, Package, Shapes, Shell, Wheat, type LucideIcon } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { categories } from '../../data/categories';
import Arrow from '../ui/Arrow';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import ResponsiveImage from '../ui/ResponsiveImage';
import SectionHeading from '../ui/SectionHeading';

const CATEGORY_EDITORIAL: Record<
  string,
  {
    title: { en: string; ar: string };
    subtitle: { en: string; ar: string };
    Icon: LucideIcon;
    iconTone: string;
  }
> = {
  'rare-parrots': {
    title: { en: 'Rare Parrots', ar: 'الببغاوات النادرة' },
    subtitle: { en: 'Companions with lifelong bonds', ar: 'رفقاء بروابط تدوم مدى الحياة' },
    Icon: Bird,
    iconTone: 'text-emerald-soft',
  },
  'cages-habitats': {
    title: { en: 'Cages & Architecture', ar: 'الأقفاص والعمارة' },
    subtitle: { en: 'Habitats designed for avian freedom', ar: 'موائل مصمّمة لحرية الطيور' },
    Icon: Home,
    iconTone: 'text-gold-ink',
  },
  'food-nutrition': {
    title: { en: 'Gourmet Food', ar: 'الغذاء الفاخر' },
    subtitle: { en: 'Selected ingredients with clear batch details', ar: 'مكوّنات مختارة بتفاصيل دفعات واضحة' },
    Icon: Wheat,
    iconTone: 'text-emerald-soft',
  },
  'toys-enrichment': {
    title: { en: 'Toys & Enrichment', ar: 'الألعاب والإثراء' },
    subtitle: { en: 'Daily sensory play & mental foraging', ar: 'لعب حسي يومي وإثراء ذهني' },
    Icon: Shapes,
    iconTone: 'text-gold-ink',
  },
};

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
              <ResponsiveImage
                src={image}
                alt={t(labelKey)}
                priority={false}
                sizes="(min-width: 1024px) 24vw, (min-width: 640px) 46vw, 66vw"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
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
                  <Arrow className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1 rtl:group-hover:-translate-x-1" />
                </span>
              </div>
            </Link>
          ))}
        </ResponsiveCarousel>

        {/* Premium editorial 2x2 category collection cards */}
        <nav
          aria-label={t('categories.eyebrow')}
          className="mt-5 grid grid-cols-2 gap-2.5 sm:mt-7 sm:gap-4"
        >
          {categories.map((category) => {
            const editorial = CATEGORY_EDITORIAL[category.id];
            const Icon = editorial?.Icon ?? Feather;
            const titleText = editorial ? L(editorial.title) : L(category.name);
            const subtitleText = editorial ? L(editorial.subtitle) : L(category.tagline);
            const iconTone = editorial?.iconTone ?? 'text-emerald-soft';

            return (
              <Link
                key={category.id}
                to={category.href}
                className="group flex h-full min-h-[100px] min-w-0 flex-col justify-between rounded-2xl border border-hairline bg-[#FCFBF8] p-3 text-start shadow-[0_6px_22px_-16px_rgba(14,59,46,0.2)] transition duration-300 hover:-translate-y-0.5 hover:border-gold/55 hover:shadow-card motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:min-h-[132px] sm:p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <Icon
                    className={`h-5 w-5 shrink-0 sm:h-6 sm:w-6 ${iconTone}`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hairline bg-ivory text-emerald transition duration-300 group-hover:border-emerald/40 group-hover:bg-white sm:hidden"
                    aria-hidden="true"
                  >
                    <Arrow className="h-3.5 w-3.5" />
                  </span>
                </div>

                <div className="mt-2.5 flex flex-1 items-start justify-between gap-2.5 sm:mt-4 sm:items-end sm:gap-3">
                  <span className="min-w-0">
                    <span className="block font-editorial text-sm font-medium leading-snug tracking-tight text-emerald sm:text-base lg:text-[18px]">
                      {titleText}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[11px] leading-normal text-stone sm:text-xs">
                      {subtitleText}
                    </span>
                  </span>
                  <span
                    className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline bg-ivory text-emerald transition duration-300 group-hover:border-emerald/40 group-hover:bg-white sm:flex"
                    aria-hidden="true"
                  >
                    <Arrow className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
