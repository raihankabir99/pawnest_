import type {
  Bilingual,
  BundleIncludeItem,
  CartBundleLine,
  PromoCodeRule,
  RoyalBundleConfig,
  StoredOrder,
} from '../types';

export interface PromoValidationResult {
  valid: boolean;
  reason: 'ok' | 'empty' | 'not_found' | 'inactive' | 'expired' | 'min_subtotal';
  discount: number;
  promo: PromoCodeRule | null;
}

export interface BundleAddResult {
  next: CartBundleLine[];
  status: 'added' | 'duplicate' | 'expired' | 'disabled' | 'hidden';
}

export type BundleAddCheck = 'ok' | 'expired' | 'disabled' | 'hidden';

export function isCampaignExpired(campaignEndsAt?: string | null, nowMs?: number): boolean;
export function bundleIsVisible(bundle?: Pick<RoyalBundleConfig, 'visible'> | null): boolean;
export function bundleCanBeAdded(
  bundle: Pick<RoyalBundleConfig, 'enabled' | 'visible' | 'campaignEndsAt'> | null | undefined,
  nowMs?: number,
): BundleAddCheck;
export function normaliseBundleIncludes(
  raw: unknown,
  fallback?: readonly BundleIncludeItem[] | readonly Bilingual[],
): BundleIncludeItem[];
export function moveBundleInclude<T>(items: readonly T[], index: number, direction: 'up' | 'down'): T[];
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
