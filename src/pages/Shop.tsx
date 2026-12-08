import { useCallback, useDeferredValue, useEffect, useMemo, useState, useTransition } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SearchX, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import type { AccessoryGroup, BirdSize, CategoryId, UnifiedShopSpecies } from '../types';
import { useLocale } from '../context/LocaleContext';
import { birds, familyLabels } from '../data/birds';
import { brands, categoryLabels, priceBounds, products, sizeLabels } from '../data/products';
import { formatSAR } from '../lib/format';
import { productMatchesQuery } from '../lib/searchCatalog';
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

const CATEGORY_COUNTS = new Map<CategoryId, number>(
  SUPPLY_CATEGORY_IDS.map((categoryId) => [
    categoryId,
    products.filter((product) => product.category === categoryId).length,
  ]),
);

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

  const selectSpeciesTab = (nextSpecies: UnifiedShopSpecies) => {
    startTransition(() => {
      setSelectedSpecies(nextSpecies);
      if (nextSpecies !== 'accessories') {
        setSelectedGroup('all');
      }
    });
    const next = new URLSearchParams(searchParams);
    if (nextSpecies === 'all') {
      next.delete('species');
      next.delete('group');
    } else {
      next.set('species', nextSpecies);
      if (nextSpecies !== 'accessories') next.delete('group');
    }
    setSearchParams(next, { replace: true });
  };

  const selectAccessoryGroup = (group: AccessoryGroup | 'all') => {
    startTransition(() => setSelectedGroup(group));
    const next = new URLSearchParams(searchParams);
    next.set('species', 'accessories');
    if (group === 'all') next.delete('group');
    else next.set('group', group);
    setSearchParams(next, { replace: true });
  };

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

  const activeCount =
    selectedCategories.length +
    selectedSizes.length +
    selectedBrands.length +
    (selectedSpecies !== 'all' ? 1 : 0) +
    (selectedGroup !== 'all' ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    (maxPrice < priceBounds.max ? 1 : 0) +
    (query ? 1 : 0);

  const filteredProducts = useMemo(() => {
    const list = products.filter((product) => {
      if (selectedSpecies === 'aquarium-fish') {
        const matchesAquarium =
          product.speciesGroup === 'aquarium-fish' ||
          product.category === 'aquarium-fish' ||
          product.accessoryGroup === 'aquarium';
        if (!matchesAquarium) return false;
      } else if (selectedSpecies === 'tortoises') {
        const matchesTortoise =
          product.speciesGroup === 'tortoises' ||
          product.category === 'tortoises' ||
          product.accessoryGroup === 'tortoises';
        if (!matchesTortoise) return false;
      } else if (selectedSpecies === 'accessories') {
        if (selectedGroup !== 'all' && product.accessoryGroup !== selectedGroup) return false;
      }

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
        return [...list].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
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
    const needle = query.trim().toLowerCase();
    return birds.filter((bird) => {
      if (selectedSizes.length && !selectedSizes.includes(bird.size)) return false;
      if (!needle) return true;
      return (
        bird.name.en.toLowerCase().includes(needle) ||
        (bird.name.ar ?? '').includes(needle) ||
        bird.latinName.toLowerCase().includes(needle) ||
        familyLabels[bird.family].en.toLowerCase().includes(needle) ||
        bird.summary.en.toLowerCase().includes(needle)
      );
    });
  }, [selectedSizes, query]);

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
          {SUPPLY_CATEGORY_IDS.map((categoryId) => (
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
              <span className="text-[10px] text-stone">{CATEGORY_COUNTS.get(categoryId) ?? 0}</span>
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

  const isBirdsTab = selectedSpecies === 'birds';

  return (
    <>
      <PageHero eyebrow={t('shop.eyebrow')} title={t('shop.title')} subtitle={t('shop.subtitle')} />

      <div className="container-page py-8 sm:py-10">
        {/* Unified multi-species tabs */}
        <div
          role="tablist"
          aria-label={L({ en: 'Browse shop by species', ar: 'تصفح المتجر حسب النوع' })}
          className="mb-5 flex items-center gap-2 overflow-x-auto pb-1"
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
          <div className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-hairline bg-white px-4 py-3">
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

        {query && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-white px-4 py-2.5 text-[11.5px] text-stone">
            <span>
              {L({ en: 'Results for', ar: 'نتائج البحث عن' })}:{' '}
              <strong className="text-ink">{query}</strong>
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
            <div className="sticky top-24 rounded-2xl border border-hairline bg-white p-5">
              {filtersPanel}
            </div>
          </aside>

          <div>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] text-stone">
                {isBirdsTab ? (
                  <>
                    {t('shop.showing')}{' '}
                    <strong className="font-semibold text-ink">{filteredBirds.length}</strong>{' '}
                    {t('shop.of')} {birds.length} {L({ en: 'birds', ar: 'طائر' })}
                  </>
                ) : (
                  <>
                    {t('shop.showing')}{' '}
                    <strong className="font-semibold text-ink">{filteredProducts.length}</strong>{' '}
                    {t('shop.of')} {products.length} {t('shop.products')}
                  </>
                )}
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

                {!isBirdsTab && (
                  <>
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
                  </>
                )}
              </div>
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
                    <p className="text-[14px] font-bold text-ink">{t('common.noResults')}</p>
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
                            en: 'Live freshwater stock is confirmed weekly at the Al Hofuf showroom — shop planted tanks, filtration, and LED lighting below or ask our team.',
                            ar: 'تتوفر الأسماك الحية أسبوعيًا في معرض الهفوف — تسوّق الأحواض والفلاتر والإضاءة أدناه أو استفسر من فريقنا.',
                          })
                        : L({
                            en: 'Looking for an appropriate tortoise habitat, UVB lamp, or ceramic feeding set? Browse tested equipment below or verify live tortoise care details with our desk.',
                            ar: 'تبحث عن بيئة سلحفاة مناسبة ومصباح UVB وأطباق سيراميك؟ تصفّح المعدات أدناه أو تواصل مع مكتب العناية.',
                          })}
                    </p>
                    <a
                      href={waLink(
                        selectedSpecies === 'aquarium-fish'
                          ? 'Hello PawNest, I would like to inquire about aquarium fish availability and tank setups.'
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
                  <div className="mb-5 flex flex-col gap-2.5 rounded-2xl border border-gold/35 bg-sand/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[12px] text-ink">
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
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => selectSpeciesTab('birds')}
                        className="rounded-full bg-emerald px-3.5 py-1.5 text-[11px] font-semibold text-ivory transition hover:bg-emerald-deep"
                      >
                        {L({ en: 'View Birds', ar: 'عرض الطيور' })}
                      </button>
                      <Link
                        to="/birds"
                        className="rounded-full border border-emerald/25 px-3.5 py-1.5 text-[11px] font-semibold text-emerald transition hover:border-emerald"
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
                      {query
                        ? L({
                            en: `Nothing matches “${query}”. Try a broader term or one of the suggestions below.`,
                            ar: `لا توجد نتائج مطابقة لـ «${query}». جرّب عبارة أوسع أو أحد الاقتراحات أدناه.`,
                          })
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
                  <div
                    aria-busy={isPending}
                    className={`grid grid-cols-2 gap-3.5 transition-opacity duration-200 sm:gap-4 xl:grid-cols-3 ${
                      isPending ? 'opacity-60' : 'opacity-100'
                    }`}
                  >
                    {filteredProducts.map((product) => (
                      <ProductCard key={product.id} product={product} />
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
