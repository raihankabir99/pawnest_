/**
 * Shown state of a draft's cloud save.
 *
 * The draft is always written to this device first, so the cart can show a
 * reference at once. This module records what the shared database really said:
 * `pending` until the attempt resolves, `synced` only after Supabase accepted
 * the row, and `failed` with a reason when it did not.
 *
 * When the database refuses a reference that another order already holds, the
 * draft keeps its identity but takes the next number. The entry then carries
 * the number now in use (`reference`) and the number it replaced
 * (`renumberedFrom`), so the cart can show the usable reference and say that
 * the message must be sent again.
 *
 * The records live in memory for the handoff that made them. Nothing here is
 * written into the order, so a reload never shows a stale "saved" claim.
 */
import { useSyncExternalStore } from 'react';

export type OrderSyncState = 'pending' | 'synced' | 'failed';

export interface OrderSyncEntry {
  state: OrderSyncState;
  /** Machine-readable reason when `state` is `failed`, e.g. `reference_taken`. */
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
