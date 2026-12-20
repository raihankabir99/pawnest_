/**
 * Shared delivery zones store.
 *
 * `public.delivery_zones` is the single source of truth. The browser keeps a
 * local cache only for offline display; the static shipped zones are used only
 * when neither live data nor a cache exists. No function here uses a cached
 * fee as the final delivery fee — checkout always asks `order_quote`.
 */
import { useSyncExternalStore } from 'react';
import type { DeliveryZone } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { isSupabaseConfigured, supabase } from './supabase';
import { deliveryZones as fallbackZoneData } from '../data/content';
import {
  activeDeliveryZones,
  isLastActiveZone,
  normaliseDeliveryZoneId,
  normaliseDeliveryZoneInput,
  sortDeliveryZones,
  validateDeliveryZoneInput,
} from './deliveryZoneRules.mjs';

const EVENT = 'pawnest:deliveryZones';

export type DeliveryZoneSource = 'live' | 'cache' | 'fallback';

export interface DeliveryZoneState {
  zones: DeliveryZone[];
  source: DeliveryZoneSource;
  ready: boolean;
  syncedAt: string | null;
  error: string | null;
}

export interface DeliveryZoneInput {
  id: string;
  nameEn: string;
  nameAr: string;
  etaEn: string;
  etaAr: string;
  fee: number;
  freeOver: number;
  sortOrder: number;
  active: boolean;
}

export interface DeliveryZoneSaveResult {
  ok: boolean;
  error?: string;
  warning?: string;
}

interface CachedZones {
  zones: DeliveryZone[];
  syncedAt: string;
}

const COLUMNS =
  'id, fee, free_over, active, updated_at, name_en, name_ar, eta_en, eta_ar, sort_order';

let snapshot: DeliveryZoneState | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function emit(): void {
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fallbackZones(): DeliveryZone[] {
  return sortDeliveryZones(
    fallbackZoneData.map((zone) => ({
      ...zone,
      name: { ...zone.name },
      eta: { ...zone.eta },
    })),
  );
}

function validCachedZone(value: unknown): value is DeliveryZone {
  if (!value || typeof value !== 'object') return false;
  const zone = value as DeliveryZone;
  return (
    typeof zone.id === 'string' &&
    zone.id.trim().length > 0 &&
    typeof zone.name?.en === 'string' &&
    zone.name.en.trim().length > 0 &&
    typeof zone.eta?.en === 'string' &&
    zone.eta.en.trim().length > 0 &&
    Number.isFinite(Number(zone.fee)) &&
    Number.isFinite(Number(zone.freeOver)) &&
    typeof zone.active === 'boolean'
  );
}

function readCache(): CachedZones | null {
  const stored = driver.read<CachedZones | null>(STORAGE_KEYS.deliveryZones, null);
  if (!stored || !Array.isArray(stored.zones)) return null;
  const zones = sortDeliveryZones(stored.zones.filter(validCachedZone));
  if (zones.length === 0) return null;
  return {
    zones,
    syncedAt: typeof stored.syncedAt === 'string' ? stored.syncedAt : '',
  };
}

function rowToZone(row: Record<string, unknown>): DeliveryZone | null {
  const id = text(row.id);
  const nameEn = text(row.name_en);
  const etaEn = text(row.eta_en);
  const fee = Number(row.fee);
  const freeOver = Number(row.free_over);
  if (!id || !nameEn || !etaEn || !Number.isFinite(fee) || !Number.isFinite(freeOver)) return null;
  const nameAr = text(row.name_ar);
  const etaAr = text(row.eta_ar);
  return {
    id,
    name: { en: nameEn, ...(nameAr ? { ar: nameAr } : {}) },
    eta: { en: etaEn, ...(etaAr ? { ar: etaAr } : {}) },
    fee,
    freeOver,
    active: row.active !== false,
    sortOrder: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : 0,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
  };
}

function initialSnapshot(): DeliveryZoneState {
  const cached = readCache();
  if (cached) {
    return {
      zones: cached.zones,
      source: 'cache',
      ready: true,
      syncedAt: cached.syncedAt || null,
      error: null,
    };
  }
  return {
    zones: fallbackZones(),
    source: 'fallback',
    ready: true,
    syncedAt: null,
    error: null,
  };
}

function setSnapshot(next: DeliveryZoneState): DeliveryZoneState {
  snapshot = next;
  emit();
  return next;
}

export function readDeliveryZoneState(): DeliveryZoneState {
  if (!snapshot) snapshot = initialSnapshot();
  return snapshot;
}

export function subscribeDeliveryZones(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.deliveryZones) {
      snapshot = initialSnapshot();
      listener();
    }
  };
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function useDeliveryZoneState(): DeliveryZoneState {
  return useSyncExternalStore(subscribeDeliveryZones, readDeliveryZoneState, readDeliveryZoneState);
}

/** Active zones in display order, from the current live/cache/fallback state. */
export function readActiveDeliveryZones(): DeliveryZone[] {
  return activeDeliveryZones(readDeliveryZoneState().zones);
}

/** The source label for a zone list, used by the storefront notice. */
export function deliveryZoneSource(state: DeliveryZoneState = readDeliveryZoneState()): DeliveryZoneSource {
  return state.source;
}

/**
 * Pulls zones through RLS. Anon sees active rows; a staff/admin session sees
 * every row. A network or mapping failure keeps the last live cache, or uses
 * the static fallback only when no cache exists.
 */
export async function pullDeliveryZones(): Promise<DeliveryZoneState> {
  if (!supabase || !isSupabaseConfigured) {
    const cached = readCache();
    return setSnapshot({
      zones: cached?.zones ?? fallbackZones(),
      source: cached ? 'cache' : 'fallback',
      ready: true,
      syncedAt: cached?.syncedAt || null,
      error: 'not_configured',
    });
  }

  try {
    const { data, error } = await supabase
      .from('delivery_zones')
      .select(COLUMNS)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw new Error(error.message);
    if (!Array.isArray(data)) throw new Error('Delivery zones returned no rows.');
    const zones = (data as Record<string, unknown>[])
      .map(rowToZone)
      .filter((zone): zone is DeliveryZone => zone !== null);
    if (zones.length === 0) throw new Error('Delivery zones returned no readable rows.');
    const sorted = sortDeliveryZones(zones);
    const syncedAt = new Date().toISOString();
    driver.write<CachedZones>(STORAGE_KEYS.deliveryZones, { zones: sorted, syncedAt });
    return setSnapshot({
      zones: sorted,
      source: 'live',
      ready: true,
      syncedAt,
      error: null,
    });
  } catch (cause) {
    const cached = readCache();
    const message = cause instanceof Error ? cause.message : 'Could not load delivery zones.';
    return setSnapshot({
      zones: cached?.zones ?? fallbackZones(),
      source: cached ? 'cache' : 'fallback',
      ready: true,
      syncedAt: cached?.syncedAt || null,
      error: message,
    });
  }
}

async function requireAdminSession(): Promise<string | null> {
  if (!supabase || !isSupabaseConfigured) {
    return 'The shared database is not configured. Delivery zones cannot be changed.';
  }
  try {
    const { data } = await supabase.auth.getSession();
    if (!data?.session?.user) {
      return 'Sign in with the owner account to change delivery zones.';
    }
    return null;
  } catch {
    return 'The owner session could not be checked. Try signing in again.';
  }
}

function databaseError(message: string, code?: string): string {
  if (code === '23505') return 'A delivery zone with this ID already exists.';
  if (/row-level security|permission denied|not authorized/i.test(message)) {
    return 'The owner role is required to change delivery zones.';
  }
  if (/at least one delivery zone/i.test(message)) {
    return 'At least one delivery zone must stay active.';
  }
  return message || 'The shared database refused the change.';
}

/** Creates or updates one zone in Supabase. Local-only success is never reported. */
export async function saveDeliveryZone(
  input: DeliveryZoneInput,
  { isNew }: { isNew: boolean },
): Promise<DeliveryZoneSaveResult> {
  const current = readDeliveryZoneState();
  const check = validateDeliveryZoneInput(input, {
    existingIds: current.zones.map((zone) => zone.id),
    currentId: isNew ? null : normaliseDeliveryZoneId(input.id),
  });
  if (!check.ok) return { ok: false, error: 'Check the highlighted fields.' };

  const sessionError = await requireAdminSession();
  if (sessionError) return { ok: false, error: sessionError };
  if (!supabase) return { ok: false, error: 'The shared database is not configured.' };

  const zone = check.zone;
  const row = {
    name_en: zone.name.en,
    name_ar: zone.name.ar ?? null,
    eta_en: zone.eta.en,
    eta_ar: zone.eta.ar ?? null,
    fee: zone.fee,
    free_over: zone.freeOver,
    active: zone.active,
    sort_order: zone.sortOrder,
  };

  try {
    if (isNew) {
      const { data, error } = await supabase
        .from('delivery_zones')
        .insert({ id: zone.id, ...row })
        .select('id')
        .single();
      if (error) return { ok: false, error: databaseError(error.message, error.code) };
      if (!data) return { ok: false, error: 'The delivery zone was not created.' };
    } else {
      const { data, error } = await supabase
        .from('delivery_zones')
        .update(row)
        .eq('id', zone.id)
        .select('id')
        .maybeSingle();
      if (error) return { ok: false, error: databaseError(error.message, error.code) };
      if (!data) {
        return {
          ok: false,
          error: 'The delivery zone was not updated. Check that the owner session is active.',
        };
      }
    }
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : 'Saving the zone failed.' };
  }

  const refreshed = await pullDeliveryZones();
  return refreshed.source === 'live'
    ? { ok: true }
    : { ok: true, warning: 'Saved, but the live zone list could not be refreshed on this device.' };
}

/** Deactivates or reactivates one zone. The last active zone cannot be deactivated. */
export async function setDeliveryZoneActive(
  id: string,
  active: boolean,
): Promise<DeliveryZoneSaveResult> {
  const sessionError = await requireAdminSession();
  if (sessionError) return { ok: false, error: sessionError };
  if (!supabase) return { ok: false, error: 'The shared database is not configured.' };

  const zoneId = normaliseDeliveryZoneId(id);
  if (!zoneId) return { ok: false, error: 'The delivery zone ID is missing.' };

  try {
    if (!active) {
      const { data, error } = await supabase
        .from('delivery_zones')
        .select('id, active')
        .eq('active', true);
      if (error) return { ok: false, error: databaseError(error.message, error.code) };
      const activeZones = (Array.isArray(data) ? data : [])
        .filter((row) => row.active !== false)
        .map((row) => ({ id: String(row.id), active: true }));
      if (isLastActiveZone(activeZones, zoneId)) {
        return { ok: false, error: 'At least one delivery zone must stay active.' };
      }
    }

    const { data, error } = await supabase
      .from('delivery_zones')
      .update({ active })
      .eq('id', zoneId)
      .select('id, active')
      .maybeSingle();
    if (error) return { ok: false, error: databaseError(error.message, error.code) };
    if (!data) {
      return {
        ok: false,
        error: 'The delivery zone was not updated. Check that the owner session is active.',
      };
    }
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : 'Updating the zone failed.' };
  }

  const refreshed = await pullDeliveryZones();
  return refreshed.source === 'live'
    ? { ok: true }
    : { ok: true, warning: 'Saved, but the live zone list could not be refreshed on this device.' };
}

/** Test/helper hook: clears the in-memory view without touching stored data. */
export function resetDeliveryZoneSnapshotForTests(): void {
  snapshot = null;
}
