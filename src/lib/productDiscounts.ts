/**
 * Product discounts the owner sets per product.
 *
 * The regular price is the catalogue price. A discount is a separate, dated
 * rule: the stored regular price is never overwritten, and removing the rule
 * puts the regular price back. Prices for the server live in `product_prices`,
 * so a checkout can be recomputed with shop-owned numbers.
 */
import { useSyncExternalStore } from 'react';
import type { Product, ProductDiscount } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { productSalePrice } from './promoRules.mjs';
import { isSupabaseConfigured, supabase } from './supabase';
import { QUOTE_TIMEOUT_MS, callWithTimeout } from './checkoutHandoff.mjs';

const EVENT = 'pawnest:productDiscounts';
const SYNC_EVENT = 'pawnest:productPricesStatus';

let cache: ProductDiscount[] | null = null;

/** What this browser knows about the shop's pricing table. */
export interface PriceSyncStatus {
  /** `null` means the question was not asked yet. */
  ready: boolean | null;
  syncedAt: string | null;
  count: number;
}

let syncStatus: PriceSyncStatus = { ready: null, syncedAt: null, count: 0 };

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function emit(): void {
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

function emitSync(): void {
  if (isBrowser()) window.dispatchEvent(new CustomEvent(SYNC_EVENT));
}

export function readProductDiscounts(): ProductDiscount[] {
  if (cache) return cache;
  const stored = driver.read<ProductDiscount[]>(STORAGE_KEYS.productDiscounts, []);
  cache = Array.isArray(stored) ? stored : [];
  return cache;
}

function persist(next: ProductDiscount[]): void {
  cache = next;
  driver.write(STORAGE_KEYS.productDiscounts, next);
  emit();
}

export function subscribeProductDiscounts(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

export function useProductDiscounts(): ProductDiscount[] {
  return useSyncExternalStore(subscribeProductDiscounts, readProductDiscounts, readProductDiscounts);
}

function subscribePriceStatus(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  window.addEventListener(SYNC_EVENT, listener);
  return () => window.removeEventListener(SYNC_EVENT, listener);
}

export function usePriceSync(): PriceSyncStatus {
  return useSyncExternalStore(subscribePriceStatus, () => syncStatus, () => syncStatus);
}

export function readPriceSync(): PriceSyncStatus {
  return syncStatus;
}

export function discountFor(discounts: ProductDiscount[], productId: string): ProductDiscount | undefined {
  return discounts.find((rule) => rule.productId === productId);
}

/** The price to show and to charge, from the regular price and today's rule. */
export function priceFor(
  product: { id: string; price: number },
  discounts: ProductDiscount[],
  nowMs = Date.now(),
): { regularPrice: number; finalPrice: number; percent: number; active: boolean; endsAt: string | null } {
  const regularPrice = Math.max(0, Number(product.price) || 0);
  const rule = discounts.find((item) => item.productId === product.id);
  const sale = productSalePrice(rule ?? null, regularPrice, nowMs);
  return {
    regularPrice,
    finalPrice: sale.finalPrice,
    percent: sale.percent,
    active: sale.active,
    endsAt: sale.endsAt,
  };
}

/**
 * Products whose catalogue price differs from the price the shop database
 * holds. A stale row would make the server charge the old price, so the desk
 * must be able to see it.
 */
export function stalePriceIds(products: Product[], discounts: ProductDiscount[]): string[] {
  return products
    .filter((product) => {
      const rule = discountFor(discounts, product.id);
      if (!rule) return true;
      return Math.abs(Number(rule.regularPrice) - Number(product.price)) > 0.009;
    })
    .map((product) => product.id);
}

export interface DiscountInput {
  productId: string;
  regularPrice: number;
  percent: number;
  salePrice: number | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
}

/** Saves or replaces one product's discount. Invalid input is refused. */
export function saveProductDiscount(input: DiscountInput): { ok: boolean; reason?: string } {
  const regularPrice = Math.max(0, Number(input.regularPrice) || 0);
  const percent = Number(input.percent);
  const salePrice = input.salePrice === null ? null : Math.max(0, Number(input.salePrice) || 0);
  if (regularPrice <= 0) return { ok: false, reason: 'price' };
  if (!Number.isFinite(percent) || percent < 0 || percent > 90) return { ok: false, reason: 'percent' };
  if (salePrice !== null && salePrice >= regularPrice) return { ok: false, reason: 'sale' };
  if (salePrice === null && percent === 0) return { ok: false, reason: 'percent' };
  if (input.startsAt && input.endsAt && Date.parse(input.endsAt) <= Date.parse(input.startsAt)) {
    return { ok: false, reason: 'window' };
  }

  const rule: ProductDiscount = {
    productId: input.productId,
    regularPrice,
    percent,
    salePrice,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    active: input.active !== false,
    updatedAt: new Date().toISOString(),
  };
  const existing = readProductDiscounts();
  const next = existing.some((item) => item.productId === rule.productId)
    ? existing.map((item) => (item.productId === rule.productId ? rule : item))
    : [rule, ...existing];
  persist(next);
  void pushDiscount(rule).then((stored) => {
    if (stored) void pullProductDiscounts();
  });
  return { ok: true };
}

/** Removing a discount restores the regular price exactly. */
export function clearProductDiscount(productId: string): void {
  persist(readProductDiscounts().filter((rule) => rule.productId !== productId));
  void pushDiscountRemoval(productId).then((stored) => {
    if (stored) void pullProductDiscounts();
  });
}

/**
 * Copies the catalogue regular prices into `product_prices`. Rows the owner has
 * not discounted yet are inserted; a live discount keeps its timing fields.
 *
 * The upsert sends every catalogue product, so a new product can never be left
 * without a server price.
 */
export async function syncProductPrices(products: Product[]): Promise<{ ok: boolean; count: number }> {
  const rows = products.map((product) => {
    return {
      product_id: product.id,
      regular_price: Math.max(0, Number(product.price) || 0),
      category: product.category,
      updated_at: new Date().toISOString(),
    };
  });
  if (!supabase || !isSupabaseConfigured) return { ok: false, count: 0 };
  try {
    const { error } = await supabase.from('product_prices').upsert(rows, { onConflict: 'product_id' });
    if (error) return { ok: false, count: 0 };
    syncStatus = { ready: true, syncedAt: new Date().toISOString(), count: rows.length };
    emitSync();
    return { ok: true, count: rows.length };
  } catch {
    return { ok: false, count: 0 };
  }
}

/** Pulls the shop's prices and product discounts into the local display copy. */
export async function pullProductDiscounts(): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  try {
    const { data, error } = await supabase
      .from('product_prices')
      .select('product_id, regular_price, percent, sale_price, starts_at, ends_at, active, updated_at');
    if (error || !Array.isArray(data)) return;
    const rules: ProductDiscount[] = data.map((row) => ({
      productId: String(row.product_id),
      regularPrice: Number(row.regular_price) || 0,
      percent: Number(row.percent) || 0,
      salePrice: row.sale_price === null || row.sale_price === undefined ? null : Number(row.sale_price),
      startsAt: row.starts_at ?? null,
      endsAt: row.ends_at ?? null,
      active: row.active !== false,
      updatedAt: row.updated_at ?? new Date().toISOString(),
    }));
    persist(rules);
    syncStatus = {
      ready: data.length > 0,
      syncedAt: new Date().toISOString(),
      count: data.length,
    };
    emitSync();
  } catch {
    // Keep the local rules.
  }
}

/* ------------------------------------------------------------------ *
 * Server quote
 * ------------------------------------------------------------------ */

export interface ServerQuoteLine {
  productId: string;
  variantId: string | null;
  options: Record<string, unknown>;
  unitPrice: number;
  lineKey: string;
}

export interface ServerQuote {
  ok: boolean;
  /** Reason the code was refused, when `ok` is false for the promo only. */
  reason?: string;
  productSubtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  /** Legacy product-keyed map; ambiguous when one product has several prices. */
  unitPrices: Record<string, number>;
  /** Authoritative per-line prices, keyed by variant and selected options. */
  lines: ServerQuoteLine[];
  missing: string[];
}

/**
 * Asks the shop database what this bag costs, with shop-owned prices and the
 * shop's delivery tables. `null` means the question could not be asked, so the
 * local preview stands and the server still checks the order when it is stored.
 */
export async function quoteOrder(input: {
  lines: Array<{ productId: string; quantity: number; isBundle?: boolean; variantId?: string; options?: Record<string, unknown> }>;
  zoneId: string;
  fulfilment: 'delivery' | 'pickup';
  code?: string | null;
}): Promise<ServerQuote | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const timedOutQuote = (): ServerQuote => ({
    ok: false,
    reason: 'timeout',
    productSubtotal: 0,
    discount: 0,
    deliveryFee: 0,
    total: 0,
    unitPrices: {},
    lines: [],
    missing: [],
  });
  try {
    const call = await callWithTimeout(
      Promise.resolve(
        supabase.rpc('order_quote', {
          p_lines: input.lines.map((line) => ({
            product_id: line.productId,
            ...(line.variantId ? { variant_id: line.variantId } : {}),
            ...(line.options && Object.keys(line.options).length > 0 ? { options: line.options } : {}),
            quantity: line.quantity,
            is_bundle: Boolean(line.isBundle),
          })),
          p_zone: input.fulfilment === 'pickup' ? 'pickup' : input.zoneId,
          p_fulfilment: input.fulfilment,
          p_code: input.code ?? null,
        }),
      ),
      QUOTE_TIMEOUT_MS,
    );
    if (call.status === 'timeout') return timedOutQuote();
    if (call.status === 'rejected') return null;
    const { data, error } = call.value as { data?: unknown; error?: unknown };
    if (error || !data) return null;
    const result = data as {
      ok?: boolean;
      reason?: string;
      product_subtotal?: number;
      discount?: number;
      delivery_fee?: number;
      total?: number;
      unit_prices?: Record<string, number>;
      lines?: unknown;
      missing?: string[];
    };
    const lines: ServerQuoteLine[] = Array.isArray(result.lines)
      ? result.lines.flatMap((entry) => {
          if (!entry || typeof entry !== 'object') return [];
          const row = entry as Record<string, unknown>;
          const productId = typeof row.product_id === 'string' ? row.product_id.trim() : '';
          if (!productId) return [];
          return [{
            productId,
            variantId: typeof row.variant_id === 'string' && row.variant_id ? row.variant_id : null,
            options: row.options && typeof row.options === 'object'
              ? row.options as Record<string, unknown>
              : {},
            unitPrice: Number(row.unit_price) || 0,
            lineKey: typeof row.line_key === 'string' ? row.line_key : '',
          }];
        })
      : [];
    return {
      ok: Boolean(result.ok),
      reason: result.reason,
      productSubtotal: Number(result.product_subtotal) || 0,
      discount: Number(result.discount) || 0,
      deliveryFee: Number(result.delivery_fee) || 0,
      total: Number(result.total) || 0,
      unitPrices: result.unit_prices ?? {},
      lines,
      missing: Array.isArray(result.missing) ? result.missing.map(String) : [],
    };
  } catch {
    return null;
  }
}

async function pushDiscount(rule: ProductDiscount): Promise<boolean> {
  if (!supabase || !isSupabaseConfigured) return false;
  try {
    const { error } = await supabase.from('product_prices').upsert(
      {
        product_id: rule.productId,
        regular_price: rule.regularPrice,
        percent: rule.percent,
        sale_price: rule.salePrice,
        starts_at: rule.startsAt,
        ends_at: rule.endsAt,
        active: rule.active,
        updated_at: rule.updatedAt,
      },
      { onConflict: 'product_id' },
    );
    return !error;
  } catch {
    // Local rule still applies; the next save retries.
    return false;
  }
}

async function pushDiscountRemoval(productId: string): Promise<boolean> {
  if (!supabase || !isSupabaseConfigured) return false;
  try {
    const { error } = await supabase
      .from('product_prices')
      .update({ percent: 0, sale_price: null, starts_at: null, ends_at: null, active: false })
      .eq('product_id', productId);
    return !error;
  } catch {
    // Nothing to undo locally.
    return false;
  }
}
