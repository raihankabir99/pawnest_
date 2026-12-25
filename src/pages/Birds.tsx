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
      className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-hairline bg-white/80 px-4 text-[12px] font-semibold text-emerald transition duration-300 hover:border-emerald hover:bg-emerald hover:text-ivory sm:h-11 sm:gap-2 sm:px-6 sm:text-[13px]"
      aria-label={compare.length > 0 ? `${t('compare.open')} (${compare.length}/3)` : t('compare.title')}
    >
      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
      <span>{compare.length > 0 ? t('compare.open') : t('compare.title')}</span>
      {compare.length > 0 && (
        <span className="tabular-nums text-[11px] opacity-80">({compare.length}/3)</span>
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

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3.5 md:grid-cols-3 lg:grid-cols-4 lg:gap-4">
          {birds.map((bird) => (
            <div key={bird.id} className="flex min-w-0">
              <BirdCard bird={bird} compact />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
