import { Link } from 'react-router-dom';
import { Star, X } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { birdById, birdSizeLabels, temperamentLabels } from '../../data/birds';
import { birdMeta } from '../../data/birdMeta';
import { formatSAR } from '../../lib/format';
import { useDismiss } from '../../lib/useDismiss';

function Scale({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`${value} / 5`}>
      {Array.from({ length: 5 }).map((_, index) => (
        <span
          key={index}
          className={`h-1.5 w-3 rounded-full ${index < value ? 'bg-gold' : 'bg-hairline'}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

/**
 * Side-by-side comparison for up to three birds. Every value comes from the
 * bird record or its commercial metadata, so the deck cannot drift from the
 * catalogue.
 */
export default function CompareDrawer() {
  const { t, L, lang } = useLocale();
  const { compare, compareOpen, closeCompare, toggleCompare, clearCompare } = useStore();
  useDismiss(compareOpen, closeCompare);

  if (!compareOpen) return null;

  const birds = compare.map((id) => birdById(id)).filter((bird): bird is NonNullable<typeof bird> => Boolean(bird));

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={closeCompare}
        className="absolute inset-0 h-full w-full cursor-default bg-ink/45 backdrop-blur-sm"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('compare.title')}
        className="absolute inset-x-0 bottom-0 max-h-[92vh] overflow-hidden rounded-t-[26px] border border-hairline bg-ivory shadow-drawer sm:inset-y-0 sm:start-auto sm:end-0 sm:max-h-none sm:w-[720px] sm:rounded-none sm:rounded-s-[26px]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-emerald">{t('compare.title')}</h2>
            <p className="mt-0.5 text-[11px] text-stone">{t('compare.subtitle')}</p>
          </div>
          <button type="button" onClick={closeCompare} className="btn-icon" aria-label={t('common.close')}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[calc(92vh-76px)] overflow-auto px-4 py-4 sm:max-h-[calc(100vh-76px)]">
          {birds.length === 0 ? (
            <div className="py-14 text-center">
              <p className="text-[14px] font-semibold text-ink">{t('compare.empty')}</p>
              <p className="mx-auto mt-1 max-w-xs text-[11.5px] text-stone">{t('compare.emptyDesc')}</p>
              <Link to="/birds" onClick={closeCompare} className="btn-outline mt-4">
                {t('common.exploreBirds')}
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-separate border-spacing-0 text-start text-[11.5px]">
                <caption className="sr-only">{t('compare.title')}</caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-[118px] p-2" />
                    {birds.map((bird) => (
                      <th key={bird.id} scope="col" className="p-2 align-top">
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => toggleCompare(bird.id)}
                            aria-label={`${t('compare.remove')}: ${L(bird.name)}`}
                            className="absolute -end-1 -top-1 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-white text-stone transition hover:text-terracotta"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <img
                            src={bird.images[0]}
                            alt={L(bird.name)}
                            width={150}
                            height={150}
                            loading="lazy"
                            className="h-[92px] w-full rounded-xl border border-hairline object-cover"
                          />
                          <p className="mt-1.5 text-[12px] font-bold leading-snug text-ink">{L(bird.name)}</p>
                          <Link
                            to={`/birds/${bird.id}`}
                            onClick={closeCompare}
                            className="mt-0.5 inline-block text-[10px] font-semibold text-emerald underline underline-offset-2"
                          >
                            {t('compare.viewBird')}
                          </Link>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ['lifespan', (id: string) => L(birdById(id)!.lifespan)],
                      ['size', (id: string) => L(birdSizeLabels[birdById(id)!.size])],
                      ['temperament', (id: string) => L(temperamentLabels[birdById(id)!.temperament])],
                      ['space', (id: string) => L(birdMeta[id].minHabitat)],
                      ['budget', (id: string) => `${L({ en: 'from' })} ${formatSAR(birdMeta[id].priceFrom)} · ${t(`compare.tiers.${birdMeta[id].tier}`)}`],
                    ] as const
                  ).map(([label, render]) => (
                    <tr key={label} className="border-t border-hairline">
                      <th scope="row" className="border-t border-hairline p-2 py-3 align-top text-[10.5px] font-semibold uppercase tracking-[0.1em] text-stone">
                        {t(`compare.labels.${label}`)}
                      </th>
                      {birds.map((bird) => (
                        <td key={bird.id} className="border-t border-hairline p-2 py-3 align-top leading-relaxed text-ink/80">
                          {render(bird.id)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" className="border-t border-hairline p-2 py-3 align-top text-[10.5px] font-semibold uppercase tracking-[0.1em] text-stone">
                      {t('compare.labels.noise')}
                    </th>
                    {birds.map((bird) => (
                      <td key={bird.id} className="border-t border-hairline p-2 py-3">
                        <Scale value={birdMeta[bird.id].noiseLevel} />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="border-t border-hairline p-2 py-3 align-top text-[10.5px] font-semibold uppercase tracking-[0.1em] text-stone">
                      {t('compare.labels.talking')}
                    </th>
                    {birds.map((bird) => (
                      <td key={bird.id} className="border-t border-hairline p-2 py-3">
                        <Scale value={birdMeta[bird.id].talkLevel} />
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>

              <div className="mt-4 flex items-center justify-between gap-3">
                <p className="inline-flex items-center gap-1.5 text-[10.5px] text-stone">
                  <Star className="h-3 w-3 text-gold" aria-hidden="true" />
                  {birds.length}/3
                </p>
                <button
                  type="button"
                  onClick={clearCompare}
                  className="text-[10.5px] font-semibold text-stone underline underline-offset-4 transition hover:text-terracotta"
                >
                  {t('compare.clear')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
