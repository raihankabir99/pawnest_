import { useMemo, useState } from 'react';
import { ArrowLeftRight, SlidersHorizontal, X } from 'lucide-react';
import type { SpeciesFamily, Temperament, VocalAbility } from '../types';
import { useLocale } from '../context/LocaleContext';
import {
  birds,
  familyLabels,
  temperamentLabels,
  vocalLabels,
} from '../data/birds';
import { useDocumentMeta } from '../lib/meta';
import { useStore } from '../context/StoreContext';
import PageHero from '../components/ui/PageHero';
import BirdCard from '../components/ui/BirdCard';
import BirdMatcher from '../components/birds/BirdMatcher';

type AgeGroup = 'young' | 'adult' | 'mature';

const FAMILIES = Object.keys(familyLabels) as SpeciesFamily[];
const VOCALS: VocalAbility[] = ['moderate', 'high', 'exceptional'];
const TEMPERAMENTS: Temperament[] = ['gentle', 'playful', 'social', 'affectionate', 'independent'];
const AGE_GROUPS: AgeGroup[] = ['young', 'adult', 'mature'];

function ageGroupOf(months: number): AgeGroup {
  if (months < 12) return 'young';
  if (months <= 36) return 'adult';
  return 'mature';
}

export default function Birds() {
  const { t, L } = useLocale();
  const { compare, openCompare, clearCompare } = useStore();
  const [family, setFamily] = useState<SpeciesFamily[]>([]);
  const [vocal, setVocal] = useState<VocalAbility[]>([]);
  const [temperament, setTemperament] = useState<Temperament[]>([]);
  const [ageGroup, setAgeGroup] = useState<AgeGroup[]>([]);

  const toggle = <T,>(list: T[], value: T, setter: (next: T[]) => void) =>
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

  const activeCount = family.length + vocal.length + temperament.length + ageGroup.length;

  useDocumentMeta({
    title: { en: 'Birds available for inquiry · PawNest' },
    description: {
      en: 'Eight complete behaviour and health files from Al Hofuf, with a guided match that finds the bird for your home and budget.',
    },
    path: '/birds',
  });

  const filtered = useMemo(
    () =>
      birds.filter((bird) => {
        if (family.length && !family.includes(bird.family)) return false;
        if (vocal.length && !vocal.includes(bird.vocal)) return false;
        if (temperament.length && !temperament.includes(bird.temperament)) return false;
        if (ageGroup.length && !ageGroup.includes(ageGroupOf(bird.ageMonths))) return false;
        return true;
      }),
    [family, vocal, temperament, ageGroup],
  );

  const reset = () => {
    setFamily([]);
    setVocal([]);
    setTemperament([]);
    setAgeGroup([]);
  };

  const chipClass = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
      active
        ? 'border-emerald bg-emerald text-ivory'
        : 'border-hairline bg-white text-stone hover:border-emerald/40'
    }`;

  return (
    <>
      <PageHero eyebrow={t('birdPage.eyebrow')} title={t('birdPage.title')} subtitle={t('birdPage.subtitle')} />

      <BirdMatcher />

      <div className="container-page py-8 sm:py-10">
        <div className="rounded-2xl border border-hairline bg-white p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-[11.5px] font-semibold text-emerald">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {t('common.filters')}
              {activeCount > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald px-1 text-[9px] text-ivory">
                  {activeCount}
                </span>
              )}
            </p>
            {activeCount > 0 && (
              <button type="button" onClick={reset} className="text-[10.5px] font-semibold text-stone underline underline-offset-4 hover:text-emerald">
                {t('common.clearAll')}
              </button>
            )}
          </div>

          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-[92px] text-[10px] font-semibold uppercase tracking-[0.14em] text-stone">
                {t('birdPage.filterFamily')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {FAMILIES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggle(family, item, setFamily)}
                    aria-pressed={family.includes(item)}
                    className={chipClass(family.includes(item))}
                  >
                    {L(familyLabels[item])}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3.5">
              <span className="min-w-[92px] text-[10px] font-semibold uppercase tracking-[0.14em] text-stone">
                {t('birdPage.filterVocal')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {VOCALS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggle(vocal, item, setVocal)}
                    aria-pressed={vocal.includes(item)}
                    className={chipClass(vocal.includes(item))}
                  >
                    {L(vocalLabels[item])}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3.5">
              <span className="min-w-[92px] text-[10px] font-semibold uppercase tracking-[0.14em] text-stone">
                {t('birdPage.filterTemperament')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {TEMPERAMENTS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggle(temperament, item, setTemperament)}
                    aria-pressed={temperament.includes(item)}
                    className={chipClass(temperament.includes(item))}
                  >
                    {L(temperamentLabels[item])}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3.5">
              <span className="min-w-[92px] text-[10px] font-semibold uppercase tracking-[0.14em] text-stone">
                {t('birdPage.filterAge')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {AGE_GROUPS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggle(ageGroup, item, setAgeGroup)}
                    aria-pressed={ageGroup.includes(item)}
                    className={chipClass(ageGroup.includes(item))}
                  >
                    {t(`birdPage.age${item.charAt(0).toUpperCase()}${item.slice(1)}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mb-5 mt-6 flex items-center justify-between gap-3">
          <p className="text-[12px] text-stone">
            <strong className="font-semibold text-ink">{filtered.length}</strong> {t('birdPage.results')}
          </p>
          <p className="text-[10.5px] text-gold-ink">{t('birdPage.inquiryNote')}</p>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-hairline bg-white py-16 text-center">
            <h2 className="text-[15px] font-bold text-ink">{t('common.noResults')}</h2>
            <button type="button" onClick={reset} className="btn-outline mt-4">
              {t('common.resetFilters')}
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((bird) => (
              <BirdCard key={bird.id} bird={bird} />
            ))}
          </div>
        )}
      </div>

      {compare.length > 0 && (
        <div className="fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 px-4 lg:bottom-6">
          <div className="mx-auto flex max-w-2xl items-center gap-3 rounded-full border border-hairline bg-ivory/95 p-2 ps-4 shadow-lift backdrop-blur-lg">
            <ArrowLeftRight className="h-4 w-4 shrink-0 text-gold-ink" aria-hidden="true" />
            <p className="min-w-0 flex-1 truncate text-[11.5px] text-stone">
              {compare.length} / 3 · {t('compare.title')}
            </p>
            <button
              type="button"
              onClick={openCompare}
              className="rounded-full bg-emerald px-4 py-2 text-[11px] font-semibold text-ivory"
            >
              {t('compare.open')}
            </button>
            <button
              type="button"
              onClick={clearCompare}
              aria-label={t('compare.clear')}
              className="flex h-8 w-8 items-center justify-center rounded-full text-stone transition hover:text-terracotta"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
