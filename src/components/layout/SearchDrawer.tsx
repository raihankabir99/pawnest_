import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { useDismiss } from '../../lib/useDismiss';
import { formatSAR } from '../../lib/format';
import { categoryLabels } from '../../data/products';
import { searchBirds, searchProducts } from '../../lib/searchCatalog';
import SearchSuggestions from '../search/SearchSuggestions';

export default function SearchDrawer() {
  const { searchOpen, closeSearch } = useStore();
  const { t, L, lang } = useLocale();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useDismiss(searchOpen, closeSearch);

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      const timer = window.setTimeout(() => inputRef.current?.focus(), 120);
      return () => window.clearTimeout(timer);
    }
  }, [searchOpen]);

  const term = query.trim();

  // Arabic-normalised, synonym-aware matching shared with the shop page.
  const productMatches = useMemo(() => (term.length < 2 ? [] : searchProducts(term, 4)), [term]);
  const birdMatches = useMemo(() => {
    if (term.length < 2) return [];
    const direct = searchBirds(term, 3);
    if (direct.length > 0) return direct;
    // The drawer is a narrower surface than the shop: if a synonym matched a
    // bird family, show one example rather than nothing.
    return [];
  }, [term]);

  if (!searchOpen) return null;

  const hasResults = productMatches.length > 0 || birdMatches.length > 0;

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={closeSearch}
        className="absolute inset-0 h-full w-full cursor-default bg-ink/45 backdrop-blur-sm"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('search.title')}
        className="sheet-panel relative mx-auto mt-[8vh] w-[min(780px,94vw)] overflow-hidden rounded-[26px] border border-hairline bg-ivory shadow-drawer"
      >
        <div className="flex items-center gap-3 border-b border-hairline px-4 py-3.5 sm:px-5">
          <Search className="h-[18px] w-[18px] shrink-0 text-gold" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('search.placeholder')}
            aria-label={t('search.title')}
            className="w-full bg-transparent text-[14px] text-ink placeholder:text-stone/70 focus:outline-none"
          />
          <button type="button" onClick={closeSearch} className="btn-icon" aria-label={t('common.close')}>
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[68vh] overflow-y-auto px-4 py-4 sm:px-5">
          {term.length < 2 ? (
            <div>
              <SearchSuggestions onPick={setQuery} title={t('search.popular')} showNote />
              <p className="mt-4 text-[11.5px] text-stone">{t('search.hint')}</p>
            </div>
          ) : !hasResults ? (
            <div className="py-4 text-center">
              <p className="text-[14px] font-semibold text-ink">{t('search.empty')}</p>
              <p className="mt-1 text-[12px] text-stone">{t('search.emptyDesc')}</p>
              <SearchSuggestions
                onPick={setQuery}
                title={t('search.suggestionsTitle')}
                showNote
                className="mt-5 text-start"
              />
            </div>
          ) : (
            <div className="space-y-5">
              {productMatches.length > 0 && (
                <div>
                  <p className="eyebrow mb-2">{t('search.products')}</p>
                  <ul className="divide-y divide-hairline">
                    {productMatches.map((product) => (
                      <li key={product.id}>
                        <Link
                          to={`/product/${product.id}`}
                          onClick={closeSearch}
                          className="flex items-center gap-3 py-2.5 transition hover:opacity-80"
                        >
                          <img
                            src={product.images[0]}
                            alt={L(product.name)}
                            width={44}
                            height={44}
                            loading="lazy"
                            className="h-11 w-11 rounded-lg border border-hairline object-cover"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-semibold text-ink">
                              {L(product.name)}
                            </span>
                            <span className="text-[10.5px] uppercase tracking-wider text-stone">
                              {L(categoryLabels[product.category] ?? { en: product.category })}
                            </span>
                          </span>
                          <span className="shrink-0 text-[12px] font-bold tabular-nums text-emerald">
                            {formatSAR(product.price)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {birdMatches.length > 0 && (
                <div>
                  <p className="eyebrow mb-2">{t('search.birds')}</p>
                  <ul className="divide-y divide-hairline">
                    {birdMatches.map((bird) => (
                      <li key={bird.id}>
                        <Link
                          to={`/birds/${bird.id}`}
                          onClick={closeSearch}
                          className="flex items-center gap-3 py-2.5 transition hover:opacity-80"
                        >
                          <img
                            src={bird.images[0]}
                            alt={L(bird.name)}
                            width={44}
                            height={44}
                            loading="lazy"
                            className="h-11 w-11 rounded-full border border-hairline object-cover"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-semibold text-ink">
                              {L(bird.name)}
                            </span>
                            <span className="text-[10.5px] text-stone">{bird.latinName}</span>
                          </span>
                          <span className="shrink-0 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] font-semibold text-gold-ink">
                            {t('common.priceOnRequest')}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <Link
                to={`/shop?q=${encodeURIComponent(query)}`}
                onClick={closeSearch}
                className="block rounded-xl bg-emerald px-4 py-3 text-center text-[12px] font-semibold text-ivory transition hover:bg-emerald-deep"
              >
                {t('search.viewAll')}
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
