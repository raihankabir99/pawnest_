import { ArrowLeftRight, X } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { birds } from '../data/birds';
import { useDocumentMeta } from '../lib/meta';
import { useStore } from '../context/StoreContext';
import PageHero from '../components/ui/PageHero';
import BirdCard from '../components/ui/BirdCard';
import BirdMatcher from '../components/birds/BirdMatcher';

export default function Birds() {
  const { t } = useLocale();
  const { compare, openCompare, clearCompare } = useStore();

  useDocumentMeta({
    title: { en: 'Birds available for inquiry · PawNest' },
    description: {
      en: 'Eight complete behaviour and health files from Al Hofuf, with a guided match that finds the bird for your home and budget.',
    },
    path: '/birds',
  });

  return (
    <>
      <PageHero eyebrow={t('birdPage.eyebrow')} title={t('birdPage.title')} subtitle={t('birdPage.subtitle')} />

      <BirdMatcher />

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

      {compare.length > 0 && (
        <div
          data-birdbot-avoid="true"
          className="fixed inset-x-0 bottom-[max(5.25rem,calc(var(--visit-bar-height,0px)+0.75rem))] z-[35] px-3.5 lg:bottom-6"
        >
          <div className="mx-auto flex max-w-2xl items-center gap-2.5 rounded-full border border-hairline bg-ivory/95 p-2 ps-4 shadow-lift backdrop-blur-lg sm:gap-3">
            <ArrowLeftRight className="h-4 w-4 shrink-0 text-gold-ink" aria-hidden="true" />
            <p className="min-w-0 flex-1 truncate text-[11.5px] text-stone">
              {compare.length} / 3 · {t('compare.title')}
            </p>
            <button
              type="button"
              onClick={openCompare}
              className="min-h-[36px] shrink-0 whitespace-nowrap rounded-full bg-emerald px-4 py-1.5 text-[11px] font-semibold text-ivory transition hover:bg-emerald-deep"
            >
              {t('compare.open')}
            </button>
            <button
              type="button"
              onClick={clearCompare}
              aria-label={t('compare.clear')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-stone transition hover:text-terracotta"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
