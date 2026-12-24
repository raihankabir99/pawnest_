import { Link } from 'react-router-dom';
import { Info, ShieldCheck } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { birds } from '../../data/birds';
import { useCatalog } from '../../lib/catalog';
import { CAROUSEL_AUTOPLAY_MS } from '../../lib/carouselConfig.mjs';
import { selectBirdShowcase } from '../../lib/homepageSelection.mjs';
import BirdCard from '../ui/BirdCard';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import SectionHeading from '../ui/SectionHeading';

export default function BirdsShowcase() {
  useCatalog();
  const { t } = useLocale();
  const featured = selectBirdShowcase(birds, birds.length);
  const additional = birds.filter(
    (bird) => bird && bird.family && !featured.some((item) => item.id === bird.id),
  );
  const showcase = [...featured, ...additional].slice(0, 6);

  return (
    <section className="relative overflow-hidden bg-emerald py-16 sm:py-20">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(228,210,166,0.9) 1px, transparent 0)',
          backgroundSize: '26px 26px',
        }}
        aria-hidden="true"
      />
      <div className="container-page relative">
        <SectionHeading
          tone="dark"
          eyebrow={t('birdsShowcase.eyebrow')}
          title={t('birdsShowcase.title')}
          subtitle={t('birdsShowcase.subtitle')}
          action={{ label: t('birdsShowcase.viewAll'), to: '/birds' }}
        />

        <ResponsiveCarousel
          mode="carousel-3"
          tone="dark"
          className="mt-8"
          autoplayIntervalMs={CAROUSEL_AUTOPLAY_MS.birdsShowcase}
          ariaLabel={t('birdsShowcase.title')}
        >
          {showcase.map((bird) => (
            <BirdCard key={bird.id} bird={bird} />
          ))}
        </ResponsiveCarousel>

        <div className="mt-7 flex flex-col gap-3 rounded-2xl border border-ivory/15 bg-emerald-deep/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2.5 text-[11px] leading-relaxed text-ivory/70">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
            {t('birdsShowcase.subtitle')}
          </p>
          <Link
            to="/contact"
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-gold/40 px-4 py-2 text-[11px] font-semibold text-gold-soft transition hover:bg-gold hover:text-emerald-deep"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            {t('nav.bookVisit')}
          </Link>
        </div>
      </div>
    </section>
  );
}
