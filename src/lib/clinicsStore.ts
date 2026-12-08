import { useSyncExternalStore } from 'react';
import type { ClinicSpecialtyCategory, ClinicVerificationStatus, VetClinic } from '../types';
import {
  effectiveClinicStatus,
  evaluateClinicMutation,
  isClinicPubliclyVisible,
  normalizeClinicSpecialties,
  normalizeClinicStatus,
  sanitizeEvidenceReference,
} from './clinicRules.mjs';
import { hasStaffAccess } from './cloud';
import { STORAGE_KEYS, driver } from './persistence';
import { sanitizeMapsUrl } from './promotions';
import { isSupabaseConfigured, supabase } from './supabase';

const EVENT = 'pawnest:clinics';

export interface ClinicsStoreState {
  clinics: VetClinic[];
  loading: boolean;
  error: string | null;
  lastSyncedAt: string | null;
  isCloudSynced: boolean;
}

let cache: VetClinic[] | null = null;
let loading = false;
let error: string | null = null;
let lastSyncedAt: string | null = null;
let isCloudSynced = false;
let stateSnapshot: ClinicsStoreState | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function normalizeStoredClinic(raw: unknown): VetClinic | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<VetClinic> & Record<string, unknown>;
  if (typeof item.name !== 'string' || typeof item.city !== 'string' || typeof item.address !== 'string') {
    return null;
  }
  const services = Array.isArray(item.services)
    ? item.services.filter((s): s is string => typeof s === 'string')
    : [];
  const verificationStatus = normalizeClinicStatus(item.verificationStatus, Boolean(item.verified));
  const verified = verificationStatus === 'verified' && Boolean(item.verified);
  const active = verified ? Boolean(item.active) : false;

  return {
    id: typeof item.id === 'string' && item.id ? item.id : `clinic-${Date.now()}`,
    remoteId: typeof item.remoteId === 'string' ? item.remoteId : undefined,
    name: item.name,
    city: item.city,
    area: typeof item.area === 'string' && item.area.trim() ? item.area.trim() : undefined,
    address: item.address,
    phone: typeof item.phone === 'string' && item.phone.trim() ? item.phone.trim() : undefined,
    mapsUrl: sanitizeMapsUrl(typeof item.mapsUrl === 'string' ? item.mapsUrl : undefined),
    openingHours:
      typeof item.openingHours === 'string' && item.openingHours.trim()
        ? item.openingHours.trim()
        : undefined,
    specialties: normalizeClinicSpecialties(item.specialties, services),
    services,
    description:
      typeof item.description === 'string' && item.description.trim()
        ? item.description.trim()
        : undefined,
    verificationStatus,
    verified,
    verifiedAt: typeof item.verifiedAt === 'string' ? item.verifiedAt : null,
    verifiedBy: typeof item.verifiedBy === 'string' ? item.verifiedBy : null,
    verifiedByLabel: typeof item.verifiedByLabel === 'string' ? item.verifiedByLabel : null,
    identitySource: typeof item.identitySource === 'string' ? item.identitySource : undefined,
    addressSource: typeof item.addressSource === 'string' ? item.addressSource : undefined,
    contactSource: typeof item.contactSource === 'string' ? item.contactSource : undefined,
    specialtySource: typeof item.specialtySource === 'string' ? item.specialtySource : undefined,
    evidenceReference: sanitizeEvidenceReference(item.evidenceReference),
    reviewDueAt: typeof item.reviewDueAt === 'string' ? item.reviewDueAt : null,
    statusReason: typeof item.statusReason === 'string' ? item.statusReason : undefined,
    active,
    cloudSynced: Boolean(item.cloudSynced),
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
  };
}

function sortClinics(list: VetClinic[]): VetClinic[] {
  return list
    .slice()
    .sort((a, b) => Number(isClinicPubliclyVisible(b)) - Number(isClinicPubliclyVisible(a)) || a.name.localeCompare(b.name));
}

function readCachedClinics(): VetClinic[] {
  if (!cache) {
    const stored = driver.read<unknown[]>(STORAGE_KEYS.clinics, []);
    const normalized = Array.isArray(stored)
      ? stored.map(normalizeStoredClinic).filter((c): c is VetClinic => c !== null)
      : [];
    cache = sortClinics(normalized);
  }
  return cache;
}

function rebuildSnapshot(): ClinicsStoreState {
  stateSnapshot = {
    clinics: readCachedClinics(),
    loading,
    error,
    lastSyncedAt,
    isCloudSynced,
  };
  return stateSnapshot;
}

function emit(): void {
  rebuildSnapshot();
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

function persist(next: VetClinic[]): void {
  cache = sortClinics(next);
  driver.write(STORAGE_KEYS.clinics, cache);
  emit();
}

export function readClinics(): VetClinic[] {
  return readCachedClinics();
}

export function readClinicsState(): ClinicsStoreState {
  return stateSnapshot ?? rebuildSnapshot();
}

export function subscribeClinics(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.clinics) {
      cache = null;
      rebuildSnapshot();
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

export function useVetClinicsState(): ClinicsStoreState {
  return useSyncExternalStore(subscribeClinics, readClinicsState, readClinicsState);
}

function clinicFromRow(row: Record<string, unknown>): VetClinic {
  const services = Array.isArray(row.services_json)
    ? row.services_json.filter((s): s is string => typeof s === 'string')
    : [];
  const specialties = normalizeClinicSpecialties(row.specialties_json, services);
  const verificationStatus = normalizeClinicStatus(row.verification_status, Boolean(row.verified));
  const verified = verificationStatus === 'verified' && Boolean(row.verified);
  const active = verified && row.active === true;

  return {
    id: String(row.id),
    remoteId: String(row.id),
    name: String(row.name ?? ''),
    city: String(row.city ?? ''),
    area: typeof row.area === 'string' && row.area.trim() ? row.area.trim() : undefined,
    address: String(row.address ?? ''),
    phone: typeof row.phone === 'string' && row.phone.trim() ? row.phone.trim() : undefined,
    mapsUrl: sanitizeMapsUrl(typeof row.maps_url === 'string' ? row.maps_url : undefined),
    openingHours:
      typeof row.opening_hours === 'string' && row.opening_hours.trim()
        ? row.opening_hours.trim()
        : undefined,
    specialties,
    services,
    description:
      typeof row.description === 'string' && row.description.trim()
        ? row.description.trim()
        : undefined,
    verificationStatus,
    verified,
    verifiedAt: typeof row.verified_at === 'string' ? row.verified_at : null,
    verifiedBy: typeof row.verified_by === 'string' ? row.verified_by : null,
    verifiedByLabel: typeof row.verified_by_label === 'string' ? row.verified_by_label : null,
    identitySource: typeof row.identity_source === 'string' ? row.identity_source : undefined,
    addressSource: typeof row.address_source === 'string' ? row.address_source : undefined,
    contactSource: typeof row.contact_source === 'string' ? row.contact_source : undefined,
    specialtySource: typeof row.specialty_source === 'string' ? row.specialty_source : undefined,
    evidenceReference: sanitizeEvidenceReference(row.evidence_reference),
    reviewDueAt: typeof row.review_due_at === 'string' ? row.review_due_at : null,
    statusReason: typeof row.status_reason === 'string' ? row.status_reason : undefined,
    active,
    cloudSynced: true,
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  };
}

export async function pullVetClinics(includeInactive = false): Promise<VetClinic[] | null> {
  if (!supabase) {
    loading = false;
    error = null;
    isCloudSynced = false;
    emit();
    return null;
  }

  loading = true;
  error = null;
  emit();

  if (includeInactive) {
    const staffOk = await hasStaffAccess();
    if (!staffOk) {
      loading = false;
      error = 'Authenticated staff session required to fetch unverified clinics.';
      isCloudSynced = false;
      emit();
      return null;
    }
    const { data, error: fetchError } = await supabase
      .from('vet_clinics')
      .select('*')
      .order('verified', { ascending: false })
      .order('name', { ascending: true })
      .limit(200);

    loading = false;
    if (fetchError || !data) {
      error = fetchError?.message || 'Could not load veterinary directory from Supabase.';
      isCloudSynced = false;
      emit();
      return null;
    }
    const remote = (data as Array<Record<string, unknown>>).map(clinicFromRow);
    lastSyncedAt = new Date().toISOString();
    isCloudSynced = true;
    persist(remote);
    return remote;
  }

  // Public read MUST require active = true AND verified = true AND verification_status = 'verified'.
  let result = await supabase
    .from('vet_clinics')
    .select('*')
    .eq('active', true)
    .eq('verified', true)
    .eq('verification_status', 'verified')
    .order('name', { ascending: true })
    .limit(200);

  // Backward-compatible fallback if migration hasn't added verification_status column yet:
  // still enforces active = true AND verified = true and filters client-side.
  if (result.error && /verification_status/i.test(result.error.message)) {
    result = await supabase
      .from('vet_clinics')
      .select('*')
      .eq('active', true)
      .eq('verified', true)
      .order('name', { ascending: true })
      .limit(200);
  }

  loading = false;
  if (result.error || !result.data) {
    error = result.error?.message || 'Could not load verified veterinary clinics.';
    isCloudSynced = false;
    emit();
    return null;
  }

  const remote = (result.data as Array<Record<string, unknown>>)
    .map(clinicFromRow)
    .filter((clinic) => isClinicPubliclyVisible(clinic));
  lastSyncedAt = new Date().toISOString();
  isCloudSynced = true;
  // Preserve unverified local drafts when in non-cloud admin? Never expose them publicly because VetClinics uses filterPublicClinics,
  // and updating cache with remote verified clinics keeps the directory honest.
  const localDrafts = readCachedClinics().filter((c) => !c.cloudSynced && !isClinicPubliclyVisible(c));
  persist([...remote, ...localDrafts]);
  return remote;
}

export interface VetClinicInput {
  id?: string;
  name: string;
  city: string;
  area?: string;
  address: string;
  phone?: string;
  mapsUrl?: string;
  openingHours?: string;
  specialties: ClinicSpecialtyCategory[];
  services: string[];
  description?: string;
  verificationStatus: ClinicVerificationStatus;
  identitySource?: string;
  addressSource?: string;
  contactSource?: string;
  specialtySource?: string;
  evidenceReference?: string;
  reviewDueAt?: string | null;
  statusReason?: string;
  active: boolean;
}

export interface ClinicMutationResult {
  ok: boolean;
  clinic?: VetClinic;
  synced: boolean;
  localOnly: boolean;
  error?: string;
  missingFields?: string[];
}

export async function saveVetClinic(input: VetClinicInput): Promise<ClinicMutationResult> {
  const existing = input.id ? readCachedClinics().find((c) => c.id === input.id) : undefined;
  const now = new Date().toISOString();

  let staffOk = false;
  let staffUserId: string | null = null;
  let staffEmail: string | null = null;

  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if (user) {
      staffOk = await hasStaffAccess();
      if (staffOk) {
        staffUserId = user.id;
        staffEmail = user.email ?? null;
      }
    }
  }

  const evaluation = evaluateClinicMutation({
    existing,
    input,
    isCloudConfigured: isSupabaseConfigured,
    hasStaffSession: staffOk,
    staffUserId,
    staffEmail,
    nowIso: now,
  });

  if (!evaluation.allowed) {
    const msg =
      evaluation.reason === 'unauthorized'
        ? 'Authorized Supabase staff sign-in is required to approve, publish, reject, suspend, or sync clinic records.'
        : 'Verification evidence or status reason is incomplete.';
    return {
      ok: false,
      synced: false,
      localOnly: false,
      error: msg,
      missingFields: evaluation.missingFields,
    };
  }

  const normalized = evaluation.record;
  const draftClinic: VetClinic = {
    id: existing?.id ?? `clinic-${Date.now()}`,
    remoteId: existing?.remoteId,
    ...normalized,
    cloudSynced: false,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  // Offline / unconfigured preview: only pending unpublished drafts reach here (approved/published is blocked above).
  if (!supabase) {
    persist([draftClinic, ...readCachedClinics().filter((c) => c.id !== draftClinic.id)]);
    return {
      ok: true,
      clinic: draftClinic,
      synced: false,
      localOnly: true,
    };
  }

  const payload = {
    name: draftClinic.name,
    city: draftClinic.city,
    area: draftClinic.area ?? null,
    address: draftClinic.address,
    phone: draftClinic.phone ?? null,
    maps_url: draftClinic.mapsUrl ?? null,
    opening_hours: draftClinic.openingHours ?? null,
    specialties_json: draftClinic.specialties,
    services_json: draftClinic.services,
    description: draftClinic.description ?? null,
    verification_status: draftClinic.verificationStatus,
    verified: draftClinic.verified,
    verified_at: draftClinic.verifiedAt ?? null,
    verified_by: draftClinic.verifiedBy ?? null,
    verified_by_label: draftClinic.verifiedByLabel ?? null,
    identity_source: draftClinic.identitySource ?? null,
    address_source: draftClinic.addressSource ?? null,
    contact_source: draftClinic.contactSource ?? null,
    specialty_source: draftClinic.specialtySource ?? null,
    evidence_reference: draftClinic.evidenceReference ?? null,
    review_due_at: draftClinic.reviewDueAt ?? null,
    status_reason: draftClinic.statusReason ?? null,
    active: draftClinic.active,
  };

  if (draftClinic.remoteId) {
    const { data, error: updateError } = await supabase
      .from('vet_clinics')
      .update(payload)
      .eq('id', draftClinic.remoteId)
      .select('*')
      .single();

    if (updateError || !data) {
      return {
        ok: false,
        synced: false,
        localOnly: false,
        error: updateError?.message || 'Supabase update failed — changes were not applied.',
      };
    }
    const syncedClinic = clinicFromRow(data as Record<string, unknown>);
    lastSyncedAt = new Date().toISOString();
    isCloudSynced = true;
    persist([syncedClinic, ...readCachedClinics().filter((c) => c.id !== draftClinic.id && c.id !== syncedClinic.id)]);
    return {
      ok: true,
      clinic: syncedClinic,
      synced: true,
      localOnly: false,
    };
  }

  const { data, error: insertError } = await supabase
    .from('vet_clinics')
    .insert(payload)
    .select('*')
    .single();

  if (insertError || !data) {
    return {
      ok: false,
      synced: false,
      localOnly: false,
      error: insertError?.message || 'Supabase insert failed — clinic was not saved.',
    };
  }

  const insertedClinic = clinicFromRow(data as Record<string, unknown>);
  lastSyncedAt = new Date().toISOString();
  isCloudSynced = true;
  persist([insertedClinic, ...readCachedClinics().filter((c) => c.id !== draftClinic.id && c.id !== insertedClinic.id)]);
  return {
    ok: true,
    clinic: insertedClinic,
    synced: true,
    localOnly: false,
  };
}

export async function transitionClinicLifecycle(
  id: string,
  nextStatus: ClinicVerificationStatus,
  overrides: {
    active?: boolean;
    statusReason?: string;
    reviewDueAt?: string | null;
  } = {},
): Promise<ClinicMutationResult> {
  const target = readCachedClinics().find((c) => c.id === id);
  if (!target) {
    return {
      ok: false,
      synced: false,
      localOnly: false,
      error: 'Clinic record not found.',
    };
  }

  const currentStatus = effectiveClinicStatus(target);
  const nextActive =
    nextStatus === 'verified'
      ? overrides.active ?? (currentStatus === 'verified' ? target.active : true)
      : false;

  return saveVetClinic({
    id: target.id,
    name: target.name,
    city: target.city,
    area: target.area,
    address: target.address,
    phone: target.phone,
    mapsUrl: target.mapsUrl,
    openingHours: target.openingHours,
    specialties: target.specialties,
    services: target.services,
    description: target.description,
    verificationStatus: nextStatus,
    identitySource: target.identitySource,
    addressSource: target.addressSource,
    contactSource: target.contactSource,
    specialtySource: target.specialtySource,
    evidenceReference: target.evidenceReference,
    reviewDueAt: overrides.reviewDueAt !== undefined ? overrides.reviewDueAt : target.reviewDueAt,
    statusReason: overrides.statusReason !== undefined ? overrides.statusReason : target.statusReason,
    active: nextActive,
  });
}

export async function deleteVetClinic(
  id: string,
): Promise<{ ok: boolean; synced: boolean; error?: string }> {
  const target = readCachedClinics().find((c) => c.id === id);
  if (!target) {
    return { ok: false, synced: false, error: 'Clinic record not found.' };
  }

  if (isSupabaseConfigured) {
    const staffOk = await hasStaffAccess();
    if (!staffOk) {
      return {
        ok: false,
        synced: false,
        error: 'Authorized Supabase staff sign-in is required to delete clinics.',
      };
    }
    if (target.remoteId && supabase) {
      const { error: deleteError } = await supabase
        .from('vet_clinics')
        .delete()
        .eq('id', target.remoteId);
      if (deleteError) {
        return {
          ok: false,
          synced: false,
          error: deleteError.message,
        };
      }
    }
    persist(readCachedClinics().filter((c) => c.id !== id));
    return { ok: true, synced: Boolean(target.remoteId) };
  }

  // In non-cloud local mode, allow deleting only local pending unpublished drafts.
  if (target.verified || target.active) {
    return {
      ok: false,
      synced: false,
      error: 'Published or verified records require authorized staff cloud access.',
    };
  }
  persist(readCachedClinics().filter((c) => c.id !== id));
  return { ok: true, synced: false };
}
