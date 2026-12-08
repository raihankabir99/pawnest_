import type { Bilingual, CartBundleLine, PromoCodeRule, RoyalBundleConfig, StoredOrder } from '../types';

export interface PromoValidationResult {
  valid: boolean;
  reason: 'ok' | 'empty' | 'not_found' | 'inactive' | 'expired' | 'min_subtotal';
  discount: number;
  promo: PromoCodeRule | null;
}

export interface BundleAddResult {
  next: CartBundleLine[];
  status: 'added' | 'duplicate' | 'expired' | 'disabled';
}

export function isCampaignExpired(campaignEndsAt?: string | null, nowMs?: number): boolean;
export function normalizePromoCode(raw: string): string;
export function validatePromoCode(
  rawCode: string,
  promoCodes: PromoCodeRule[],
  subtotal: number,
  nowMs?: number,
): PromoValidationResult;
export function addBundleLineSafely(
  bundleCart: CartBundleLine[],
  bundle: RoyalBundleConfig | null | undefined,
  nowMs?: number,
): BundleAddResult;
export function isConfirmedOrderMatch(orderRef: string, orders: StoredOrder[]): boolean;
export function sanitizeMapsUrl(rawUrl?: string | null): string | undefined;
