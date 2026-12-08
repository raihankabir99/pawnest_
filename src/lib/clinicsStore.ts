import { useSyncExternalStore } from 'react';
import type { VetClinic } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { sanitizeMapsUrl } from './promotions';
import { supabase } from './supabase';

const EVENT = 'pawnest:clinics';

let cache: VetClinic[] | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function snapshot(): VetClinic[] {
  if (!cache) {
    const stored = driver.read<VetClinic[]>(STORAGE_KEYS.clinics, []);
    cache = Array.isArray(stored)
      ? stored.slice().sort((a, b) => Number(b.verified) - Number(a.verified) || a.name.localeCompare(b.name))
      : [];
  }
  return cache;
}

function persist(next: VetClinic[]): void {
  cache = next
    .slice()
    .sort((a, b) => Number(b.verified) - Number(a.verified) || a.name.localeCompare(b.name));
  driver.write(STORAGE_KEYS.clinics, cache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

export function readClinics(): VetClinic[] {
  return snapshot();
}

export function subscribeClinics(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.clinics) {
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

export function useVetClinics(): VetClinic[] {
  return useSyncExternalStore(subscribeClinics, readClinics, readClinics);
}

function clinicFromRow(row: Record<string, unknown>): VetClinic {
  const services = Array.isArray(row.services_json)
    ? row.services_json.filter((s): s is string => typeof s === 'string')
    : [];
  return {
    id: String(row.id),
    remoteId: String(row.id),
    name: String(row.name ?? ''),
    city: String(row.city ?? ''),
    address: String(row.address ?? ''),
    phone: typeof row.phone === 'string' ? row.phone : undefined,
    mapsUrl: sanitizeMapsUrl(typeof row.maps_url === 'string' ? row.maps_url : undefined),
    openingHours: typeof row.opening_hours === 'string' ? row.opening_hours : undefined,
    services,
    description: typeof row.description === 'string' ? row.description : undefined,
    verified: Boolean(row.verified),
    verifiedAt: typeof row.verified_at === 'string' ? row.verified_at : null,
    active: row.active !== false,
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

export async function pullVetClinics(includeInactive = false): Promise<VetClinic[] | null> {
  if (!supabase) return null;
  const query = supabase
    .from('vet_clinics')
    .select('*')
    .order('verified', { ascending: false })
    .order('name', { ascending: true })
    .limit(200);

  const { data, error } = includeInactive ? await query : await query.eq('active', true);
  if (error || !data) return null;

  const remote = (data as Array<Record<string, unknown>>).map(clinicFromRow);
  persist(remote);
  return remote;
}

export interface VetClinicInput {
  id?: string;
  name: string;
  city: string;
  address: string;
  phone?: string;
  mapsUrl?: string;
  openingHours?: string;
  services: string[];
  description?: string;
  verified: boolean;
  active: boolean;
}

export async function saveVetClinic(
  input: VetClinicInput,
): Promise<{ clinic: VetClinic; synced: boolean; error?: string }> {
  const existing = input.id ? snapshot().find((c) => c.id === input.id) : undefined;
  const now = new Date().toISOString();
  const safeMaps = sanitizeMapsUrl(input.mapsUrl);
  const verifiedAt = input.verified
    ? existing?.verifiedAt ?? now
    : null;

  const clinic: VetClinic = {
    id: existing?.id ?? `clinic-${Date.now()}`,
    remoteId: existing?.remoteId,
    name: input.name.trim(),
    city: input.city.trim(),
    address: input.address.trim(),
    phone: input.phone?.trim() || undefined,
    mapsUrl: safeMaps,
    openingHours: input.openingHours?.trim() || undefined,
    services: input.services.map((s) => s.trim()).filter(Boolean),
    description: input.description?.trim() || undefined,
    verified: Boolean(input.verified),
    verifiedAt,
    active: Boolean(input.active),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  persist([clinic, ...snapshot().filter((c) => c.id !== clinic.id)]);

  if (!supabase) return { clinic, synced: false };

  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) {
    return {
      clinic,
      synced: false,
      error: 'Saved locally only — sign in with a Supabase staff account to sync clinics.',
    };
  }

  const payload = {
    name: clinic.name,
    city: clinic.city,
    address: clinic.address,
    phone: clinic.phone ?? null,
    maps_url: clinic.mapsUrl ?? null,
    opening_hours: clinic.openingHours ?? null,
    services_json: clinic.services,
    description: clinic.description ?? null,
    verified: clinic.verified,
    verified_at: clinic.verifiedAt,
    verified_by: clinic.verified ? user.id : null,
    active: clinic.active,
  };

  if (clinic.remoteId) {
    const { error } = await supabase.from('vet_clinics').update(payload).eq('id', clinic.remoteId);
    if (error) return { clinic, synced: false, error: error.message };
    return { clinic, synced: true };
  }

  const { data, error } = await supabase
    .from('vet_clinics')
    .insert(payload)
    .select('id')
    .single();
  if (error || !data) {
    return { clinic, synced: false, error: error?.message };
  }
  const updatedClinic = { ...clinic, remoteId: String(data.id) };
  persist([updatedClinic, ...snapshot().filter((c) => c.id !== clinic.id)]);
  return { clinic: updatedClinic, synced: true };
}

export async function toggleClinicVerified(id: string): Promise<boolean> {
  const target = snapshot().find((c) => c.id === id);
  if (!target) return false;
  const result = await saveVetClinic({
    id: target.id,
    name: target.name,
    city: target.city,
    address: target.address,
    phone: target.phone,
    mapsUrl: target.mapsUrl,
    openingHours: target.openingHours,
    services: target.services,
    description: target.description,
    verified: !target.verified,
    active: target.active,
  });
  return result.synced;
}

export async function deleteVetClinic(id: string): Promise<boolean> {
  const target = snapshot().find((c) => c.id === id);
  persist(snapshot().filter((c) => c.id !== id));
  if (!supabase || !target?.remoteId) return false;
  const { error } = await supabase.from('vet_clinics').delete().eq('id', target.remoteId);
  return !error;
}
