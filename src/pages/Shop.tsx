import { useCallback, useDeferredValue, useEffect, useMemo, useState, useTransition } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, SearchX, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import type { AccessoryGroup, BirdSize, CategoryId, UnifiedShopSpecies } from '../types';
import { useLocale } from '../context/LocaleContext';
import { birds } from '../data/birds';
import { brands, categoryLabels, priceBounds, products, sizeLabels } from '../data/products';
import { formatSAR } from '../lib/format';
import { birdMatchesQuery, productMatchesQuery } from '../lib/searchCatalog';
import {
  buildActiveFilterChips,
  productMatchesSpecies,
  reconcileFiltersForSpecies,
  removeActiveFilterChip,
  sortCuratedProducts,
  speciesSupportsSizes,
  type ActiveFilterChip,
} from '../lib/shopFilters.mjs';
import { useStorefrontConfig } from '../lib/storefrontConfig';
import { useDismiss } from '../lib/useDismiss';
import { useDocumentMeta } from '../lib/meta';
import { waLink } from '../lib/whatsapp';
import Arrow from '../components/ui/Arrow';
import BirdCard from '../components/ui/BirdCard';
import PageHero from '../components/ui/PageHero';
import ProductCard from '../components/ui/ProductCard';
import RecentlyViewedStrip from '../components/ui/RecentlyViewedStrip';
import SearchSuggestions from '../components/search/SearchSuggestions';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';

type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'rating';

const SUPPLY_CATEGORY_IDS: CategoryId[] = [
  'cages-habitats',
  'food-nutrition',
  'toys-enrichment',
  'care-grooming',
  'aquarium-fish',
  'tortoises',
  'accessories',
].filter((id): id is CategoryId => products.some((p) => p.category === id));

const SIZES: BirdSize[] = ['small', 'medium', 'large'];

const ACCESSORY_GROUPS: Array<{ id: AccessoryGroup | 'all'; label: { en: string; ar: string } }> = [
  { id: 'all', label: { en: 'All Accessories', ar: 'كل الإكسسوارات' } },
  { id: 'birds', label: { en: 'Bird Accessories', ar: 'إكسسوارات الطيور' } },
  { id: 'aquarium', label: { en: 'Aquarium Accessories', ar: 'إكسسوارات الأحواض' } },
  { id: 'tortoises', label: { en: 'Tortoise Accessories', ar: 'إكسسوارات السلاحف' } },
];

function parseSpeciesParam(value: string | null): UnifiedShopSpecies {
  if (
    value === 'all' ||
    value === 'birds' ||
    value === 'aquarium-fish' ||
    value === 'tortoises' ||
    value === 'accessories'
  ) {
    return value;
  }
  return 'all';
}

function parseGroupParam(value: string | null): AccessoryGroup | 'all' {
  if (value === 'birds' || value === 'aquarium' || value === 'tortoises') {
    return value;
  }
  return 'all';
}

export default function Shop() {
  const { t, L } = useLocale();
  const { shopCategories } = useStorefrontConfig();
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryParam = searchParams.get('category') as CategoryId | null;
  const speciesParam = parseSpeciesParam(searchParams.get('species'));
  const groupParam = parseGroupParam(searchParams.get('group'));
  const query = searchParams.get('q') ?? '';
  const [isPending, startTransition] = useTransition();

  const [searchInput, setSearchInput] = useState(query);
  const [selectedSpecies, setSelectedSpecies] = useState<UnifiedShopSpecies>(speciesParam);
  const [selectedGroup, setSelectedGroup] = useState<AccessoryGroup | 'all'>(groupParam);
  const [selectedCategories, setSelectedCategories] = useState<CategoryId[]>(
    categoryParam && SUPPLY_CATEGORY_IDS.includes(categoryParam) ? [categoryParam] : [],
  );
  const [selectedSizes, setSelectedSizes] = useState<BirdSize[]>([]);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState(priceBounds.max);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>('featured');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const deferredMaxPrice = useDeferredValue(maxPrice);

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
    title: {
      en: 'Shop · Birds, Aquarium, Tortoises & Accessories · PawNest',
      ar: 'المتجر · الطيور والأحواض والسلاحف والإكسسوارات · PawNest',
    },
    description: {
      en: 'Unified boutique across birds (private inquiry), planted aquariums, tortoise habitats, and curated pet accessories from PawNest in Al Ahsa.',
    },
    path: '/shop',
  });

  useEffect(() => {
    setSearchInput(query);
  }, [query]);

  useEffect(() => {
    setSelectedSpecies(speciesParam);
  }, [speciesParam]);

  useEffect(() => {
    setSelectedGroup(groupParam);
  }, [groupParam]);

  useEffect(() => {
    setSelectedCategories(
      categoryParam && SUPPLY_CATEGORY_IDS.includes(categoryParam) ? [categoryParam] : [],
    );
  }, [categoryParam]);

  const visibleTabs = useMemo(() => {
    const active = shopCategories.filter((cat) => cat.visible).sort((a, b) => a.order - b.order);
    return active.length > 0 ? active : shopCategories;
  }, [shopCategories]);

  const syncCategoryUrlParam = useCallback(
    (next: URLSearchParams, nextCategories: CategoryId[]) => {
      if (nextCategories.length === 1) {
        next.set('category', nextCategories[0]);
      } else {
        next.delete('category');
      }
    },
    [],
  );

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    const next = new URLSearchParams(searchParams);
    if (value.trim()) {
      next.set('q', value);
    } else {
      next.delete('q');
    }
    startTransition(() => {
      setSearchParams(next, { replace: true });
    });
  };

  const clearSearchQuery = () => {
    setSearchInput('');
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    setSearchParams(next, { replace: true });
  };

  const selectSpeciesTab = (nextSpecies: UnifiedShopSpecies) => {
    const reconciled = reconcileFiltersForSpecies(
      nextSpecies,
      {
        species: selectedSpecies,
        group: selectedGroup,
        categories: selectedCategories,
        sizes: selectedSizes,
        brands: selectedBrands,
        maxPrice,
        inStockOnly,
        query,
      },
      products,
      priceBounds.max,
    );

    startTransition(() => {
      setSelectedSpecies(reconciled.species);
      setSelectedGroup(reconciled.group);
      setSelectedCategories(reconciled.categories);
      setSelectedSizes(reconciled.sizes);
      setSelectedBrands(reconciled.brands);
      setMaxPrice(reconciled.maxPrice);
      setInStockOnly(reconciled.inStockOnly);
    });

    const next = new URLSearchParams(searchParams);
    if (nextSpecies === 'all') {
      next.delete('species');
      next.delete('group');
    } else {
      next.set('species', nextSpecies);
      if (nextSpecies !== 'accessories') next.delete('group');
    }
    syncCategoryUrlParam(next, reconciled.categories);
    setSearchParams(next, { replace: true });
  };

  const selectAccessoryGroup = (group: AccessoryGroup | 'all') => {
    const reconciled = reconcileFiltersForSpecies(
      'accessories',
      {
        species: 'accessories',
        group,
        categories: selectedCategories,
        sizes: selectedSizes,
        brands: selectedBrands,
        maxPrice,
        inStockOnly,
        query,
      },
      products,
      priceBounds.max,
    );

    startTransition(() => {
      setSelectedSpecies('accessories');
      setSelectedGroup(group);
      setSelectedCategories(reconciled.categories);
      setSelectedBrands(reconciled.brands);
    });

    const next = new URLSearchParams(searchParams);
    next.set('species', 'accessories');
    if (group === 'all') next.delete('group');
    else next.set('group', group);
    syncCategoryUrlParam(next, reconciled.categories);
    setSearchParams(next, { replace: true });
  };

  const toggleCategory = (id: CategoryId) => {
    const nextCategories = selectedCategories.includes(id)
      ? selectedCategories.filter((item) => item !== id)
      : [...selectedCategories, id];
    startTransition(() => setSelectedCategories(nextCategories));
    const next = new URLSearchParams(searchParams);
    syncCategoryUrlParam(next, nextCategories);
    setSearchParams(next, { replace: true });
  };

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
    setSearchInput('');
    startTransition(() => {
      setSelectedSpecies('all');
      setSelectedGroup('all');
      setSelectedCategories([]);
      setSelectedSizes([]);
      setSelectedBrands([]);
      setMaxPrice(priceBounds.max);
      setInStockOnly(false);
      setSort('featured');
    });
    if (
      searchParams.get('q') ||
      searchParams.get('category') ||
      searchParams.get('species') ||
      searchParams.get('group')
    ) {
      setSearchParams({}, { replace: true });
    }
  };

  const removeChip = (chip: ActiveFilterChip) => {
    const nextState = removeActiveFilterChip(
      {
        species: selectedSpecies,
        group: selectedGroup,
        categories: selectedCategories,
        sizes: selectedSizes,
        brands: selectedBrands,
        maxPrice,
        inStockOnly,
        query,
      },
      chip,
      priceBounds.max,
    );

    if (chip.kind === 'query') {
      setSearchInput('');
    }
    startTransition(() => {
      setSelectedGroup(nextState.group);
      setSelectedCategories(nextState.categories);
      setSelectedSizes(nextState.sizes);
      setSelectedBrands(nextState.brands);
      setMaxPrice(nextState.maxPrice);
      setInStockOnly(nextState.inStockOnly);
    });

    if (chip.kind === 'query' || chip.kind === 'group' || chip.kind === 'category') {
      const next = new URLSearchParams(searchParams);
      if (chip.kind === 'query') next.delete('q');
      if (chip.kind === 'group') next.delete('group');
      if (chip.kind === 'category') syncCategoryUrlParam(next, nextState.categories);
      setSearchParams(next, { replace: true });
    }
  };

  const activeChips = useMemo(
    () =>
      buildActiveFilterChips({
        species: selectedSpecies,
        group: selectedGroup,
        categories: selectedCategories,
        sizes: selectedSizes,
        brands: selectedBrands,
        maxPrice,
        maxBound: priceBounds.max,
        inStockOnly,
        query,
      }),
    [
      selectedSpecies,
      selectedGroup,
      selectedCategories,
      selectedSizes,
      selectedBrands,
      maxPrice,
      inStockOnly,
      query,
    ],
  );

  const activeCount = activeChips.length;
  const isBirdsTab = selectedSpecies === 'birds';

  const scopedSupplyProducts = useMemo(
    () =>
      selectedSpecies === 'birds'
        ? []
        : products.filter((product) =>
            productMatchesSpecies(product, selectedSpecies, selectedGroup),
          ),
    [selectedSpecies, selectedGroup],
  );

  const availableCategories = useMemo(
    () =>
      SUPPLY_CATEGORY_IDS.map((categoryId) => ({
        id: categoryId,
        count: scopedSupplyProducts.filter((product) => product.category === categoryId).length,
      })).filter((entry) => entry.count > 0),
    [scopedSupplyProducts],
  );

  const availableBrands = useMemo(() => {
    const brandSet = new Set(scopedSupplyProducts.map((product) => product.brand));
    return brands.filter((brand) => brandSet.has(brand));
  }, [scopedSupplyProducts]);

  const showSizesFilter = useMemo(
    () => speciesSupportsSizes(selectedSpecies, products),
    [selectedSpecies],
  );

  const filteredProducts = useMemo(() => {
    const list = products.filter((product) => {
      if (!productMatchesSpecies(product, selectedSpecies, selectedGroup)) return false;
      if (selectedCategories.length && !selectedCategories.includes(product.category)) return false;
      if (selectedSizes.length && !(product.sizes ?? []).some((size) => selectedSizes.includes(size)))
        return false;
      if (selectedBrands.length && !selectedBrands.includes(product.brand)) return false;
      if (product.price > deferredMaxPrice) return false;
      if (inStockOnly && product.stock <= 0) return false;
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
        return sortCuratedProducts(list);
    }
  }, [
    selectedSpecies,
    selectedGroup,
    selectedCategories,
    selectedSizes,
    selectedBrands,
    deferredMaxPrice,
    inStockOnly,
    sort,
    query,
  ]);

  const filteredBirds = useMemo(() => {
    const trimmed = query.trim();
    return birds.filter((bird) => {
      if (selectedSizes.length && !selectedSizes.includes(bird.size)) return false;
      if (!trimmed) return true;
      return birdMatchesQuery(bird, trimmed);
    });
  }, [selectedSizes, query]);

  const pickSuggestion = (term: string) => {
    setSearchInput(term);
    const next = new URLSearchParams(searchParams);
    next.set('q', term);
    setSearchParams(next, { replace: true });
  };

  const renderChipLabel = (chip: ActiveFilterChip): string => {
    switch (chip.kind) {
      case 'query':
        return `“${chip.value}”`;
      case 'group': {
        const match = ACCESSORY_GROUPS.find((item) => item.id === chip.value);
        return match ? L(match.label) : chip.value;
      }
      case 'category':
        return L(categoryLabels[chip.value]);
      case 'size':
        return `${t('shop.birdSize')}: ${L(sizeLabels[chip.value])}`;
      case 'brand':
        return chip.value;
      case 'price':
        return `${t('shop.priceMaxLabel')}: ${formatSAR(Number(chip.value))}`;
      case 'inStock':
        return t('shop.inStockOnly');
    }
  };

  const filtersPanel = isBirdsTab ? (
    <div className="space-y-5">
      <p className="rounded-xl border border-hairline bg-sand/60 px-3 py-2.5 text-[11.5px] leading-relaxed text-stone">
        {t('shop.birdsFilterNote')}
      </p>

      <fieldset>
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

      {activeCount > 0 && (
        <button
          type="button"
          onClick={reset}
          className="w-full rounded-full border border-hairline py-2.5 text-[11.5px] font-semibold text-stone transition hover:border-emerald/40 hover:text-emerald"
        >
          {t('common.clearAll')}
        </button>
      )}
    </div>
  ) : (
    <div className="space-y-6">
      {availableCategories.length > 0 && (
        <fieldset>
          <legend className="field-label">{t('shop.category')}</legend>
          <div className="space-y-2">
            {availableCategories.map(({ id: categoryId, count }) => (
              <label
                key={categoryId}
                className="flex cursor-pointer items-center gap-2.5 text-[12px] text-ink/80"
              >
                <input
                  type="checkbox"
                  checked={selectedCategories.includes(categoryId)}
                  onChange={() => toggleCategory(categoryId)}
                  className="h-4 w-4 rounded border-hairline accent-[#0E3B2E]"
                />
                <span className="flex-1">{L(categoryLabels[categoryId])}</span>
                <span className="text-[10px] tabular-nums text-stone">{count}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {showSizesFilter && (
        <fieldset className={availableCategories.length > 0 ? 'border-t border-hairline pt-5' : ''}>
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
      )}

      {availableBrands.length > 0 && (
        <fieldset className="border-t border-hairline pt-5">
          <legend className="field-label">{t('shop.brand')}</legend>
          <div className="space-y-2">
            {availableBrands.map((brand) => (
              <label key={brand} className="flex cursor-pointer items-center gap-2.5 text-[12px] text-ink/80">
                <input
                  type="checkbox"
                  checked={selectedBrands.includes(brand)}
                  onChange={() => toggleBrand(brand)}
                  className="h-4 w-4 rounded border-hairline accent-[#0E3B2E]"
                />
                <span>{brand}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="border-t border-hairline pt-5">
        <legend className="field-label">{t('shop.price')}</legend>
        <div className="flex min-h-[36px] items-center">
          <input
            type="range"
            min={priceBounds.min}
            max={priceBounds.max}
            step={50}
            value={maxPrice}
            onChange={(event) => setMaxPrice(Number(event.target.value))}
            className="range-gold"
            aria-label={t('shop.price')}
            aria-valuetext={formatSAR(maxPrice)}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums text-stone">
          <span>
            {t('shop.priceMinLabel')}: <strong className="font-medium text-ink">{formatSAR(priceBounds.min)}</strong>
          </span>
          <span className="font-semibold text-emerald">
            {t('shop.priceMaxLabel')}: {formatSAR(maxPrice)}
          </span>
        </div>
      </fieldset>

      <label className="flex cursor-pointer items-center gap-2.5 border-t border-hairline pt-5 text-[12px] text-ink/80">
        <input
          type="checkbox"
          checked={inStockOnly}
          onChange={(event) => setInStockOnly(event.target.checked)}
          className="h-4 w-4 rounded border-hairline accent-[#0E3B2E]"
        />
        <span>{t('shop.inStockOnly')}</span>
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
        {/* Unified multi-species tabs */}
        <div
          role="tablist"
          aria-label={L({ en: 'Browse shop by species', ar: 'تصفح المتجر حسب النوع' })}
          className="hide-scrollbar -mx-1 mb-5 flex items-center gap-2 overflow-x-auto px-1 pb-1"
        >
          {visibleTabs.map((tab) => {
            const active = selectedSpecies === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectSpeciesTab(tab.id)}
                className={`shrink-0 rounded-full border px-4 py-2 text-[12px] font-semibold transition ${
                  active
                    ? 'border-emerald bg-emerald text-ivory shadow-sm'
                    : 'border-hairline bg-white text-stone hover:border-emerald/40 hover:text-emerald'
                }`}
              >
                {L(tab.label)}
              </button>
            );
          })}
        </div>

        {/* Accessory sub-group filter bar when Accessories tab is active */}
        {selectedSpecies === 'accessories' && (
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-hairline bg-white px-4 py-3">
            <span className="text-[11px] font-semibold text-stone">
              {L({ en: 'Accessory Shelf:', ar: 'قسم الإكسسوارات:' })}
            </span>
            {ACCESSORY_GROUPS.map((group) => {
              const active = selectedGroup === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => selectAccessoryGroup(group.id)}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                    active
                      ? 'bg-gold/25 text-emerald ring-1 ring-gold/60'
                      : 'bg-sand text-stone hover:text-emerald'
                  }`}
                >
                  {L(group.label)}
                </button>
              );
            })}
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
          <aside className="hidden min-w-0 lg:block">
            <div className="sticky top-24 rounded-2xl border border-hairline bg-white p-5">
              {filtersPanel}
            </div>
          </aside>

          <div className="min-w-0">
            {/* Quick-search + result count + mobile filters + sort */}
            <div className="mb-4 space-y-3">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative min-w-0 flex-1 sm:max-w-md">
                  <label htmlFor="shop-quick-search" className="sr-only">
                    {t('shop.searchLabel')}
                  </label>
                  <Search
                    className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gold-ink"
                    aria-hidden="true"
                  />
                  <input
                    id="shop-quick-search"
                    type="search"
                    value={searchInput}
                    onChange={(event) => handleSearchChange(event.target.value)}
                    placeholder={t('shop.searchPlaceholder')}
                    aria-label={t('shop.searchLabel')}
                    className="h-11 w-full rounded-full border border-hairline bg-white pe-10 ps-10 text-[12.5px] text-ink placeholder:text-stone/65 focus:border-emerald focus:outline-none focus:ring-2 focus:ring-emerald/10"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={clearSearchQuery}
                      aria-label={t('shop.clearSearch')}
                      className="absolute end-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-stone transition hover:bg-sand hover:text-emerald"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setFiltersOpen(true)}
                    className="inline-flex h-10 items-center gap-2 rounded-full border border-hairline bg-white px-4 text-[11.5px] font-semibold text-emerald transition hover:border-emerald/40 lg:hidden"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('common.filters')}</span>
                    {activeCount > 0 && (
                      <span className="flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-emerald px-1 text-[9.5px] tabular-nums text-ivory">
                        {activeCount}
                      </span>
                    )}
                  </button>

                  {!isBirdsTab && (
                    <>
                      <label htmlFor="sort" className="sr-only">
                        {t('common.sortBy')}
                      </label>
                      <select
                        id="sort"
                        value={sort}
                        onChange={(event) => setSort(event.target.value as SortKey)}
                        className="h-10 min-w-0 max-w-full rounded-full border border-hairline bg-white px-4 text-[11.5px] font-medium text-ink focus:border-emerald focus:outline-none"
                      >
                        <option value="featured">{t('shop.sortFeatured')}</option>
                        <option value="price-asc">{t('shop.sortPriceAsc')}</option>
                        <option value="price-desc">{t('shop.sortPriceDesc')}</option>
                        <option value="rating">{t('shop.sortRating')}</option>
                      </select>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-stone">
                  {isBirdsTab ? (
                    <>
                      {t('shop.showing')}{' '}
                      <strong className="font-semibold tabular-nums text-ink">{filteredBirds.length}</strong>{' '}
                      {t('shop.of')} {birds.length} {L({ en: 'birds', ar: 'طائر' })}
                    </>
                  ) : (
                    <>
                      {t('shop.showing')}{' '}
                      <strong className="font-semibold tabular-nums text-ink">{filteredProducts.length}</strong>{' '}
                      {t('shop.of')} {products.length} {t('shop.products')}
                    </>
                  )}
                </p>
              </div>

              {activeChips.length > 0 && (
                <div
                  aria-label={t('shop.activeFilters')}
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-hairline bg-white/85 px-3.5 py-2.5"
                >
                  <span className="text-[11px] font-semibold text-stone">
                    {t('shop.activeFilters')} (<span className="tabular-nums text-ink">{activeCount}</span>):
                  </span>
                  {activeChips.map((chip) => {
                    const chipLabel = renderChipLabel(chip);
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => removeChip(chip)}
                        aria-label={`${t('shop.removeFilter')}: ${chipLabel}`}
                        className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-emerald/25 bg-sand/70 px-3 py-1 text-[11px] font-medium text-ink transition hover:border-terracotta/50 hover:bg-white hover:text-terracotta"
                      >
                        <span className="max-w-[180px] truncate">{chipLabel}</span>
                        <X className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={reset}
                    className="ms-auto inline-flex min-h-[30px] items-center px-2 text-[11px] font-semibold text-emerald underline underline-offset-4 transition hover:text-terracotta"
                  >
                    {t('common.clearAll')}
                  </button>
                </div>
              )}
            </div>

            {isBirdsTab ? (
              <div className="space-y-6">
                <div className="flex flex-col gap-3 rounded-2xl border border-gold/40 bg-emerald-deep px-5 py-4 text-ivory sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-start gap-2.5 text-[12px] leading-relaxed text-ivory/85">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    {L({
                      en: 'Rare parrots are never sold with a direct checkout button. Every bird requires a documented health file walkthrough and showroom or WhatsApp inquiry.',
                      ar: 'لا تُباع الببغاوات النادرة بزر شراء مباشر. كل طائر يمر بمراجعة السجل الصحي واستفسار خاص عبر المعرض أو واتساب.',
                    })}
                  </p>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => selectAccessoryGroup('birds')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 px-3.5 py-2 text-[11px] font-semibold text-gold-soft transition hover:bg-gold hover:text-emerald-deep"
                    >
                      {L({ en: 'Bird Accessories', ar: 'إكسسوارات الطيور' })}
                      <Arrow className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {filteredBirds.length === 0 ? (
                  <div className="rounded-2xl border border-hairline bg-white px-5 py-12 text-center">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sand">
                      <SearchX className="h-5 w-5 text-gold-ink" aria-hidden="true" />
                    </span>
                    <p className="mt-3 text-[15px] font-bold text-ink">{t('common.noResults')}</p>
                    <p className="mx-auto mt-1.5 max-w-md text-[12px] leading-relaxed text-stone">
                      {L({
                        en: 'Try clearing the bird size or search filter to view all inquiry profiles.',
                        ar: 'جرّب مسح فلتر الحجم أو البحث لعرض جميع ملفات الطيور المتاحة للاستفسار.',
                      })}
                    </p>
                    <button type="button" onClick={reset} className="btn-outline mt-4">
                      {t('common.resetFilters')}
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredBirds.map((bird) => (
                      <BirdCard key={bird.id} bird={bird} />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                {(selectedSpecies === 'aquarium-fish' || selectedSpecies === 'tortoises') && (
                  <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-hairline bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[12px] leading-relaxed text-stone">
                      {selectedSpecies === 'aquarium-fish'
                        ? L({
                            en: 'Browse aquariums, filtration, and LED lighting below — please message our desk on WhatsApp to ask about setup compatibility or current showroom availability.',
                            ar: 'تصفّح الأحواض والفلاتر والإضاءة أدناه — راسل فريقنا على واتساب للاستفسار عن توافق التجهيزات أو التوفر الحالي في المعرض.',
                          })
                        : L({
                            en: 'Looking for an appropriate tortoise habitat, UVB lamp, or ceramic feeding set? Browse tested equipment below or verify live tortoise care details with our desk.',
                            ar: 'تبحث عن بيئة سلحفاة مناسبة ومصباح UVB وأطباق سيراميك؟ تصفّح المعدات أدناه أو تواصل مع مكتب العناية.',
                          })}
                    </p>
                    <a
                      href={waLink(
                        selectedSpecies === 'aquarium-fish'
                          ? 'Hello PawNest, I would like to inquire about aquarium setups and showroom availability.'
                          : 'Hello PawNest, I would like to inquire about tortoise habitats and care setups.',
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#0B6E4F] px-4 py-2 text-[11px] font-semibold text-white transition hover:bg-[#08553C]"
                    >
                      <WhatsAppIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      {L({ en: 'Ask Desk on WhatsApp', ar: 'اسأل المكتب على واتساب' })}
                    </a>
                  </div>
                )}

                {selectedSpecies === 'all' && !query && selectedCategories.length === 0 && (
                  <div className="mb-4 flex flex-col gap-2 rounded-xl border border-hairline bg-sand/55 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                    <p className="text-[11.5px] leading-snug text-ink">
                      <strong className="font-semibold text-emerald">
                        {L({ en: 'Looking for live rare parrots?', ar: 'تبحث عن الببغاوات النادرة الحية؟' })}
                      </strong>{' '}
                      <span className="text-stone">
                        {L({
                          en: 'Switch to the Birds tab for inquiry-only profiles with health records.',
                          ar: 'انتقل لتبويب الطيور لاستعراض الملفات الموثّقة والاستفسار الخاص.',
                        })}
                      </span>
                    </p>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => selectSpeciesTab('birds')}
                        className="rounded-full bg-emerald px-3 py-1 text-[10.5px] font-semibold text-ivory transition hover:bg-emerald-deep"
                      >
                        {L({ en: 'View Birds', ar: 'عرض الطيور' })}
                      </button>
                      <Link
                        to="/birds"
                        className="rounded-full border border-emerald/20 bg-white/80 px-3 py-1 text-[10.5px] font-semibold text-emerald transition hover:border-emerald"
                      >
                        {L({ en: 'Parrot Gallery', ar: 'معرض الببغاوات' })}
                      </Link>
                    </div>
                  </div>
                )}

                {filteredProducts.length === 0 ? (
                  <div className="rounded-2xl border border-hairline bg-white px-5 py-12 text-center">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sand">
                      <SearchX className="h-5 w-5 text-gold-ink" aria-hidden="true" />
                    </span>
                    <h2 className="mt-3 text-[15px] font-bold text-ink">{t('common.noResults')}</h2>
                    <p className="mx-auto mt-1.5 max-w-md text-[12px] leading-relaxed text-stone">
                      {query.trim()
                        ? L({
                            en: `Nothing matches “${query.trim()}”. Try a broader term, remove a filter chip above, or pick a suggestion below.`,
                            ar: `لا توجد نتائج مطابقة لـ «${query.trim()}». جرّب عبارة أوسع أو أزل أحد الفلاتر أعلاه أو اختر من الاقتراحات أدناه.`,
                          })
                        : selectedSpecies !== 'all'
                          ? L({
                              en: 'No items match the current filters in this section. Clear active filters or browse All products.',
                              ar: 'لا توجد منتجات تطابق الفلاتر الحالية في هذا القسم. امسح الفلاتر النشطة أو استعرض كل المنتجات.',
                            })
                          : t('shop.emptyDesc')}
                    </p>
                    <SearchSuggestions
                      onPick={pickSuggestion}
                      title={t('shop.emptySuggestions')}
                      showNote
                      className="mx-auto mt-5 max-w-md text-start"
                    />
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <button type="button" onClick={reset} className="btn-outline">
                        {t('common.resetFilters')}
                      </button>
                      {selectedSpecies !== 'all' && (
                        <button
                          type="button"
                          onClick={() => selectSpeciesTab('all')}
                          className="btn-primary"
                        >
                          {L({ en: 'Browse all supplies', ar: 'عرض كل المستلزمات' })}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div
                    aria-busy={isPending}
                    className={`grid grid-cols-2 gap-3 transition-opacity duration-200 sm:gap-4 xl:grid-cols-3 ${
                      isPending ? 'opacity-60' : 'opacity-100'
                    }`}
                  >
                    {filteredProducts.map((product) => (
                      <div key={product.id} className="min-w-0">
                        <ProductCard product={product} />
                      </div>
                    ))}
                  </div>
                )}
              </>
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
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="btn-icon"
                aria-label={t('common.close')}
              >
                <X className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </div>
            {filtersPanel}
            <button type="button" onClick={() => setFiltersOpen(false)} className="btn-primary mt-4 w-full">
              {t('shop.showResults')} ({isBirdsTab ? filteredBirds.length : filteredProducts.length})
            </button>
          </div>
        </div>
      )}
    </>
  );
}
