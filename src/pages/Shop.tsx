import { useCallback, useDeferredValue, useEffect, useMemo, useState, useTransition } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchX, SlidersHorizontal, X } from 'lucide-react';
import type { BirdSize, CategoryId } from '../types';
import { useLocale } from '../context/LocaleContext';
import { brands, categoryLabels, priceBounds, products, sizeLabels } from '../data/products';
import { categories } from '../data/categories';
import { formatSAR } from '../lib/format';
import { productMatchesQuery } from '../lib/searchCatalog';
import { useDismiss } from '../lib/useDismiss';
import { useDocumentMeta } from '../lib/meta';
import PageHero from '../components/ui/PageHero';
import ProductCard from '../components/ui/ProductCard';
import SearchSuggestions from '../components/search/SearchSuggestions';
import RecentlyViewedStrip from '../components/ui/RecentlyViewedStrip';

type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'rating';

const PRODUCT_CATEGORIES = categories.map((category) => category.id);
const SIZES: BirdSize[] = ['small', 'medium', 'large'];

/** Per-shelf counts, computed once instead of on every slider tick. */
const CATEGORY_COUNTS = new Map<CategoryId, number>(
  categories.map((category) => [
    category.id,
    products.filter((product) => product.category === category.id).length,
  ]),
);

export default function Shop() {
  const { t, L, lang } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const categoryParam = searchParams.get('category') as CategoryId | null;
  const query = searchParams.get('q') ?? '';
  const [isPending, startTransition] = useTransition();

  const [selectedCategories, setSelectedCategories] = useState<CategoryId[]>(
    categoryParam && PRODUCT_CATEGORIES.includes(categoryParam) ? [categoryParam] : [],
  );
  const [selectedSizes, setSelectedSizes] = useState<BirdSize[]>([]);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState(priceBounds.max);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>('featured');
  const [filtersOpen, setFiltersOpen] = useState(false);

  // The range thumb follows the pointer immediately; the grid catches up on
  // the deferred value instead of blocking every pixel of movement.
  const deferredMaxPrice = useDeferredValue(maxPrice);

  // The mobile filter sheet is a modal surface: Escape closes it and the page
  // behind it does not scroll, matching the cart and menu drawers.
  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  useDismiss(filtersOpen, closeFilters);
  useEffect(() => {
    if (!filtersOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [filtersOpen]);

  useDocumentMeta({
    title: { en: 'Shop · habitats, nutrition & enrichment · PawNest' },
    description: {
      en: 'Architectural habitats, premium nutrition and enrichment from PawNest in Al Ahsa — SAR pricing and delivery across the Kingdom.',
    },
    path: '/shop',
  });

  useEffect(() => {
    setSelectedCategories(categoryParam && PRODUCT_CATEGORIES.includes(categoryParam) ? [categoryParam] : []);
  }, [categoryParam]);

  const toggleCategory = (id: CategoryId) =>
    startTransition(() =>
      setSelectedCategories((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      ),
    );

  const toggleSize = (size: BirdSize) =>
    startTransition(() =>
      setSelectedSizes((prev) =>
        prev.includes(size) ? prev.filter((item) => item !== size) : [...prev, size],
      ),
    );

  const toggleBrand = (brand: string) =>
    startTransition(() =>
      setSelectedBrands((prev) =>
        prev.includes(brand) ? prev.filter((item) => item !== brand) : [...prev, brand],
      ),
    );

  const reset = () => {
    startTransition(() => {
      setSelectedCategories([]);
      setSelectedSizes([]);
      setSelectedBrands([]);
      setMaxPrice(priceBounds.max);
      setInStockOnly(false);
      setSort('featured');
    });
    if (searchParams.get('q') || searchParams.get('category')) {
      setSearchParams({}, { replace: true });
    }
  };

  const activeCount =
    selectedCategories.length +
    selectedSizes.length +
    selectedBrands.length +
    (inStockOnly ? 1 : 0) +
    (maxPrice < priceBounds.max ? 1 : 0) +
    (query ? 1 : 0);

  const filtered = useMemo(() => {
    const list = products.filter((product) => {
      if (selectedCategories.length && !selectedCategories.includes(product.category)) return false;
      if (selectedSizes.length && !(product.sizes ?? []).some((size) => selectedSizes.includes(size)))
        return false;
      if (selectedBrands.length && !selectedBrands.includes(product.brand)) return false;
      if (product.price > deferredMaxPrice) return false;
      if (inStockOnly && product.stock <= 0) return false;
      // Arabic-aware match: articles, hamza forms, tashkeel and synonyms.
      if (query.trim() && !productMatchesQuery(product, query)) return false;
      return true;
    });

    switch (sort) {
      case 'price-asc':
        return [...list].sort((a, b) => a.price - b.price);
      case 'price-desc':
        return [...list].sort((a, b) => b.price - a.price);
      case 'rating':
        return [...list].sort((a, b) => b.rating - a.rating);
      default:
        return [...list].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    }
  }, [selectedCategories, selectedSizes, selectedBrands, deferredMaxPrice, inStockOnly, sort, query]);

  const pickSuggestion = (term: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('q', term);
    setSearchParams(next);
  };

  const filtersPanel = (
    <div className="space-y-6">
      <fieldset>
        <legend className="field-label">{t('shop.category')}</legend>
        <div className="space-y-2">
          {categories.map((category) => (
            <label key={category.id} className="flex cursor-pointer items-center gap-2.5 text-[12px] text-ink/80">
              <input
                type="checkbox"
                checked={selectedCategories.includes(category.id)}
                onChange={() => toggleCategory(category.id)}
                className="h-4 w-4 rounded border-hairline accent-[#0E3B2E]"
              />
              <span className="flex-1">{L(categoryLabels[category.id])}</span>
              <span className="text-[10px] text-stone">
                {CATEGORY_COUNTS.get(category.id) ?? 0}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="border-t border-hairline pt-5">
        <legend className="field-label">{t('shop.birdSize')}</legend>
        <div className="flex flex-wrap gap-2">
          {SIZES.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => toggleSize(size)}
              aria-pressed={selectedSizes.includes(size)}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                selectedSizes.includes(size)
                  ? 'border-emerald bg-emerald text-ivory'
                  : 'border-hairline bg-white text-stone hover:border-emerald/40'
              }`}
            >
              {L(sizeLabels[size])}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="border-t border-hairline pt-5">
        <legend className="field-label">{t('shop.brand')}</legend>
        <div className="space-y-2">
          {brands.map((brand) => (
            <label key={brand} className="flex cursor-pointer items-center gap-2.5 text-[12px] text-ink/80">
              <input
                type="checkbox"
                checked={selectedBrands.includes(brand)}
                onChange={() => toggleBrand(brand)}
                className="h-4 w-4 rounded border-hairline accent-[#0E3B2E]"
              />
              {brand}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="border-t border-hairline pt-5">
        <legend className="field-label">{t('shop.price')}</legend>
        <input
          type="range"
          min={priceBounds.min}
          max={priceBounds.max}
          step={50}
          value={maxPrice}
          onChange={(event) => setMaxPrice(Number(event.target.value))}
          className="range-gold"
          aria-label={t('shop.price')}
        />
        <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums text-stone">
          <span>{formatSAR(priceBounds.min)}</span>
          <span className="font-semibold text-emerald">{formatSAR(maxPrice)}</span>
        </div>
      </fieldset>

      <label className="flex cursor-pointer items-center gap-2.5 border-t border-hairline pt-5 text-[12px] text-ink/80">
        <input
          type="checkbox"
          checked={inStockOnly}
          onChange={(event) => setInStockOnly(event.target.checked)}
          className="h-4 w-4 rounded border-hairline accent-[#0E3B2E]"
        />
        {t('shop.inStockOnly')}
      </label>

      <button
        type="button"
        onClick={reset}
        className="w-full rounded-full border border-hairline py-2.5 text-[11.5px] font-semibold text-stone transition hover:border-emerald/40 hover:text-emerald"
      >
        {t('common.clearAll')}
      </button>
    </div>
  );

  return (
    <>
      <PageHero eyebrow={t('shop.eyebrow')} title={t('shop.title')} subtitle={t('shop.subtitle')} />

      <div className="container-page py-8 sm:py-10">
        {query && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-white px-4 py-2.5 text-[11.5px] text-stone">
            <span>
              {'Results for'}: <strong className="text-ink">{query}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.delete('q');
                setSearchParams(next);
              }}
              className="ms-auto inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              {t('common.clearAll')}
            </button>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl border border-hairline bg-white p-5">{filtersPanel}</div>
          </aside>

          <div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] text-stone">
                {t('shop.showing')} <strong className="font-semibold text-ink">{filtered.length}</strong>{' '}
                {t('shop.of')} {products.length} {t('shop.products')}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className="inline-flex items-center gap-2 rounded-full border border-hairline bg-white px-4 py-2.5 text-[11.5px] font-semibold text-emerald lg:hidden"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('common.filters')}
                  {activeCount > 0 && (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald text-[9px] text-ivory">
                      {activeCount}
                    </span>
                  )}
                </button>

                <label htmlFor="sort" className="sr-only">
                  {t('common.sortBy')}
                </label>
                <select
                  id="sort"
                  value={sort}
                  onChange={(event) => setSort(event.target.value as SortKey)}
                  className="rounded-full border border-hairline bg-white px-4 py-2.5 text-[11.5px] font-medium text-ink focus:border-emerald focus:outline-none"
                >
                  <option value="featured">{t('shop.sortFeatured')}</option>
                  <option value="price-asc">{t('shop.sortPriceAsc')}</option>
                  <option value="price-desc">{t('shop.sortPriceDesc')}</option>
                  <option value="rating">{t('shop.sortRating')}</option>
                </select>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-hairline bg-white px-5 py-12 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sand">
                  <SearchX className="h-5 w-5 text-gold-ink" aria-hidden="true" />
                </span>
                <h2 className="mt-3 text-[15px] font-bold text-ink">{t('common.noResults')}</h2>
                <p className="mx-auto mt-1.5 max-w-md text-[12px] leading-relaxed text-stone">
                  {query
                    ? `Nothing matches “${query}”. Try a broader term or one of the suggestions below.`
                    : t('shop.emptyDesc')}
                </p>
                <SearchSuggestions
                  onPick={pickSuggestion}
                  title={t('shop.emptySuggestions')}
                  showNote
                  className="mx-auto mt-5 max-w-md text-start"
                />
                <button type="button" onClick={reset} className="btn-outline mt-5">
                  {t('common.resetFilters')}
                </button>
              </div>
            ) : (
              // The grid stays in place while a filter settles: a dimmed frame
              // beats swapping in a skeleton and shifting the page.
              <div
                aria-busy={isPending}
                className={`grid grid-cols-2 gap-3.5 transition-opacity duration-200 sm:gap-4 xl:grid-cols-3 ${
                  isPending ? 'opacity-60' : 'opacity-100'
                }`}
              >
                {filtered.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}

            <div className="mt-10">
              <RecentlyViewedStrip type="product" />
            </div>
          </div>
        </div>
      </div>

      {filtersOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={() => setFiltersOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-ink/45 backdrop-blur-sm"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('shop.drawerTitle')}
            className="sheet-panel absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-[26px] bg-ivory p-5"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[14px] font-bold text-ink">{t('common.filters')}</h2>
              <button type="button" onClick={() => setFiltersOpen(false)} className="btn-icon" aria-label={t('common.close')}>
                <X className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </div>
            {filtersPanel}
            <button type="button" onClick={() => setFiltersOpen(false)} className="btn-primary mt-4 w-full">
              {t('shop.showResults')} ({filtered.length})
            </button>
          </div>
        </div>
      )}
    </>
  );
}
