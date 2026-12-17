/**
 * Store settings: the shop's public facts, editable by the owner.
 *
 * The shipped `SHOWROOM` table and delivery zones stay the defaults; an owner
 * edit is stored here and takes priority. Nothing on the storefront breaks if
 * an edit is missing or invalid — the default is used instead.
 */
import { useSyncExternalStore } from 'react';
import type { DeliveryZone } from '../types';
import type { StoreSettings } from '../types/system';
import { STORAGE_KEYS, driver } from './persistence';
import { supabase } from './supabase';
import { SHOWROOM } from './showroom';
import { deliveryZones as defaultZones } from '../data/content';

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
    instagram: '',
    tiktok: '',
    x: '',
    facebook: '',
    snapchat: '',
  },
  seoTitle: 'PawNest · Rare parrot boutique in Al Hofuf, Al Ahsa',
  seoDescription: 'Health-documented rare parrots, architectural habitats and premium nutrition from the Al Hofuf oasis.',
  deliveryZones: defaultZones.map((zone) => ({ ...zone })),
  updatedAt: null,
};

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

const text = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

function mergeSettings(raw: Partial<StoreSettings> | null | undefined): StoreSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STORE_SETTINGS };
  const zones = Array.isArray(raw.deliveryZones)
    ? raw.deliveryZones
        .filter((zone) => zone && typeof zone.id === 'string' && zone.name?.en)
        .map((zone) => ({
          id: zone.id,
          name: { en: zone.name.en, ...(zone.name.ar ? { ar: zone.name.ar } : {}) },
          eta: { en: zone.eta?.en ?? '', ...(zone.eta?.ar ? { ar: zone.eta.ar } : {}) },
          fee: Number(zone.fee) || 0,
          freeOver: Number(zone.freeOver) || 0,
        }))
    : DEFAULT_STORE_SETTINGS.deliveryZones;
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
      instagram: typeof social.instagram === 'string' ? social.instagram.trim() : '',
      tiktok: typeof social.tiktok === 'string' ? social.tiktok.trim() : '',
      x: typeof social.x === 'string' ? social.x.trim() : '',
      facebook: typeof social.facebook === 'string' ? social.facebook.trim() : '',
      snapchat: typeof social.snapchat === 'string' ? social.snapchat.trim() : '',
    },
    seoTitle: text(raw.seoTitle, DEFAULT_STORE_SETTINGS.seoTitle),
    seoDescription: text(raw.seoDescription, DEFAULT_STORE_SETTINGS.seoDescription),
    deliveryZones: zones.length > 0 ? zones : DEFAULT_STORE_SETTINGS.deliveryZones,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

let cache: StoreSettings | null = null;

export function readStoreSettings(): StoreSettings {
  if (!cache) {
    cache = mergeSettings(driver.read<Partial<StoreSettings> | null>(STORAGE_KEYS.storeSettings, null));
  }
  return cache;
}

export function subscribeStoreSettings(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.storeSettings) {
      cache = null;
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

export async function saveStoreSettings(
  patch: Partial<Omit<StoreSettings, 'updatedAt'>>,
): Promise<{ ok: boolean; synced: boolean; error?: string }> {
  const updatedAt = new Date().toISOString();
  cache = mergeSettings({ ...readStoreSettings(), ...patch, updatedAt });
  driver.write(STORAGE_KEYS.storeSettings, cache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));

  if (!supabase) return { ok: true, synced: false };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) return { ok: true, synced: false, error: 'Saved on this device only — sign in to publish.' };

  const { error } = await supabase.from('store_settings').upsert(
    { id: 'global', settings_json: cache, updated_by: user.id, updated_at: updatedAt },
    { onConflict: 'id' },
  );
  if (error) return { ok: true, synced: false, error: error.message };
  return { ok: true, synced: true };
}

/** Local-only defaults when an owner wants to undo their edits. */
export function resetStoreSettingsLocal(): StoreSettings {
  cache = { ...DEFAULT_STORE_SETTINGS, updatedAt: new Date().toISOString() };
  driver.write(STORAGE_KEYS.storeSettings, cache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
  return cache;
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
    const remote = mergeSettings(data.settings_json as Partial<StoreSettings>);
    const updatedAt = typeof data.updated_at === 'string' ? data.updated_at : remote.updatedAt;
    const local = readStoreSettings();
    if (local.updatedAt && updatedAt && local.updatedAt > updatedAt) return local;
    cache = { ...remote, updatedAt };
    driver.write(STORAGE_KEYS.storeSettings, cache);
    if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
    return cache;
  } catch {
    return null;
  }
}

/** The delivery zone table the cart and the visit desk read. */
export function deliveryZonesFromSettings(settings: StoreSettings = readStoreSettings()): DeliveryZone[] {
  return settings.deliveryZones.map((zone) => ({ ...zone }));
}
