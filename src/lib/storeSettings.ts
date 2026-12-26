/**
 * Store settings: the shop's public facts, editable by the owner.
 *
 * The shipped `SHOWROOM` table stays the default; an owner edit is stored here
 * and takes priority. Delivery zones are NOT stored here anymore — they live
 * only in `public.delivery_zones`. Unknown legacy keys in the old JSON blob are
 * preserved when a known field is saved.
 */
import { useSyncExternalStore } from 'react';
import type { StoreSettings } from '../types/system';
import { STORAGE_KEYS, driver } from './persistence';
import { supabase } from './supabase';
import { SHOWROOM } from './showroom';
import { extractSettingsExtras, mergeSettingsPayload } from './storeSettingsRules.mjs';
import {
  ASEEL_SETTINGS_KEY,
  resolveGlobalAseelConfig,
  sanitiseAseelAiConfig,
  type AseelAiConfig,
} from './aseelConfig.mjs';
import { canManageStoreSettings, normaliseRole } from './roles.mjs';

const EVENT = 'pawnest:store-settings';

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: SHOWROOM.brand,
  logoUrl: '',
  whatsapp: SHOWROOM.whatsapp.display,
  phone: SHOWROOM.phone.local,
  email: SHOWROOM.email,
  address: SHOWROOM.address.full,
  openingHours: 'Mon–Thu & Sat–Sun 9:00 AM – 11:30 AM, 4:00 PM – 11:00 PM · Friday 4:00 PM – 11:00 PM',
  socialLinks: {
    instagram: 'https://www.instagram.com/birds995/',
    tiktok: 'https://www.tiktok.com/@birds9995',
    x: '',
    facebook: '',
    snapchat: 'https://www.snapchat.com/@birds_99',
  },
  seoTitle: 'PawNest · Rare parrot boutique in Al Hofuf, Al Ahsa',
  seoDescription: 'Health-documented rare parrots, architectural habitats and premium nutrition from the Al Hofuf oasis.',
  updatedAt: null,
};

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

const text = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

function mergeSettings(raw: Partial<StoreSettings> | null | undefined): StoreSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STORE_SETTINGS };
  const social = (raw.socialLinks && typeof raw.socialLinks === 'object'
    ? raw.socialLinks
    : {}) as Partial<StoreSettings['socialLinks']>;
  return {
    storeName: text(raw.storeName, DEFAULT_STORE_SETTINGS.storeName),
    logoUrl: typeof raw.logoUrl === 'string' ? raw.logoUrl : '',
    whatsapp: text(raw.whatsapp, DEFAULT_STORE_SETTINGS.whatsapp),
    phone: text(raw.phone, DEFAULT_STORE_SETTINGS.phone),
    email: text(raw.email, DEFAULT_STORE_SETTINGS.email),
    address: text(raw.address, DEFAULT_STORE_SETTINGS.address),
    openingHours: text(raw.openingHours, DEFAULT_STORE_SETTINGS.openingHours),
    socialLinks: {
      // Missing keys use the shipped official profiles; an explicit empty
      // value stays empty so the owner can still hide a profile in Admin.
      instagram:
        typeof social.instagram === 'string'
          ? social.instagram.trim()
          : DEFAULT_STORE_SETTINGS.socialLinks.instagram,
      tiktok:
        typeof social.tiktok === 'string'
          ? social.tiktok.trim()
          : DEFAULT_STORE_SETTINGS.socialLinks.tiktok,
      x: typeof social.x === 'string' ? social.x.trim() : '',
      facebook: typeof social.facebook === 'string' ? social.facebook.trim() : '',
      snapchat:
        typeof social.snapchat === 'string'
          ? social.snapchat.trim()
          : DEFAULT_STORE_SETTINGS.socialLinks.snapchat,
    },
    seoTitle: text(raw.seoTitle, DEFAULT_STORE_SETTINGS.seoTitle),
    seoDescription: text(raw.seoDescription, DEFAULT_STORE_SETTINGS.seoDescription),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

let cache: StoreSettings | null = null;
let extras: Record<string, unknown> = {};
let extrasLoaded = false;
let aseelAiCache: AseelAiConfig | null = null;

function invalidateAseelAiCache(): void {
  aseelAiCache = null;
}

export function readStoreSettings(): StoreSettings {
  if (!cache) {
    const raw = driver.read<Record<string, unknown> | null>(STORAGE_KEYS.storeSettings, null);
    extras = extractSettingsExtras(raw);
    extrasLoaded = true;
    invalidateAseelAiCache();
    cache = mergeSettings(raw as Partial<StoreSettings> | null);
  }
  return cache;
}

function persistLocal(next: StoreSettings): void {
  cache = next;
  invalidateAseelAiCache();
  driver.write(STORAGE_KEYS.storeSettings, mergeSettingsPayload(next as unknown as Record<string, unknown>, extras));
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

export function subscribeStoreSettings(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.storeSettings) {
      cache = null;
      extrasLoaded = false;
      invalidateAseelAiCache();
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

export function useStoreSettings(): StoreSettings {
  return useSyncExternalStore(subscribeStoreSettings, readStoreSettings, readStoreSettings);
}

export function readAseelAiConfig(): AseelAiConfig {
  if (!extrasLoaded) readStoreSettings();
  if (!aseelAiCache) {
    aseelAiCache = sanitiseAseelAiConfig(extras[ASEEL_SETTINGS_KEY]);
  }
  return aseelAiCache;
}

export function useAseelAiConfig(): AseelAiConfig {
  return useSyncExternalStore(subscribeStoreSettings, readAseelAiConfig, readAseelAiConfig);
}

export async function saveAseelAiConfig(
  patch: Partial<Omit<AseelAiConfig, 'updatedAt'>>,
): Promise<{ ok: boolean; synced: boolean; error?: string; config?: AseelAiConfig }> {
  const current = readAseelAiConfig();
  const updatedAt = new Date().toISOString();
  const nextAi = sanitiseAseelAiConfig({
    ...current,
    ...patch,
    safeActions: { ...current.safeActions, ...(patch.safeActions ?? {}) },
    updatedAt,
  });

  if (!supabase) {
    return {
      ok: false,
      synced: false,
      error: 'Supabase is not configured — global AI settings require a signed-in Admin session.',
    };
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  const role = normaliseRole(user?.app_metadata?.role);
  if (!user || !canManageStoreSettings(role)) {
    return {
      ok: false,
      synced: false,
      error: 'Only an Admin account may change global Aseel AI settings.',
    };
  }

  const nextExtras = { ...extras, [ASEEL_SETTINGS_KEY]: nextAi };
  const payload = mergeSettingsPayload(readStoreSettings() as unknown as Record<string, unknown>, nextExtras);
  const { error } = await supabase.from('store_settings').upsert(
    { id: 'global', settings_json: payload, updated_by: user.id, updated_at: updatedAt },
    { onConflict: 'id' },
  );
  if (error) return { ok: false, synced: false, error: error.message };

  extras = nextExtras;
  extrasLoaded = true;
  persistLocal({ ...readStoreSettings(), updatedAt });
  return { ok: true, synced: true, config: nextAi };
}

export async function saveStoreSettings(
  patch: Partial<Omit<StoreSettings, 'updatedAt'>>,
): Promise<{ ok: boolean; synced: boolean; error?: string }> {
  const updatedAt = new Date().toISOString();
  const next = mergeSettings({ ...readStoreSettings(), ...patch, updatedAt });
  extras = extrasLoaded ? extras : extractSettingsExtras({});
  persistLocal(next);

  if (!supabase) return { ok: true, synced: false };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) return { ok: true, synced: false, error: 'Saved on this device only — sign in to publish.' };

  const payload = mergeSettingsPayload(next as unknown as Record<string, unknown>, extras);
  const { error } = await supabase.from('store_settings').upsert(
    { id: 'global', settings_json: payload, updated_by: user.id, updated_at: updatedAt },
    { onConflict: 'id' },
  );
  if (error) return { ok: true, synced: false, error: error.message };
  return { ok: true, synced: true };
}

/** Local-only defaults when an owner wants to undo their edits. */
export function resetStoreSettingsLocal(): StoreSettings {
  const next = { ...DEFAULT_STORE_SETTINGS, updatedAt: new Date().toISOString() };
  if (!extrasLoaded) readStoreSettings();
  persistLocal(next);
  return cache as StoreSettings;
}

export async function pullStoreSettings(): Promise<StoreSettings | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('store_settings')
      .select('settings_json, updated_at')
      .eq('id', 'global')
      .maybeSingle();
    if (error || !data) return null;
    const raw = data.settings_json as Record<string, unknown> | null;
    const remote = mergeSettings(raw as Partial<StoreSettings> | null);
    const updatedAt = typeof data.updated_at === 'string' ? data.updated_at : remote.updatedAt;
    const local = readStoreSettings();
    const remoteExtras = extractSettingsExtras(raw);
    const localAi = extras[ASEEL_SETTINGS_KEY];
    // Global remote aseelAi config ALWAYS takes precedence over browser cache.
    if (remoteExtras[ASEEL_SETTINGS_KEY] !== undefined) {
      remoteExtras[ASEEL_SETTINGS_KEY] = resolveGlobalAseelConfig(
        remoteExtras[ASEEL_SETTINGS_KEY],
        localAi,
      );
    }
    if (local.updatedAt && updatedAt && local.updatedAt > updatedAt) {
      // Still enforce remote global aseelAi config even if other local fields are newer.
      if (remoteExtras[ASEEL_SETTINGS_KEY] !== undefined) {
        extras = { ...extras, [ASEEL_SETTINGS_KEY]: remoteExtras[ASEEL_SETTINGS_KEY] };
        extrasLoaded = true;
        persistLocal(local);
      }
      return local;
    }
    extras = remoteExtras;
    extrasLoaded = true;
    persistLocal({ ...remote, updatedAt });
    return cache;
  } catch {
    return null;
  }
}
