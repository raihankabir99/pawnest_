/**
 * Client-side Legal Policies CMS store with Supabase sync & strict draft isolation.
 *
 * Public visitors:
 *   - `usePublishedLegalPolicies()` / `usePublishedLegalPolicy(slug)` ONLY ever
 *     return policies that pass `isPubliclyVisible(policy)` (published,
 *     version >= 1, complete EN/AR content, zero unresolved placeholders).
 *   - Demo drafts are NEVER returned to public storefront views.
 *
 * Owner/Admin (`public.is_admin()`):
 *   - May edit and save incomplete drafts, preview, publish (via atomic
 *     `legal_policy_publish` RPC when Supabase is connected), inspect immutable
 *     revisions, and restore previous versions (via `legal_policy_restore` RPC).
 */
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { STORAGE_KEYS, driver } from './persistence';
import {
  applyRestoreRevision,
  buildDemoLegalPolicies,
  createRevisionSnapshot,
  isLegalSlug,
  isPubliclyVisible,
  validateForPublish,
  type LegalPolicyRecord,
  type LegalPolicyRevision,
  type LegalSlug,
} from './legalPolicies.mjs';

const POLICIES_EVENT = 'pawnest:legal-policies-change';
const REVISIONS_EVENT = 'pawnest:legal-revisions-change';

type Row = Record<string, unknown>;

const isBrowser = () => typeof window !== 'undefined';
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function policyFromRow(row: Row): LegalPolicyRecord | null {
  const slug = str(row.slug);
  if (!isLegalSlug(slug)) return null;
  return {
    id: str(row.id) || `legal-${slug}`,
    slug,
    title: { en: str(row.title_en), ar: str(row.title_ar) },
    content: { en: str(row.content_en), ar: str(row.content_ar) },
    status: row.status === 'published' ? 'published' : 'draft',
    publishedVersion: num(row.published_version, 0),
    publishedAt: typeof row.published_at === 'string' ? row.published_at : null,
    updatedAt: str(row.updated_at) || new Date().toISOString(),
    updatedByLabel: str(row.updated_by_label),
  };
}

function revisionFromRow(row: Row, slugFallback: LegalSlug): LegalPolicyRevision {
  const rawSlug = str(row.slug);
  return {
    id: str(row.id),
    policyId: str(row.policy_id),
    slug: isLegalSlug(rawSlug) ? rawSlug : slugFallback,
    version: Math.max(1, num(row.version, 1)),
    title: { en: str(row.title_en), ar: str(row.title_ar) },
    content: { en: str(row.content_en), ar: str(row.content_ar) },
    action: row.action === 'restored' ? 'restored' : 'published',
    actorLabel: str(row.actor_label),
    createdAt: str(row.created_at) || new Date().toISOString(),
  };
}

let policiesCache: LegalPolicyRecord[] | null = null;
let revisionsCache: LegalPolicyRevision[] | null = null;

function ensurePoliciesLoaded(): LegalPolicyRecord[] {
  if (!policiesCache) {
    const stored = driver.read<LegalPolicyRecord[]>(STORAGE_KEYS.legalPolicies, []);
    if (Array.isArray(stored) && stored.length > 0) {
      policiesCache = stored.filter((item): item is LegalPolicyRecord => Boolean(item && isLegalSlug(item.slug)));
    } else {
      policiesCache = buildDemoLegalPolicies();
    }
  }
  return policiesCache;
}

function ensureRevisionsLoaded(): LegalPolicyRevision[] {
  if (!revisionsCache) {
    const stored = driver.read<LegalPolicyRevision[]>(STORAGE_KEYS.legalRevisions, []);
    revisionsCache = Array.isArray(stored) ? stored : [];
  }
  return revisionsCache;
}

function persistPolicies(next: LegalPolicyRecord[]): void {
  policiesCache = next;
  driver.write(STORAGE_KEYS.legalPolicies, next);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(POLICIES_EVENT));
}

function persistRevisions(next: LegalPolicyRevision[]): void {
  revisionsCache = next;
  driver.write(STORAGE_KEYS.legalRevisions, next);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(REVISIONS_EVENT));
}

function subscribePolicies(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEYS.legalPolicies) {
      policiesCache = null;
      listener();
    }
  };
  window.addEventListener(POLICIES_EVENT, handler);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(POLICIES_EVENT, handler);
    window.removeEventListener('storage', onStorage);
  };
}

function subscribeRevisions(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEYS.legalRevisions) {
      revisionsCache = null;
      listener();
    }
  };
  window.addEventListener(REVISIONS_EVENT, handler);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(REVISIONS_EVENT, handler);
    window.removeEventListener('storage', onStorage);
  };
}

/** Admin hook — returns all 5 policies including drafts. */
export function useAdminLegalPolicies(): LegalPolicyRecord[] {
  return useSyncExternalStore(subscribePolicies, ensurePoliciesLoaded, ensurePoliciesLoaded);
}

/** Admin hook — returns immutable revision history. */
export function useLegalRevisions(): LegalPolicyRevision[] {
  return useSyncExternalStore(subscribeRevisions, ensureRevisionsLoaded, ensureRevisionsLoaded);
}

/**
 * Public storefront selector — STRICTLY filters out drafts, unversioned rows,
 * incomplete records, and any text containing unresolved demo placeholders.
 */
export function readPublishedLegalPolicies(): LegalPolicyRecord[] {
  return ensurePoliciesLoaded().filter((policy) => isPubliclyVisible(policy));
}

export function usePublishedLegalPolicies(): LegalPolicyRecord[] {
  const all = useAdminLegalPolicies();
  return all.filter((policy) => isPubliclyVisible(policy));
}

export function usePublishedLegalPolicy(slug: LegalSlug): LegalPolicyRecord | null {
  const published = usePublishedLegalPolicies();
  return published.find((p) => p.slug === slug) ?? null;
}

/* ------------------------------------------------------------------ *
 * Supabase sync helpers (gracefully fall back to local demo mode)     *
 * ------------------------------------------------------------------ */

export async function pullPublishedLegalPolicies(): Promise<void> {
  if (!supabase) return;
  try {
    const { data, error } = await supabase
      .from('legal_policies')
      .select('id, slug, title_en, title_ar, content_en, content_ar, status, published_version, published_at, updated_at, updated_by_label')
      .eq('status', 'published')
      .limit(10);
    if (error || !data) return;
    const remotePublished = (data as Row[])
      .map(policyFromRow)
      .filter((item): item is LegalPolicyRecord => item !== null && isPubliclyVisible(item));
    const current = ensurePoliciesLoaded();
    const bySlug = new Map<LegalSlug, LegalPolicyRecord>();
    for (const p of current) bySlug.set(p.slug, p);
    for (const p of remotePublished) bySlug.set(p.slug, p);
    persistPolicies(Array.from(bySlug.values()));
  } catch {
    /* keep existing cache; never expose drafts */
  }
}

export async function pullAdminLegalPolicies(): Promise<LegalPolicyRecord[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('legal_policies')
      .select('*')
      .order('slug', { ascending: true })
      .limit(20);
    if (error || !data) return null;
    const rows = (data as Row[])
      .map(policyFromRow)
      .filter((item): item is LegalPolicyRecord => item !== null);
    if (rows.length > 0) persistPolicies(rows);
    return ensurePoliciesLoaded();
  } catch {
    return null;
  }
}

export async function pullPolicyRevisions(policyId: string, slug: LegalSlug): Promise<LegalPolicyRevision[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('legal_policy_revisions')
      .select('*')
      .eq('policy_id', policyId)
      .order('version', { ascending: false })
      .limit(50);
    if (error || !data) return null;
    const fetched = (data as Row[]).map((row) => revisionFromRow(row, slug));
    const others = ensureRevisionsLoaded().filter((r) => r.policyId !== policyId);
    persistRevisions([...fetched, ...others]);
    return fetched;
  } catch {
    return null;
  }
}

export type SaveResult = { ok: boolean; synced: boolean; error?: string };

/** Save an incomplete or complete draft (never exposes draft publicly). */
export async function saveLegalDraft(
  draft: LegalPolicyRecord,
  actorLabel = 'Owner (local demo)',
): Promise<SaveResult> {
  const now = new Date().toISOString();
  const next: LegalPolicyRecord = {
    ...draft,
    status: 'draft',
    updatedAt: now,
    updatedByLabel: actorLabel,
  };
  const current = ensurePoliciesLoaded();
  const replaced = current.some((p) => p.slug === next.slug)
    ? current.map((p) => (p.slug === next.slug ? next : p))
    : [...current, next];
  persistPolicies(replaced);

  if (!supabase) return { ok: true, synced: false };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) return { ok: true, synced: false, error: 'Saved on this device only — sign in as owner to sync.' };

  const { error } = await supabase.from('legal_policies').upsert(
    {
      slug: next.slug,
      title_en: next.title.en,
      title_ar: next.title.ar,
      content_en: next.content.en,
      content_ar: next.content.ar,
      status: 'draft',
      updated_at: now,
      updated_by: user.id,
      updated_by_label: actorLabel.slice(0, 120),
    },
    { onConflict: 'slug' },
  );
  if (error) return { ok: true, synced: false, error: error.message };
  return { ok: true, synced: true };
}

/** Publish a validated policy atomically and append an immutable revision. */
export async function publishLegalPolicy(
  policy: LegalPolicyRecord,
  actorLabel = 'Owner',
): Promise<SaveResult & { policy?: LegalPolicyRecord }> {
  const check = validateForPublish(policy);
  if (!check.ok) {
    return {
      ok: false,
      synced: false,
      error: check.placeholders.length > 0
        ? `Resolve demo placeholders before publishing: ${check.placeholders.slice(0, 3).join(', ')}`
        : 'Complete English and Arabic titles and content before publishing.',
    };
  }

  const now = new Date().toISOString();
  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) {
      return { ok: false, synced: false, error: 'Sign in as the store owner to publish.' };
    }
    const { data, error } = await supabase.rpc('legal_policy_publish', {
      p_slug: policy.slug,
      p_title_en: policy.title.en.trim(),
      p_title_ar: policy.title.ar.trim(),
      p_content_en: policy.content.en,
      p_content_ar: policy.content.ar,
      p_actor_label: actorLabel,
    });
    if (error || !data) {
      return { ok: false, synced: false, error: error?.message ?? 'Publish failed.' };
    }
    const published = policyFromRow(data as Row);
    if (published) {
      persistPolicies(ensurePoliciesLoaded().map((p) => (p.slug === published.slug ? published : p)));
      void pullPolicyRevisions(published.id, published.slug);
      return { ok: true, synced: true, policy: published };
    }
    return { ok: true, synced: true };
  }

  // Local demo mode (when Supabase env vars are absent).
  const revisions = ensureRevisionsLoaded();
  const rev = createRevisionSnapshot(policy, revisions, { action: 'published', actorLabel, now });
  const nextPolicy: LegalPolicyRecord = {
    ...policy,
    title: { en: policy.title.en.trim(), ar: policy.title.ar.trim() },
    status: 'published',
    publishedVersion: rev.version,
    publishedAt: now,
    updatedAt: now,
    updatedByLabel: actorLabel,
  };
  persistRevisions([rev, ...revisions]);
  persistPolicies(ensurePoliciesLoaded().map((p) => (p.slug === nextPolicy.slug ? nextPolicy : p)));
  return { ok: true, synced: false, policy: nextPolicy };
}

/** Restore a previous immutable revision by appending a new `restored` version. */
export async function restoreLegalRevision(
  policy: LegalPolicyRecord,
  revision: LegalPolicyRevision,
  actorLabel = 'Owner',
): Promise<SaveResult & { policy?: LegalPolicyRecord }> {
  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session?.user) {
      return { ok: false, synced: false, error: 'Sign in as the store owner to restore.' };
    }
    const { data, error } = await supabase.rpc('legal_policy_restore', {
      p_policy_id: policy.id,
      p_revision_id: revision.id,
      p_actor_label: actorLabel,
    });
    if (error || !data) {
      return { ok: false, synced: false, error: error?.message ?? 'Restore failed.' };
    }
    const restored = policyFromRow(data as Row);
    if (restored) {
      persistPolicies(ensurePoliciesLoaded().map((p) => (p.slug === restored.slug ? restored : p)));
      void pullPolicyRevisions(restored.id, restored.slug);
      return { ok: true, synced: true, policy: restored };
    }
    return { ok: true, synced: true };
  }

  const revisions = ensureRevisionsLoaded();
  const applied = applyRestoreRevision(policy, revision, revisions, { actorLabel });
  if (!applied.ok) {
    return { ok: false, synced: false, error: 'This revision cannot be restored because it is incomplete or contains placeholders.' };
  }
  persistRevisions([applied.revision, ...revisions]);
  persistPolicies(ensurePoliciesLoaded().map((p) => (p.slug === applied.policy.slug ? applied.policy : p)));
  return { ok: true, synced: false, policy: applied.policy };
}
