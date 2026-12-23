import { ArrowLeftRight } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { birds } from '../data/birds';
import { useDocumentMeta } from '../lib/meta';
import { useCatalog } from '../lib/catalog';
import { useStore } from '../context/StoreContext';
import PageHero from '../components/ui/PageHero';
import BirdCard from '../components/ui/BirdCard';
import BirdMatcher from '../components/birds/BirdMatcher';

export default function Birds() {
  useCatalog();
  const { t } = useLocale();
  const { compare, openCompare } = useStore();

  useDocumentMeta({
    title: { en: 'Birds available for inquiry · PawNest' },
    description: {
      en: 'Eight complete behaviour and health files from Al Hofuf, with a guided match that finds the bird for your home and budget.',
    },
    path: '/birds',
  });

  const compareButton = (
    <button
      type="button"
      onClick={openCompare}
      className="btn-outline whitespace-nowrap bg-white/60 px-5 py-[13px] sm:px-6"
      aria-label={compare.length > 0 ? `${t('compare.open')} (${compare.length}/3)` : t('compare.title')}
    >
      <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{compare.length > 0 ? t('compare.open') : t('compare.title')}</span>
      {compare.length > 0 && (
        <span className="tabular-nums text-[11.5px] opacity-80">({compare.length}/3)</span>
      )}
    </button>
  );

  return (
    <>
      <PageHero eyebrow={t('birdPage.eyebrow')} title={t('birdPage.title')} subtitle={t('birdPage.subtitle')} />

      <BirdMatcher secondaryAction={compareButton} />

      <div className="container-page pb-10 pt-6 sm:pb-12 sm:pt-8">
        <div className="flex flex-col gap-1 border-b border-hairline pb-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <p className="text-[12px] text-stone">
            <strong className="font-semibold tabular-nums text-ink">{birds.length}</strong>{' '}
            {t('birdPage.results')}
          </p>
          <p className="text-[11px] leading-relaxed text-gold-ink">{t('birdPage.inquiryNote')}</p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {birds.map((bird) => (
            <div key={bird.id} className="min-w-0">
              <BirdCard bird={bird} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
