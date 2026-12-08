import { Link } from 'react-router-dom';
import { ArrowUpRight, Ruler } from 'lucide-react';
import type { LightingMood } from '../../types';
import { useLocale } from '../../context/LocaleContext';
import { sizeLabels, products } from '../../data/products';
import { formatSAR } from '../../lib/format';
import SectionHeading from '../ui/SectionHeading';
import LightingControl from './LightingControl';
import Arrow from '../ui/Arrow';

interface Props {
  mood: LightingMood;
  onSelectMood: (mood: LightingMood) => void;
}

export default function HabitatShowcase({ mood, onSelectMood }: Props) {
  const { t, L } = useLocale();
  const curated = products.filter((product) => product.category === 'cages-habitats').slice(0, 3);

  const moodLabelKey =
    mood === 'morning'
      ? 'lighting.morningLabel'
      : mood === 'golden'
        ? 'lighting.goldenLabel'
        : 'lighting.eveningLabel';

  return (
    <section className="bg-ivory py-16 sm:py-20">
      <div className="container-page">
        <SectionHeading
          eyebrow={t('habitats.eyebrow')}
          title={t('habitats.title')}
          subtitle={t('habitats.subtitle')}
          action={{ label: t('habitats.viewAll'), to: '/shop?category=cages-habitats' }}
        />

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {curated.map((product) => (
            <article
              key={product.id}
              className="group flex flex-col overflow-hidden rounded-[22px] border border-hairline bg-white transition duration-500 hover:border-gold/40 hover:shadow-card"
            >
              <Link to={`/product/${product.id}`} className="relative aspect-[4/3] overflow-hidden bg-sand">
                <img
                  src={product.images[0]}
                  alt={L(product.name)}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-[900ms] group-hover:scale-[1.05]"
                />
                <span className="absolute end-3 top-3 rounded-full bg-ivory/90 px-2.5 py-1 text-[9.5px] font-semibold text-emerald backdrop-blur">
                  {product.stock > 0 ? t('common.inStock') : t('common.outOfStock')}
                </span>
              </Link>

              <div className="flex flex-1 flex-col p-4">
                <h3 className="text-[13px] font-bold leading-snug text-ink">
                  <Link to={`/product/${product.id}`} className="transition hover:text-emerald">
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
        </div>

        <div className="mt-7 overflow-hidden rounded-[26px] border border-hairline bg-white">
          <div className="grid lg:grid-cols-[1.25fr_1fr]">
            <div className="mood-stage relative min-h-[220px] sm:min-h-[260px]" data-mood={mood}>
              <img
                src="/images/salon-interior.jpg"
                alt={L({
                  en: 'An Al Ahsa salon with warm light, an architectural aviary and palms',
                  ar: 'صالون في الأحساء بإضاءة دافئة ومجثم معماري ونخيل',
                })}
                loading="lazy"
                decoding="async"
                className="mood-media absolute inset-0 h-full w-full object-cover"
              />
              <div className="mood-scrim" aria-hidden="true" />
              <div className="absolute inset-x-3.5 bottom-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-ivory/92 px-3.5 py-2 backdrop-blur sm:inset-x-4 sm:bottom-4">
                <p className="text-[10.5px] font-semibold text-ink">{t('hero.locationBadge')}</p>
                <span className="text-[10px] font-medium text-emerald">{t(moodLabelKey)}</span>
              </div>
            </div>

            <div className="flex flex-col justify-center gap-3 p-5 sm:p-6">
              <p className="eyebrow">{t('habitats.moodPanelTitle')}</p>
              <LightingControl mood={mood} onSelectMood={onSelectMood} compact />
              <Link
                to="/contact"
                className="mt-1 inline-flex w-fit items-center gap-1.5 text-[11px] font-semibold text-emerald transition hover:text-gold-ink"
              >
                {t('visit.appointmentCta')}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
