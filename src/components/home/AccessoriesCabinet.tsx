import { Link } from 'react-router-dom';
import { Feather, Fish, Shell } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { CAROUSEL_AUTOPLAY_MS } from '../../lib/carouselConfig.mjs';
import type { AccessoryGroup } from '../../types';
import Arrow from '../ui/Arrow';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import ResponsiveImage from '../ui/ResponsiveImage';
import SectionHeading from '../ui/SectionHeading';

interface ShelfItem {
  group: AccessoryGroup;
  icon: typeof Feather;
  image: string;
  title: { en: string; ar: string };
  subtitle: { en: string; ar: string };
  highlights: { en: string[]; ar: string[] };
  href: string;
}

const SHELVES: ShelfItem[] = [
  {
    group: 'birds',
    icon: Feather,
    image: '/images/toys-wood.jpg',
    title: { en: 'Bird Accessories', ar: 'إكسسوارات الطيور' },
    subtitle: {
      en: 'Architectural cages, perches, foraging toys, feeders, and cold-pressed nutrition.',
      ar: 'أقفاص مصممة ومجاثم وألعاب بحث ومغذيات وتغذية معصورة على البارد.',
    },
    highlights: {
      en: ['Salon cages', 'Natural perches', 'Foraging toys', 'Feeders & pellets'],
      ar: ['أقفاص الصالون', 'مجاثم طبيعية', 'ألعاب البحث', 'مغذيات وحبيبات'],
    },
    href: '/shop?species=accessories&group=birds',
  },
  {
    group: 'aquarium',
    icon: Fish,
    image: '/images/supplies-aquarium.jpg',
    title: { en: 'Aquarium Accessories', ar: 'إكسسوارات الأحواض والأسماك' },
    subtitle: {
      en: 'Rimless tanks, silent filters, circulation pumps, full-spectrum LED lights, and water care.',
      ar: 'أحواض صافية وفلاتر صامتة ومضخات وإضاءة متكاملة الطيف وعناية بالمياه.',
    },
    highlights: {
      en: ['Glass tanks', 'Silent filters', 'LED lights', 'Pumps & water care'],
      ar: ['أحواض زجاجية', 'فلاتر صامتة', 'إضاءة LED', 'مضخات وعناية بالمياه'],
    },
    href: '/shop?species=accessories&group=aquarium',
  },
  {
    group: 'tortoises',
    icon: Shell,
    image: '/images/supplies-tortoise.jpg',
    title: { en: 'Tortoise Accessories', ar: 'إكسسوارات السلاحف' },
    subtitle: {
      en: 'Ventilated habitats, UVB basking domes, ceramic heating equipment, and stable feeding dishes.',
      ar: 'بيوت مهواة ومصابيح UVB ومعدات التدفئة وأطباق التغذية الثابتة.',
    },
    highlights: {
      en: ['Oak habitats', 'UVB lighting', 'Heating gear', 'Feeding & hides'],
      ar: ['بيوت البلوط', 'إضاءة UVB', 'معدات التدفئة', 'أطباق ومخابئ'],
    },
    href: '/shop?species=accessories&group=tortoises',
  },
];

export default function AccessoriesCabinet() {
  const { L, lang } = useLocale();

  return (
    <section className="bg-ivory py-16 sm:py-20" aria-labelledby="accessories-cabinet-title">
      <div className="container-page">
        <SectionHeading
          eyebrow={L({ en: 'Curated Species Shelves', ar: 'خزانة المستلزمات المتخصصة' })}
          title={L({ en: 'Accessories Cabinet', ar: 'خزانة الإكسسوارات لكل نوع' })}
          subtitle={L({
            en: 'Organized directly into our unified shop so you can move straight to matched bird, aquarium, and tortoise gear.',
            ar: 'مرتّبة وموصولة مباشرة بالمتجر الموحّد لتصل بسرعة إلى مستلزمات الطيور والأحواض والسلاحف.',
          })}
          action={{
            label: L({ en: 'Browse all accessories', ar: 'كل الإكسسوارات' }),
            to: '/shop?species=accessories',
          }}
        />

        <div id="accessories-cabinet-title" className="mt-8">
          <ResponsiveCarousel
            mode="cabinet-3"
            autoplayIntervalMs={CAROUSEL_AUTOPLAY_MS.accessoriesCabinet}
            ariaLabel={L({ en: 'Accessories Cabinet', ar: 'خزانة الإكسسوارات لكل نوع' })}
          >
            {SHELVES.map((shelf) => {
              const Icon = shelf.icon;
              const tags = lang === 'ar' ? shelf.highlights.ar : shelf.highlights.en;
              return (
                <Link
                  key={shelf.group}
                  to={shelf.href}
                  className="group flex h-full flex-col overflow-hidden rounded-[22px] border border-hairline bg-white transition-[border-color,box-shadow] duration-200 hover:border-gold/55 hover:shadow-card"
                >
                <div className="relative aspect-[16/10] overflow-hidden bg-sand">
                  <ResponsiveImage
                    src={shelf.image}
                    alt={L(shelf.title)}
                    priority={false}
                    sizes="(min-width: 1024px) 32vw, (min-width: 640px) 46vw, 82vw"
                    className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                  <span className="absolute start-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-full bg-ivory/92 px-3 py-1 text-[10px] font-semibold text-emerald shadow-sm backdrop-blur">
                    <Icon className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
                    {L(shelf.title)}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-[16px] font-bold text-emerald">{L(shelf.title)}</h3>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-stone">
                    {L(shelf.subtitle)}
                  </p>

                  <ul className="mt-4 flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <li
                        key={tag}
                        className="rounded-full border border-hairline bg-sand/70 px-2.5 py-1 text-[10px] font-medium text-ink"
                      >
                        {tag}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-5 flex items-center justify-between border-t border-hairline pt-3.5 text-[11px] font-semibold text-emerald">
                    <span>{L({ en: 'Open in shop', ar: 'عرض في المتجر' })}</span>
                    <Arrow className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
                  </div>
                </div>
              </Link>
            );
          })}
          </ResponsiveCarousel>
        </div>
      </div>
    </section>
  );
}
