/**
 * Activity log — who did what, when.
 *
 * Append-only by design: the local list is a rolling window kept for the desk,
 * and each entry is also inserted into `activity_log` when a staff session
 * exists. Nothing here edits or deletes an entry. The database grants read to
 * the owner and insert to both roles, and has no update/delete policy.
 */
import { useSyncExternalStore } from 'react';
import type { ActivityEntry } from '../types/system';
import { STORAGE_KEYS, driver } from './persistence';
import { supabase } from './supabase';
import { uuid } from './ids';

const EVENT = 'pawnest:activity-log';
const LIMIT = 500;

type Row = Record<string, unknown>;

let cache: ActivityEntry[] | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function readActivity(): ActivityEntry[] {
  if (!cache) {
    const stored = driver.read<ActivityEntry[]>(STORAGE_KEYS.activityLog, []);
    cache = Array.isArray(stored)
      ? stored.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : [];
  }
  return cache;
}

export function subscribeActivity(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.activityLog) {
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

export function useActivity(): ActivityEntry[] {
  return useSyncExternalStore(subscribeActivity, readActivity, readActivity);
}

function activityFromRow(row: Row): ActivityEntry {
  return {
    id: String(row.id ?? ''),
    actorId: String(row.actor_id ?? ''),
    actorLabel: String(row.actor_label ?? ''),
    action: String(row.action ?? ''),
    targetType: String(row.target_type ?? ''),
    targetId: String(row.target_id ?? ''),
    detail: String(row.detail ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

export interface ActivityInput {
  action: string;
  targetType?: string;
  targetId?: string;
  detail?: string;
  actorLabel?: string;
  actorId?: string;
}

/**
 * Records one action. Always saves locally; mirrors to the shared table when a
 * signed-in session exists. Returns whether the shared write succeeded — the
 * caller must not claim an audit row exists when it does not.
 */
export async function recordActivity(input: ActivityInput): Promise<{ local: boolean; synced: boolean }> {
  if (!input.action.trim()) return { local: false, synced: false };
  const entry: ActivityEntry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actorId: input.actorId ?? '',
    actorLabel: input.actorLabel ?? 'desk',
    action: input.action.trim().slice(0, 80),
    targetType: (input.targetType ?? '').slice(0, 40),
    targetId: (input.targetId ?? '').slice(0, 120),
    detail: (input.detail ?? '').slice(0, 500),
    createdAt: new Date().toISOString(),
  };
  cache = [entry, ...readActivity()].slice(0, LIMIT);
  driver.write(STORAGE_KEYS.activityLog, cache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));

  if (!supabase) return { local: true, synced: false };
  try {
    const { data } = await supabase.auth.getSession();
    const user = data?.session?.user;
    if (!user) return { local: true, synced: false };
    const { error } = await supabase.from('activity_log').insert({
      actor_id: user.id,
      actor_label: entry.actorLabel || user.email || 'staff',
      action: entry.action,
      target_type: entry.targetType,
      target_id: entry.targetId,
      detail: entry.detail,
    });
    return { local: true, synced: !error };
  } catch {
    return { local: true, synced: false };
  }
}

export async function pullActivity(): Promise<ActivityEntry[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('activity_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (error || !data) return null;
    const remote = (data as Row[]).map(activityFromRow);
    const byId = new Map<string, ActivityEntry>();
    for (const entry of remote) byId.set(entry.id, entry);
    for (const entry of readActivity()) byId.set(entry.id, entry);
    cache = [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, LIMIT);
    driver.write(STORAGE_KEYS.activityLog, cache);
    if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
    return remote;
  } catch {
    return null;
  }
}
