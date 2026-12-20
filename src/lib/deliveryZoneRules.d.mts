import type { Bilingual, DeliveryZone, Lang } from '../types';

export const DELIVERY_ZONE_ID_PATTERN: RegExp;
export const DELIVERY_ZONE_ID_MAX_LENGTH: number;

export interface DeliveryZoneInputLike {
  id?: string;
  nameEn?: string;
  nameAr?: string;
  etaEn?: string;
  etaAr?: string;
  fee?: number | string;
  freeOver?: number | string;
  active?: boolean;
  sortOrder?: number | string;
  name?: Bilingual;
  eta?: Bilingual;
}

export interface NormalisedDeliveryZoneInput {
  id: string;
  name: Bilingual;
  eta: Bilingual;
  fee: number;
  freeOver: number;
  active: boolean;
  sortOrder: number;
}

export function normaliseDeliveryZoneId(value: unknown): string;
export function normaliseDeliveryZoneInput(input?: DeliveryZoneInputLike): NormalisedDeliveryZoneInput;
export function validateDeliveryZoneInput(
  input?: DeliveryZoneInputLike,
  options?: { existingIds?: string[]; currentId?: string | null },
): {
  ok: boolean;
  errors: Partial<Record<'id' | 'nameEn' | 'etaEn' | 'fee' | 'freeOver' | 'sortOrder', string>>;
  zone: NormalisedDeliveryZoneInput;
};
export function hasMissingArabic(zone: Pick<DeliveryZone, 'name' | 'eta'> | null | undefined): boolean;
export function sortDeliveryZones<T extends Pick<DeliveryZone, 'id' | 'sortOrder'>>(zones?: T[]): T[];
export function activeDeliveryZones<T extends Pick<DeliveryZone, 'id' | 'sortOrder' | 'active'>>(zones?: T[]): T[];
export function isLastActiveZone(zones: Array<Pick<DeliveryZone, 'id' | 'active'>>, id: string): boolean;
export function deliveryZoneText(value: Bilingual | string | undefined, lang?: Lang): string;
