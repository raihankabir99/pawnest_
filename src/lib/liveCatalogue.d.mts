import type { Bird, BirdMeta, CatalogueItemType, LivePetProfile, Product } from '../types/index';

export const ITEM_TYPES: readonly CatalogueItemType[];
export const LIVE_ITEM_TYPES: readonly CatalogueItemType[];
export const BIRD_FAMILIES: readonly string[];
export const BIRD_SIZES: readonly string[];
export const BIRD_VOCALS: readonly string[];
export const BIRD_TEMPERAMENTS: readonly string[];
export const BIRD_TIERS: readonly string[];
export const LIVE_AVAILABILITY: readonly string[];
export const ITEM_TYPE_SALE_LABELS: Record<CatalogueItemType, string>;

export function normaliseItemType(value: unknown): CatalogueItemType;
export function isLiveItemType(value: unknown): boolean;
export function itemTypeFromRow(row: Record<string, unknown> | null | undefined): CatalogueItemType;
export function speciesGroupForItemType(itemType: unknown): string | null;
export function normaliseLiveProfile(raw: unknown): LivePetProfile & Record<string, unknown>;
export function birdFromCatalogProduct(product: Product | Record<string, unknown> | null | undefined): Bird | null;
export function mergeBirdWithSeed(seed: Bird | null | undefined, bird: Bird): Bird;
export function birdMetaFromCatalogProduct(product: Product | Record<string, unknown> | null | undefined): BirdMeta | null;
export function liveItemMatchesSpeciesTab(product: Product | Record<string, unknown> | null | undefined, species: string): boolean | null;
export function featuredCatalogueItems<T>(products: readonly T[] | null | undefined): T[];
export function latestCatalogueItems<T>(products: readonly T[] | null | undefined, limit?: number): T[];
