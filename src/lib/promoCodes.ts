/**
 * Promo codes the owner manages.
 *
 * The local cache is the working copy, so the desk keeps working offline. When
 * Supabase is configured the same rows live in `promo_codes` and the rules are
 * checked again on the server before an order is accepted. A promo code never
 * marks an order as paid: it only lowers the price the customer sees.
 */
import { useSyncExternalStore } from 'react';
import type { Bilingual, CategoryId, PromoRedemption, PromoRule } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { normalizeCode, validatePromoDraft } from './promoRules.mjs';
import { isSupabaseConfigured, supabase } from './supabase';
import { PROMO_RELEASE_TIMEOUT_MS, PROMO_RPC_TIMEOUT_MS, callWithTimeout, withTimeout } from './checkoutHandoff.mjs';
import { normalisePhone } from './orderWorkflow.mjs';

const EVENT = 'pawnest:promoCodes';

/** The shop's original code, kept as the seed so nothing silently disappears. */
const SEED: PromoRule = {
  id: 'promo-ahsa25',
  code: 'AHSA25',
  label: { en: 'Al Ahsa Boutique 25% Savings', ar: 'خصم بوتيك الأحساء 25%' },
  percent: 25,
  maxDiscount: 0,
  minSubtotal: 150,
  minQuantity: 1,
  startsAt: null,
  endsAt: null,
  usageLimit: 0,
  usedCount: 0,
  active: true,
  archivedAt: null,
  notes: '',
  includeAll: true,
  includeProductIds: [],
  includeCategories: [],
  excludeProductIds: [],
  allowAnimals: false,
  allowDiscounted: false,
  updatedAt: '2026-12-01T00:00:00.000Z',
};

let cache: PromoRule[] | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function emit(): void {
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

function readRaw(): PromoRule[] {
  const stored = driver.read<PromoRule[] | null>(STORAGE_KEYS.promoCodes, null);
  // Missing storage is a fresh install; an explicitly saved empty list stays empty.
  if (!Array.isArray(stored)) return [SEED];
  return stored.map((rule) => ({ ...SEED, ...rule }));
}

export function readPromoRules(): PromoRule[] {
  if (!cache) cache = readRaw();
  return cache;
}

function persist(next: PromoRule[]): void {
  cache = next;
  driver.write(STORAGE_KEYS.promoCodes, next);
  emit();
}

export function subscribePromoCodes(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

export function usePromoRules(): PromoRule[] {
  return useSyncExternalStore(subscribePromoCodes, readPromoRules, readPromoRules);
}

export function findPromoRule(rules: PromoRule[], rawCode: string): PromoRule | undefined {
  const code = normalizeCode(rawCode);
  if (!code) return undefined;
  return rules.find((rule) => rule.code === code);
}

export function emptyPromoRule(): PromoRule {
  return {
    ...SEED,
    id: `promo-${Date.now()}`,
    code: '',
    label: { en: '', ar: '' },
    percent: 10,
    maxDiscount: 0,
    minSubtotal: 0,
    minQuantity: 1,
    startsAt: null,
    endsAt: null,
    usageLimit: 0,
    usedCount: 0,
    active: true,
    archivedAt: null,
    notes: '',
    includeAll: true,
    includeProductIds: [],
    includeCategories: [],
    excludeProductIds: [],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Saves one rule. A rule changed on another device is not overwritten silently:
 * the caller gets `conflict` and may ask the owner to overwrite on purpose.
 */
export interface SavePromoRuleResult {
  ok: boolean;
  conflict?: boolean;
  errors?: Record<string, string>;
  rule?: PromoRule;
  synced?: boolean;
  error?: string;
}

export async function savePromoRule(
  rule: PromoRule,
  options: { force?: boolean } = {},
): Promise<SavePromoRuleResult> {
  const check = validatePromoDraft({ ...rule, code: normalizeCode(rule.code) });
  if (!check.ok) return { ok: false, errors: check.errors as Record<string, string> };

  const rules = readPromoRules();
  const existing = rules.find((item) => item.id === rule.id);
  const clash = rules.find(
    (item) => item.code === normalizeCode(rule.code) && item.id !== rule.id,
  );
  if (clash) return { ok: false, errors: { code: 'code' } };
  if (
    existing &&
    !options.force &&
    existing.updatedAt &&
    rule.updatedAt &&
    existing.updatedAt !== rule.updatedAt
  ) {
    return { ok: false, conflict: true };
  }

  if (existing && !options.force && supabase && isSupabaseConfigured) {
    try {
      const { data: remote, error } = await supabase
        .from('promo_codes')
        .select('updated_at')
        .eq('id', rule.id)
        .maybeSingle();
      const remoteMs = Date.parse(String(remote?.updated_at ?? ''));
      const localMs = Date.parse(String(rule.updatedAt ?? ''));
      if (!error && Number.isFinite(remoteMs) && Number.isFinite(localMs) && remoteMs > localMs + 1000) {
        return { ok: false, conflict: true };
      }
    } catch {
      // Network read failed; the save below still reports publish status honestly.
    }
  }

  const draft: PromoRule = {
    ...rule,
    code: normalizeCode(rule.code),
    updatedAt: new Date().toISOString(),
  };
  const next = existing
    ? rules.map((item) => (item.id === draft.id ? draft : item))
    : [draft, ...rules];
  persist(next);

  const pushed = await pushPromoRule(draft);
  if (!pushed.ok) {
    return {
      ok: true,
      rule: draft,
      synced: false,
      error: pushed.error ?? 'Saved locally only; publishing to Supabase failed.',
    };
  }
  void pullPromoRules();
  return { ok: true, rule: draft, synced: true };
}

export function duplicatePromoRule(id: string): PromoRule | null {
  const source = readPromoRules().find((rule) => rule.id === id);
  if (!source) return null;
  const rules = readPromoRules();
  let suffix = 2;
  let code = `${source.code}-COPY`.slice(0, 24);
  while (rules.some((rule) => rule.code === code)) {
    code = `${source.code}-C${suffix}`.slice(0, 24);
    suffix += 1;
  }
  const copy: PromoRule = {
    ...source,
    id: `promo-${Date.now()}`,
    code,
    usedCount: 0,
    archivedAt: null,
    active: false,
    updatedAt: new Date().toISOString(),
  };
  persist([copy, ...rules]);
  void pushPromoRule(copy).then((stored) => {
    if (stored.ok) void pullPromoRules();
  });
  return copy;
}

export function setPromoActive(id: string, active: boolean): PromoRule | null {
  const rules = readPromoRules();
  const found = rules.find((rule) => rule.id === id);
  if (!found) return null;
  const next = { ...found, active, updatedAt: new Date().toISOString() };
  persist(rules.map((rule) => (rule.id === id ? next : rule)));
  void pushPromoRule(next).then((stored) => {
    if (stored.ok) void pullPromoRules();
  });
  return next;
}

/** Archiving keeps every order and redemption that used the code. */
export function archivePromoRule(id: string): PromoRule | null {
  const rules = readPromoRules();
  const found = rules.find((rule) => rule.id === id);
  if (!found) return null;
  const next = { ...found, active: false, archivedAt: new Date().toISOString() };
  persist(rules.map((rule) => (rule.id === id ? next : rule)));
  void pushPromoRule(next).then((stored) => {
    if (stored.ok) void pullPromoRules();
  });
  return next;
}

export function redemptionCount(promoId: string): number {
  return readRedemptions().filter((entry) => entry.promoId === promoId).length;
}

/**
 * The count the desk should show. A local cache can miss a use that another
 * device recorded, so the larger of the stored count and the local history wins.
 */
export function usedCountFor(rule: PromoRule): number {
  return Math.max(0, rule.usedCount || 0, redemptionCount(rule.id));
}

/** Safe delete: only a rule that was never used may be removed. */
export function deletePromoRule(id: string): { ok: boolean; reason?: 'used' | 'missing' } {
  const rules = readPromoRules();
  const found = rules.find((rule) => rule.id === id);
  if (!found) return { ok: false, reason: 'missing' };
  if (found.usedCount > 0 || redemptionCount(id) > 0) return { ok: false, reason: 'used' };
  persist(rules.filter((rule) => rule.id !== id));
  void deleteRemotePromoRule(found);
  return { ok: true };
}

/* ------------------------------------------------------------------ *
 * Redemptions
 * ------------------------------------------------------------------ */

export function readRedemptions(): PromoRedemption[] {
  const stored = driver.read<PromoRedemption[]>(STORAGE_KEYS.promoRedemptions, []);
  return Array.isArray(stored) ? stored : [];
}

export function recordRedemption(entry: PromoRedemption): void {
  const existing = readRedemptions();
  if (existing.some((item) => item.orderReference === entry.orderReference)) return;
  driver.write(STORAGE_KEYS.promoRedemptions, [entry, ...existing].slice(0, 500));
  const rules = readPromoRules();
  const found = rules.find((rule) => rule.id === entry.promoId);
  if (found) {
    const next = { ...found, usedCount: found.usedCount + 1 };
    persist(rules.map((rule) => (rule.id === found.id ? next : rule)));
  }
  emit();
}

/**
 * Asks the shop's database what this code is really worth for this bag.
 *
 * `null` means the question could not be asked (no project, offline, or a
 * failed call), so the local rules stand and the WhatsApp order still works.
 * `{ ok: false }` means the database answered and refused the code.
 */
export async function revalidatePromo(
  rawCode: string,
  lines: PromoSendLine[],
): Promise<{ ok: boolean; reason?: string; discount?: number; eligibleSubtotal?: number; percent?: number } | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  try {
    const request = supabase.rpc('promo_preview', {
      p_code: normalizeCode(rawCode),
      p_lines: lines.map((line) => ({
        product_id: line.productId,
        ...(line.variantId ? { variant_id: line.variantId } : {}),
        ...(line.options && Object.keys(line.options).length > 0 ? { options: line.options } : {}),
        quantity: line.quantity,
        is_bundle: Boolean(line.isBundle),
      })),
    });
    const response = await withTimeout(Promise.resolve(request), PROMO_RPC_TIMEOUT_MS, () => null);
    if (!response || response.error || !response.data) return null;
    const { data } = response;
    const result = data as {
      valid?: boolean;
      reason?: string;
      discount?: number;
      eligible_subtotal?: number;
      percent?: number;
    };
    return {
      ok: Boolean(result.valid),
      reason: result.reason,
      discount: Number(result.discount) || 0,
      eligibleSubtotal: Number(result.eligible_subtotal) || 0,
      percent: Number(result.percent) || 0,
    };
  } catch {
    return null;
  }
}

type PromoSendLine = { productId: string; quantity: number; isBundle?: boolean; variantId?: string; options?: Record<string, unknown> };

/**
 * The reservation this browser holds, kept across a reload so a failed order can
 * still give its use back. It never leaves this device.
 */
const RESERVATION_KEY = 'pawnest.promoReservation.v1';
const PENDING_RELEASE_KEY = 'pawnest.promoReleasePending.v1';
/** Matches the server-owned `expires_at` lifetime of one reservation. */
export const RESERVATION_TTL_MS = 24 * 60 * 60 * 1000;
export const PROMO_RESERVATION_TTL_MS = RESERVATION_TTL_MS;

interface ActiveReservation {
  code: string;
  reference: string;
  token: string;
  at: string;
  expiresAt?: string;
}

interface PendingRelease {
  reference: string;
  token: string;
  at: string;
}

function readReservation(): ActiveReservation | null {
  const stored = driver.read<ActiveReservation | null>(RESERVATION_KEY, null);
  if (!stored?.reference || !stored?.token) return null;
  const expiresAt = stored.expiresAt ? Date.parse(stored.expiresAt) : Number.NaN;
  if (Number.isFinite(expiresAt)) {
    if (expiresAt <= Date.now()) return null;
    return stored;
  }
  const age = Date.now() - Date.parse(stored.at);
  if (!Number.isFinite(age) || age < 0 || age > RESERVATION_TTL_MS) return null;
  return stored;
}

function writeReservation(next: ActiveReservation | null): void {
  if (next) driver.write(RESERVATION_KEY, next);
  else driver.remove(RESERVATION_KEY);
}

/** True when this browser holds a live, token-backed reservation for `reference`. */
export function hasPromoReservation(reference: string): boolean {
  if (!reference) return false;
  const active = readReservation();
  return Boolean(active && active.reference === reference && active.token);
}

export function readPendingPromoRelease(): PendingRelease | null {
  const stored = driver.read<PendingRelease | null>(PENDING_RELEASE_KEY, null);
  if (!stored?.reference || !stored?.token) return null;
  return stored;
}

export function hasPendingPromoRelease(): boolean {
  return readPendingPromoRelease() !== null;
}

function writePendingRelease(next: PendingRelease | null): void {
  if (next) driver.write(PENDING_RELEASE_KEY, next);
  else driver.remove(PENDING_RELEASE_KEY);
}

export interface PromoReservationResult {
  ok: boolean;
  reason?: string;
  discount?: number;
  eligibleSubtotal?: number;
  percent?: number;
  /** Proves this browser owns the reservation; `promo_release` needs it. */
  token?: string;
  /** Server-owned expiry of this reservation. */
  expiresAt?: string;
  /** True when the RPC did not answer in time; the server may have reserved. */
  timedOut?: boolean;
  /** True when the server answered with a refusal. */
  rejected?: boolean;
}

/**
 * Reserves one use for one order reference, atomically, in the shop database.
 * `null` means the question could not be asked. `{ ok: false }` means the shop
 * refused the code, and the cart must stop before sending the order.
 */
export async function reservePromo(
  rawCode: string,
  reference: string,
  lines: PromoSendLine[],
  phone?: string,
): Promise<PromoReservationResult | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  try {
    const request = supabase.rpc('promo_reserve', {
      p_code: normalizeCode(rawCode),
      p_reference: reference,
      p_lines: lines.map((line) => ({
        product_id: line.productId,
        ...(line.variantId ? { variant_id: line.variantId } : {}),
        ...(line.options && Object.keys(line.options).length > 0 ? { options: line.options } : {}),
        quantity: line.quantity,
        is_bundle: Boolean(line.isBundle),
      })),
      p_phone: phone ? normalisePhone(phone) : null,
    });
    const call = await callWithTimeout(Promise.resolve(request), PROMO_RPC_TIMEOUT_MS);
    if (call.status === 'timeout') {
      return { ok: false, reason: 'timeout', timedOut: true, discount: 0 };
    }
    if (call.status === 'rejected') {
      return { ok: false, reason: 'unavailable', rejected: false, discount: 0 };
    }
    const response = call.value as { error?: unknown; data?: unknown } | null;
    if (!response || response.error || !response.data) {
      return { ok: false, reason: 'unavailable', rejected: Boolean(response?.error), discount: 0 };
    }
    const result = response.data as {
      valid?: boolean;
      reason?: string;
      discount?: number;
      eligible_subtotal?: number;
      percent?: number;
      release_token?: string;
      expires_at?: string;
    };
    const token = result.release_token ? String(result.release_token) : undefined;
    const expiresAt = result.expires_at
      ? String(result.expires_at)
      : new Date(Date.now() + RESERVATION_TTL_MS).toISOString();
    if (result.valid && token) {
      writeReservation({
        code: normalizeCode(rawCode),
        reference,
        token,
        at: new Date().toISOString(),
        expiresAt,
      });
    }
    return {
      ok: Boolean(result.valid),
      reason: result.reason,
      discount: Number(result.discount) || 0,
      eligibleSubtotal: Number(result.eligible_subtotal) || 0,
      percent: Number(result.percent) || 0,
      token,
      expiresAt,
      ...(result.valid ? {} : { rejected: true }),
    };
  } catch {
    return { ok: false, reason: 'unavailable', rejected: false, discount: 0 };
  }
}

/**
 * Gives a reservation back when the order itself was definitely refused. The
 * token from `reservePromo` is required, and the call is awaited with a timeout.
 * A timeout or network error keeps a pending-release marker that blocks new
 * promo reservations and order retries until the explicit release succeeds.
 */
export async function releasePromo(
  reference: string,
  token?: string,
): Promise<{ ok: boolean; reason?: 'no_token' | 'timeout' | 'failed' | 'rejected'; pending?: boolean }> {
  const active = readReservation();
  const proof = token ?? (active?.reference === reference ? active.token : undefined);
  if (!reference || !proof) return { ok: false, reason: 'no_token' };

  writePendingRelease({ reference, token: proof, at: new Date().toISOString() });
  if (!supabase || !isSupabaseConfigured) {
    if (active?.reference === reference) writeReservation(null);
    writePendingRelease(null);
    return { ok: true };
  }
  try {
    const call = await callWithTimeout(
      Promise.resolve(supabase.rpc('promo_release', { p_reference: reference, p_token: proof })),
      PROMO_RELEASE_TIMEOUT_MS,
    );
    if (call.status === 'timeout') return { ok: false, reason: 'timeout', pending: true };
    if (call.status === 'rejected') return { ok: false, reason: 'failed', pending: true };
    const response = call.value as { error?: unknown; data?: unknown } | null;
    if (!response || response.error) return { ok: false, reason: 'failed', pending: true };
    writePendingRelease(null);
    if (active?.reference === reference) writeReservation(null);
    if (response.data === false) return { ok: false, reason: 'rejected' };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed', pending: true };
  }
}

/** Explicit retry for a release that timed out or lost its answer. */
export async function retryPendingPromoRelease(): Promise<{ ok: boolean; reason?: string; pending?: boolean }> {
  const pending = readPendingPromoRelease();
  if (!pending) return { ok: true };
  return releasePromo(pending.reference, pending.token);
}

/**
 * Moves a reservation when the cloud gives the order a new reference. Returns
 * `true` only after the server moved the reservation; local history moves after
 * that success, never before.
 */
export async function repointPromoReservation(from: string, to: string): Promise<boolean> {
  if (!from || !to) return false;
  if (from === to) return true;
  const active = readReservation();
  if (!active || active.reference !== from) return false;
  if (!supabase || !isSupabaseConfigured) {
    writeReservation({ ...active, reference: to, at: new Date().toISOString() });
    repointLocalRedemption(from, to);
    return true;
  }
  try {
    const request = supabase.rpc('promo_repoint', {
      p_old_reference: from,
      p_new_reference: to,
      p_token: active.token,
    });
    const call = await callWithTimeout(Promise.resolve(request), PROMO_RPC_TIMEOUT_MS);
    if (call.status !== 'ok') return false;
    const response = call.value as { error?: unknown; data?: unknown } | null;
    if (!response || response.error || response.data === false) return false;
    writeReservation({ ...active, reference: to, at: new Date().toISOString() });
    repointLocalRedemption(from, to);
    return true;
  } catch {
    return false;
  }
}

/** Keeps the local history pointing at the reference the order now uses. */
function repointLocalRedemption(from: string, to: string): void {
  const list = readRedemptions();
  if (!list.some((entry) => entry.orderReference === from)) return;
  driver.write(
    STORAGE_KEYS.promoRedemptions,
    list.map((entry) => (entry.orderReference === from ? { ...entry, orderReference: to } : entry)),
  );
  emit();
}

/* ------------------------------------------------------------------ *
 * Supabase mirror (best effort)
 * ------------------------------------------------------------------ */

interface PromoRow {
  id: string;
  code: string;
  label_en: string | null;
  label_ar: string | null;
  percent: number;
  max_discount: number;
  min_subtotal: number;
  min_quantity: number;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number;
  /** Not exposed by the public view; the server enforces the limit. */
  used_count?: number;
  active: boolean;
  archived_at: string | null;
  updated_at?: string | null;
  notes?: string | null;
  include_all: boolean;
  allow_animals: boolean;
  allow_discounted: boolean;
}

function rowToRule(
  row: PromoRow,
  includeProductIds: string[],
  includeCategories: CategoryId[],
  excludeProductIds: string[] = [],
): PromoRule {
  return {
    ...SEED,
    id: row.id,
    code: normalizeCode(row.code),
    label: { en: row.label_en ?? '', ar: row.label_ar ?? '' },
    percent: Number(row.percent) || 0,
    maxDiscount: Number(row.max_discount) || 0,
    minSubtotal: Number(row.min_subtotal) || 0,
    minQuantity: Number(row.min_quantity) || 1,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    usageLimit: Number(row.usage_limit) || 0,
    usedCount: Number(row.used_count) || 0,
    active: Boolean(row.active),
    archivedAt: row.archived_at,
    updatedAt: row.updated_at ?? SEED.updatedAt,
    notes: row.notes ?? '',
    includeAll: Boolean(row.include_all),
    includeProductIds,
    includeCategories,
    excludeProductIds,
    allowAnimals: Boolean(row.allow_animals),
    allowDiscounted: Boolean(row.allow_discounted),
  };
}

/**
 * Pulls the owner's rules. A staff session reads the full table; a visitor reads
 * the public view, which no longer carries the usage count. A failure leaves the
 * local copy in place.
 */
export async function pullPromoRules(): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  try {
    let data: unknown[] | null = null;
    // RLS answers an unauthorised read with an empty list, not an error, so the
    // public view is read first and the full table only fills in for a desk
    // session. An empty result from the full table is never taken as truth.
    const pub = await supabase.from('promo_codes_public').select('*');
    if (!pub.error && Array.isArray(pub.data)) data = pub.data;
    const full = await supabase.from('promo_codes').select('*');
    if (!full.error && Array.isArray(full.data) && full.data.length > 0) data = full.data;
    if (!data) return;
    const { data: products } = await supabase.from('promo_eligible_products').select('promo_id, product_id');
    const { data: categories } = await supabase.from('promo_eligible_categories').select('promo_id, category_id');
    const { data: excluded } = await supabase.from('promo_excluded_products').select('promo_id, product_id');
    const excludedMap = new Map<string, string[]>();
    for (const row of excluded ?? []) {
      const list = excludedMap.get(String(row.promo_id)) ?? [];
      list.push(String(row.product_id));
      excludedMap.set(String(row.promo_id), list);
    }
    const productMap = new Map<string, string[]>();
    for (const row of products ?? []) {
      const list = productMap.get(String(row.promo_id)) ?? [];
      list.push(String(row.product_id));
      productMap.set(String(row.promo_id), list);
    }
    const categoryMap = new Map<string, CategoryId[]>();
    for (const row of categories ?? []) {
      const list = categoryMap.get(String(row.promo_id)) ?? [];
      list.push(row.category_id as CategoryId);
      categoryMap.set(String(row.promo_id), list);
    }
    const rules = (data as PromoRow[]).map((row) =>
      rowToRule(row, productMap.get(row.id) ?? [], categoryMap.get(row.id) ?? [], excludedMap.get(row.id) ?? []),
    );
    // A successful database read is authoritative, including an empty list.
    persist(rules);
  } catch {
    // Offline or not configured: the local copy stays authoritative for display.
  }
}

/** Pulls the recorded uses so the desk history is the same on every device. */
export async function pullPromoRedemptions(): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  try {
    const { data, error } = await supabase
      .from('promo_redemptions')
      .select('id, promo_id, promo_code, order_reference, customer_phone, eligible_subtotal, discount_amount, discount_percent, created_at')
      .order('created_at', { ascending: false })
      .limit(500);
    if (error || !Array.isArray(data)) return;
    const entries: PromoRedemption[] = data.map((row) => ({
      id: String(row.id),
      promoId: String(row.promo_id),
      code: String(row.promo_code),
      orderReference: String(row.order_reference),
      customerPhone: row.customer_phone ? String(row.customer_phone) : undefined,
      eligibleSubtotal: Number(row.eligible_subtotal) || 0,
      discountAmount: Number(row.discount_amount) || 0,
      percent: Number(row.discount_percent) || 0,
      createdAt: String(row.created_at ?? new Date().toISOString()),
    }));
    driver.write(STORAGE_KEYS.promoRedemptions, entries);
    emit();
  } catch {
    // Offline: the local history stays.
  }
}

async function pushPromoRule(rule: PromoRule): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return { ok: false, error: 'Saved locally only — Supabase is not configured.' };
  }
  try {
    const { error } = await supabase.from('promo_codes').upsert({
      id: rule.id,
      code: rule.code,
      label_en: rule.label.en,
      label_ar: rule.label.ar,
      percent: rule.percent,
      max_discount: rule.maxDiscount,
      min_subtotal: rule.minSubtotal,
      min_quantity: rule.minQuantity,
      starts_at: rule.startsAt,
      ends_at: rule.endsAt,
      usage_limit: rule.usageLimit,
      active: rule.active,
      archived_at: rule.archivedAt,
      notes: rule.notes,
      include_all: rule.includeAll,
      allow_animals: rule.allowAnimals,
      allow_discounted: rule.allowDiscounted,
    });
    if (error) return { ok: false, error: `Publishing failed: ${error.message}` };
    const childWrites = [
      await supabase.from('promo_eligible_products').delete().eq('promo_id', rule.id),
      await supabase.from('promo_eligible_categories').delete().eq('promo_id', rule.id),
      await supabase.from('promo_excluded_products').delete().eq('promo_id', rule.id),
    ];
    if (rule.includeProductIds.length > 0) {
      childWrites.push(
        await supabase
          .from('promo_eligible_products')
          .insert(rule.includeProductIds.map((productId) => ({ promo_id: rule.id, product_id: productId }))),
      );
    }
    if (rule.includeCategories.length > 0) {
      childWrites.push(
        await supabase
          .from('promo_eligible_categories')
          .insert(rule.includeCategories.map((categoryId) => ({ promo_id: rule.id, category_id: categoryId }))),
      );
    }
    if (rule.excludeProductIds.length > 0) {
      childWrites.push(
        await supabase
          .from('promo_excluded_products')
          .insert(rule.excludeProductIds.map((productId) => ({ promo_id: rule.id, product_id: productId }))),
      );
    }
    const childError = childWrites.find((result) => result.error)?.error;
    if (childError) return { ok: false, error: `Publishing failed: ${childError.message}` };
    return { ok: true };
  } catch {
    // The local rule still works; the next save retries.
    return { ok: false, error: 'Saved locally only — publishing to Supabase failed.' };
  }
}

async function deleteRemotePromoRule(rule: PromoRule): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  try {
    await supabase.from('promo_codes').delete().eq('id', rule.id);
  } catch {
    // Nothing to undo locally.
  }
}

/** The label the storefront may show for a code, never the whole rule. */
export function promoLabel(rule: PromoRule): Bilingual {
  return rule.label;
}
