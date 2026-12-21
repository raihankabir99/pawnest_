/**
 * Shown state of a draft's cloud save.
 *
 * `pending` until the attempt resolves, `synced` only after Supabase returned
 * the authoritative saved row, `uncertain` when the attempt timed out or lost
 * its answer (the server may have saved it), and `failed` when the server
 * definitely refused the save.
 */
import { useSyncExternalStore } from 'react';

export type OrderSyncState = 'pending' | 'synced' | 'failed' | 'uncertain';

export interface OrderSyncEntry {
  state: OrderSyncState;
  /** Machine-readable reason when `state` is `failed` or `uncertain`. */
  error?: string;
  /** The reference the draft is being saved under now. */
  reference?: string;
  /** Set once the first reference was refused and the draft took a new one. */
  renumberedFrom?: string;
}

const entries = new Map<string, OrderSyncEntry>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function put(reference: string, entry: OrderSyncEntry): void {
  if (!reference) return;
  entries.set(reference, entry);
  emit();
}

export const orderSyncPending = (reference: string, renumberedFrom?: string): void =>
  put(reference, { state: 'pending', reference, ...(renumberedFrom ? { renumberedFrom } : {}) });

export const orderSyncSynced = (reference: string, renumberedFrom?: string): void =>
  put(reference, { state: 'synced', reference, ...(renumberedFrom ? { renumberedFrom } : {}) });

export const orderSyncFailed = (reference: string, error = 'unknown', renumberedFrom?: string): void =>
  put(reference, { state: 'failed', reference, error, ...(renumberedFrom ? { renumberedFrom } : {}) });

export const orderSyncUncertain = (reference: string, error = 'timeout', renumberedFrom?: string): void =>
  put(reference, { state: 'uncertain', reference, error, ...(renumberedFrom ? { renumberedFrom } : {}) });

export function getOrderSync(reference: string | null | undefined): OrderSyncEntry | null {
  if (!reference) return null;
  return entries.get(reference) ?? null;
}

export function subscribeOrderSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The save state of one draft, or `null` when no cloud attempt was made. */
export function useOrderSync(reference: string | null): OrderSyncEntry | null {
  return useSyncExternalStore(
    subscribeOrderSync,
    () => getOrderSync(reference),
    () => null,
  );
}
