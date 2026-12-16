import type { Bilingual, CategoryId, PromoRule } from '../types';

export interface PromoLine {
  productId: string;
  quantity: number;
  unitPrice: number;
  regularPrice?: number;
  category?: CategoryId;
  isBundle?: boolean;
}

export interface PromoEvaluation {
  valid: boolean;
  reason:
    | 'ok'
    | 'not_found'
    | 'archived'
    | 'inactive'
    | 'not_started'
    | 'expired'
    | 'usage_limit'
    | 'not_eligible'
    | 'min_quantity'
    | 'min_subtotal';
  eligibleSubtotal: number;
  eligibleQuantity: number;
  discount: number;
  percent: number;
  capped: boolean;
}

export interface ProductSalePrice {
  finalPrice: number;
  percent: number;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export const MAX_PERCENT: number;
export const ANIMAL_CATEGORIES: string[];

export function normalizeCode(raw: string): string;
export function isValidCode(raw: string): boolean;
export function isAnimalCategory(category?: string | null): boolean;
export function promoWindow(promo: Pick<PromoRule, 'startsAt' | 'endsAt'>, nowMs?: number): 'open' | 'not_started' | 'expired';
export function usageLeft(promo: Pick<PromoRule, 'usageLimit' | 'usedCount'>): number;
export function lineEligible(promo: PromoRule | null | undefined, line: PromoLine | null | undefined): boolean;
export function evaluatePromo(input: {
  promo: PromoRule | null | undefined;
  lines?: PromoLine[];
  nowMs?: number;
}): PromoEvaluation;
export function productSalePrice(
  discount:
    | { percent?: number; salePrice?: number | null; startsAt?: string | null; endsAt?: string | null; active?: boolean }
    | null
    | undefined,
  regularPrice: number,
  nowMs?: number,
): ProductSalePrice;

export interface PromoDraftErrors {
  code?: string;
  percent?: string;
  maxDiscount?: string;
  minSubtotal?: string;
  minQuantity?: string;
  usageLimit?: string;
  startsAt?: string;
  endsAt?: string;
  eligibility?: string;
  labelEn?: string;
  labelAr?: string;
}

export function validatePromoDraft(rule: {
  code?: string;
  percent?: number;
  maxDiscount?: number;
  minSubtotal?: number;
  minQuantity?: number;
  usageLimit?: number;
  startsAt?: string | null;
  endsAt?: string | null;
  includeAll?: boolean;
  includeProductIds?: string[];
  includeCategories?: CategoryId[];
  label?: Bilingual;
}): { ok: boolean; errors: PromoDraftErrors };
