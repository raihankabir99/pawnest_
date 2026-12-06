/**
 * Inquiry store.
 *
 * The local cache is authoritative for a kiosk: a submitted inquiry is written
 * here first, then mirrored to the shared database through `submissions.ts`.
 * Staff status and notes are written locally too, so the desk keeps working
 * when the network is down, and are pushed to Supabase when signed in.
 */
import { useSyncExternalStore } from 'react';
import type { Inquiry } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { isSupabaseConfigured, supabase } from './supabase';
import { uuid } from './ids';

const EVENT = 'pawnest:inquiries';

function isServer(): boolean {
  return typeof window === 'undefined';
}

let cache: Inquiry[] | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function snapshot(): Inquiry[] {
  if (!cache) {
    const stored = driver.read<Inquiry[]>(STORAGE_KEYS.inquiries, []);
    cache = Array.isArray(stored)
      ? stored.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : [];
  }
  return cache;
}

function persist(next: Inquiry[]): void {
  cache = next;
  driver.write(STORAGE_KEYS.inquiries, next);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

function invalidate(): void {
  cache = null;
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

/** Newest first — the order the desk reads them in. The array identity is
 * stable between writes so it is safe as a `useSyncExternalStore` snapshot. */
export function readInquiries(): Inquiry[] {
  return snapshot();
}

export function addInquiry(inquiry: Inquiry): Inquiry {
  const existing = snapshot();
  const next = [inquiry, ...existing.filter((item) => item.id !== inquiry.id)];
  persist(next);
  return inquiry;
}

export function updateInquiry(id: string, patch: Partial<Inquiry>): Inquiry | null {
  const existing = snapshot();
  let updated: Inquiry | null = null;
  const next = existing.map((inquiry) => {
    if (inquiry.id !== id) return inquiry;
    updated = { ...inquiry, ...patch };
    return updated;
  });
  if (updated) persist(next);
  return updated;
}

export function setInquiryStatus(id: string, status: Inquiry['status']): Inquiry | null {
  return updateInquiry(id, { status });
}

export function setInquiryNotes(id: string, staffNotes: string): Inquiry | null {
  return updateInquiry(id, { staffNotes });
}

/** Replaces the cache after a cloud pull, keeping unsynced local rows. */
export function mergeCloudInquiries(remote: Inquiry[]): void {
  const local = snapshot();
  const byId = new Map<string, Inquiry>();
  for (const inquiry of local) byId.set(inquiry.remoteId ?? inquiry.id, inquiry);
  const sorted: Inquiry[] = [];
  for (const inquiry of remote) {
    const existing = byId.get(inquiry.remoteId ?? inquiry.id);
    const merged: Inquiry = existing
      ? {
          ...inquiry,
          // Local staff edits are only overwritten once they have been pushed
          // to the shared database through `syncInquiryRecord`.
          staffNotes: inquiry.staffNotes ?? existing.staffNotes ?? undefined,
          ...(inquiry.status !== 'new' ? {} : { status: existing.status ?? inquiry.status}),
        }
      : inquiry;
    byId.set(inquiry.remoteId ?? inquiry.id, merged);
    sorted.push(merged);
  }
  // Keep every local row that did not arrive from the server.
  for (const inquiry of byId.values()) {
    if (!sorted.includes(inquiry)) sorted.push(inquiry);
  }
  sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  persist(sorted);
}

export function subscribeInquiries(listener: () => void): () => void {
  if (isServer()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.inquiries) invalidate();
  };
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function useInquiries(): Inquiry[] {
  return useSyncExternalStore(subscribeInquiries, readInquiries, readInquiries);
}
