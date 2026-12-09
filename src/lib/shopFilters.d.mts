import type { AccessoryGroup, BirdSize, CategoryId, Product, UnifiedShopSpecies } from '../types';

export interface ShopFilterState {
  species: UnifiedShopSpecies;
  group: AccessoryGroup | 'all';
  categories: CategoryId[];
  sizes: BirdSize[];
  brands: string[];
  maxPrice: number;
  inStockOnly: boolean;
  query?: string;
}

export type ActiveFilterChip =
  | { id: string; kind: 'query'; value: string }
  | { id: string; kind: 'group'; value: AccessoryGroup }
  | { id: string; kind: 'category'; value: CategoryId }
  | { id: string; kind: 'size'; value: BirdSize }
  | { id: string; kind: 'brand'; value: string }
  | { id: string; kind: 'price'; value: string }
  | { id: string; kind: 'inStock'; value: 'true' };

export function productMatchesSpecies(
  product: Product,
  species: UnifiedShopSpecies,
  group?: AccessoryGroup | 'all',
): boolean;

export function speciesSupportsSizes(
  species: UnifiedShopSpecies,
  catalogProducts: Product[],
): boolean;

export function reconcileFiltersForSpecies(
  nextSpecies: UnifiedShopSpecies,
  state: ShopFilterState,
  catalogProducts: Product[],
  maxBound: number,
): Omit<ShopFilterState, 'query'>;

export function buildActiveFilterChips(
  input: ShopFilterState & { maxBound: number },
): ActiveFilterChip[];

export function removeActiveFilterChip(
  state: ShopFilterState,
  chip: ActiveFilterChip,
  maxBound: number,
): ShopFilterState;

export function sortCuratedProducts(list: Product[]): Product[];
