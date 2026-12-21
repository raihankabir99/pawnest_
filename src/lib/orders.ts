/**
 * WhatsApp order drafts.
 *
 * A handoff is an order intent, not a payment: the shop records the bag, the
 * customer's name and phone, and a reference the showroom can quote. New
 * references use the PawNest `PN-YY-0001` format; drafts saved before the
 * rename (`BL-YY-0001`) stay readable and quotable forever.
 */
import { useSyncExternalStore } from 'react';
import type {
  Bilingual,
  CartBundleLine,
  CartLine,
  FulfilmentMethod,
  OrderDeliveryDetails,
  OrderPickupDetails,
  OrderStatus,
  PaymentStatus,
  StoredOrder,
} from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { mergeOrderRecords } from './orderReadback.mjs';
import { authoritativeOrderFromRow } from './orderReadback.mjs';
import {
  normalisePhone,
  orderStatusPatch,
  paymentPatch,
  nextOrderReference as nextReference,
} from './orderWorkflow.mjs';
import {
  reconcileOrderDraft,
  submitOrderDraft,
  type SubmissionResult,
} from './submissions';
import {
  orderSyncFailed,
  orderSyncPending,
  orderSyncSynced,
  orderSyncUncertain,
} from './orderSync';
import { track } from './analytics';
import { ensureDatabaseId, ensureGuestAccessToken, generateGuestAccessToken } from './orderIdentity.mjs';
import { uuid } from './ids';
import { hasPromoReservation, repointPromoReservation } from './promoCodes';
import { syncDraftWithRetries } from './draftSync.mjs';

const EVENT = 'pawnest:orders';

export const ORDER_PREFIX = 'PN';
export const LEGACY_ORDER_PREFIX = 'BL';
const ORDER_REFERENCE = /^(?:PN|BL)-\d{2}-\d{4}$/i;

let cache: StoredOrder[] | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function snapshot(): StoredOrder[] {
  if (!cache) {
    const stored = driver.read<StoredOrder[]>(STORAGE_KEYS.orders, []);
    // Orders saved before fulfilment/payment existed keep working: they read as
    // a delivery order that is unpaid, and are only rewritten when staff edit
    // them.
    cache = Array.isArray(stored)
      ? stored.map((order) => ({
          ...order,
          fulfilment: order.fulfilment ?? 'delivery',
          paymentStatus: order.paymentStatus ?? 'unpaid',
        }))
      : [];
  }
  return cache;
}

function persist(next: StoredOrder[]): void {
  cache = next;
  driver.write(STORAGE_KEYS.orders, next);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

function invalidate(): void {
  cache = null;
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

export function readOrders(): StoredOrder[] {
  return snapshot();
}

/**
 * The next reference in the current year. The sequence continues from the
 * highest number already saved, whatever its prefix, so a shop that started on
 * `BL-26-0007` issues `PN-26-0008` rather than reusing a number. The rule itself
 * lives in `orderWorkflow.mjs`; this wrapper only supplies the saved drafts.
 */
export function nextOrderReference(existing: StoredOrder[] = snapshot()): string {
  return nextReference(existing.map((order) => order.reference));
}

export interface DraftCustomer {
  fullName: string;
  phone: string;
  city?: string;
  notes?: string;
}

interface DraftInput {
  lines: CartLine[];
  bundleLines?: CartBundleLine[];
  promoCode?: string;
  discountAmount?: number;
  promoPercent?: number;
  eligibleSubtotal?: number;
  priceSnapshot?: StoredOrder['priceSnapshot'];
  subtotal: number;
  deliveryFee: number;
  total: number;
  zoneId: string;
  zoneName: Bilingual;
  /** Delivery to an address, or pickup at the showroom. */
  fulfilment?: FulfilmentMethod;
  delivery?: OrderDeliveryDetails;
  pickup?: OrderPickupDetails;
  /** The planned reference; kept exactly so a promo reservation stays aligned. */
  reference?: string;
  customer: DraftCustomer;
  sourcePage?: string;
  /** `sent_whatsapp` when the handoff happens in the same click, as in the cart. */
  status?: 'draft' | 'sent_whatsapp';
  /** Frozen commercial snapshot hash for this attempt. */
  commercialHash?: string;
}

export interface DraftSyncOutcome {
  result: SubmissionResult;
  order: StoredOrder;
  authoritativeRow?: unknown;
}

/**
 * Saves one draft to the shared database and waits for the real answer.
 *
 * The caller must await this before opening WhatsApp. Every database write uses
 * one persisted UUID, so a retry can never create a second row. If the database
 * already holds this reference, the draft keeps the same row id, takes the next
 * free number and tries again, moving the handoff memo and the promo
 * reservation with it. The rules for the next number live in `orderWorkflow` /
 * `draftSync`, so `node --test` covers them without a browser.
 */
export async function syncOrderDraft(order: StoredOrder): Promise<DraftSyncOutcome> {
  const localId = order.id;
  // A legacy local draft (saved before `databaseId` existed) gets its UUID once
  // here, before the first attempt, and the local row is persisted first.
  const ensured = ensureDatabaseId(order, uuid);
  let prepared = order;
  if (ensured.created || order.databaseId !== ensured.id) {
    prepared = updateOrder(order.id, { databaseId: ensured.id }) ?? ensured.record;
  }
  // Ensure every guest draft owns a persistent high-entropy access token
  // before any submit or reconcile call leaves the browser.
  const tokenEnsured = ensureGuestAccessToken(prepared, generateGuestAccessToken);
  if (tokenEnsured.created || prepared.guestAccessToken !== tokenEnsured.token) {
    prepared = updateOrder(order.id, { guestAccessToken: tokenEnsured.token }) ?? tokenEnsured.record;
  }
  // A previous attempt that ended uncertain (timeout / lost answer) or was left
  // pending by a closed tab must reconcile by UUID before any insert.
  const shouldReconcile =
    order.syncState === 'save_uncertain' || order.syncState === 'save_pending';
  updateOrder(localId, { syncState: 'save_pending' });
  prepared = { ...prepared, syncState: 'save_pending' };

  const outcome = await syncDraftWithRetries({
    order: prepared,
    submit: (candidate) => submitOrderDraft(candidate),
    shouldReconcile,
    reconcile: async (candidate) => {
      const reconciled = await reconcileOrderDraft(candidate);
      if (reconciled.found && reconciled.row) {
        const merged = authoritativeOrderFromRow(candidate, reconciled.row);
        const saved = updateOrder(localId, merged) ?? merged;
        return {
          found: true,
          result: {
            transport: 'supabase' as const,
            ok: true,
            status: 'ok' as const,
            remoteId: saved.databaseId ?? saved.remoteId,
            authoritativeRow: reconciled.row,
          },
          order: saved,
        };
      }
      if (reconciled.reason === 'not_found' || reconciled.reason === 'invalid') {
        return { found: false };
      }
      const timedOut = reconciled.reason === 'timeout';
      return {
        found: false,
        stop: true,
        result: {
          transport: 'supabase' as const,
          ok: false,
          status: timedOut ? ('timeout' as const) : ('ambiguous' as const),
          error: timedOut ? 'timeout' : 'reconcile_unavailable',
          code: timedOut ? 'timeout' : 'reconcile_unavailable',
          errorKind: timedOut ? ('timeout' as const) : ('transport' as const),
          retryable: true,
          ambiguous: true,
        },
      };
    },
    referencesInUse: () => snapshot().map((draft) => draft.reference),
    persistRenumber: (id, reference) => updateOrder(id, { reference }),
    onHandoffRename: replaceHandoffReference,
    repointPromo: async (from, to) => {
      if (!hasPromoReservation(from)) return 'missing';
      return repointPromoReservation(from, to);
    },
    persistRemoteId: (id, remoteId) => {
      updateOrder(id, { remoteId });
    },
    onApplied: (current, result) => {
      if (result.authoritativeRow && typeof result.authoritativeRow === 'object') {
        const merged = authoritativeOrderFromRow(current, result.authoritativeRow);
        return updateOrder(localId, merged) ?? merged;
      }
      return (
        updateOrder(localId, {
          remoteId: result.remoteId ?? current.databaseId,
          syncState: 'server_persisted',
        }) ?? current
      );
    },
    onPending: (reference, renumberedFrom) => {
      updateOrder(localId, { syncState: 'save_pending' });
      orderSyncPending(reference, renumberedFrom);
    },
    onSynced: (reference, renumberedFrom) => {
      updateOrder(localId, { syncState: 'server_persisted' });
      orderSyncSynced(reference, renumberedFrom);
    },
    onFailed: (reference, error, renumberedFrom) => {
      updateOrder(localId, { syncState: 'sync_failed' });
      orderSyncFailed(reference, error, renumberedFrom);
    },
    onUncertain: (reference, error, renumberedFrom) => {
      updateOrder(localId, { syncState: 'save_uncertain' });
      orderSyncUncertain(reference, error, renumberedFrom);
    },
  });

  if (outcome.result.transport) {
    track('order_draft_transport', {
      reference: outcome.order.reference,
      transport: outcome.result.transport,
    });
  }
  return outcome;
}

/**
 * Tries the cloud save again for a draft that failed. The draft id never
 * changes, so a retry can never make a second order; if the reference is taken
 * the attempt takes the next free number in the same draft.
 */
export async function retryOrderSync(order: StoredOrder): Promise<SubmissionResult> {
  const outcome = await syncOrderDraft(order);
  return outcome.result;
}

/** Keeps the remembered handoff pointing at the draft after a renumber. */
function replaceHandoffReference(previous: string, next: string): void {
  const memo = driver.read<HandoffMemo | null>(STORAGE_KEYS.handoff, null);
  if (!memo || memo.reference !== previous) return;
  driver.write<HandoffMemo>(STORAGE_KEYS.handoff, {
    ...memo,
    reference: next,
    at: new Date().toISOString(),
  });
}

export function saveOrderDraft(input: DraftInput): StoredOrder {
  const existing = snapshot();
  // Keep the exact planned reference. A silent local renumber after a promo
  // reservation would move the order away from its redemption. The server
  // answers `reference_taken` for a real clash and the sync loop renumbers
  // and repoints the reservation explicitly.
  const reference = input.reference ?? nextOrderReference(existing);
  const order: StoredOrder = {
    id: `order-${Date.now()}`,
    databaseId: uuid(),
    guestAccessToken: generateGuestAccessToken(),
    reference,
    ...(input.commercialHash ? { commercialHash: input.commercialHash } : {}),
    syncState: 'draft_local',
    createdAt: new Date().toISOString(),
    lines: input.lines,
    ...(input.bundleLines && input.bundleLines.length > 0 ? { bundleLines: input.bundleLines } : {}),
    ...(input.promoCode ? { promoCode: input.promoCode } : {}),
    ...(typeof input.discountAmount === 'number' && input.discountAmount > 0
      ? { discountAmount: input.discountAmount }
      : {}),
    ...(typeof input.promoPercent === 'number' && input.promoPercent > 0
      ? { promoPercent: input.promoPercent }
      : {}),
    ...(typeof input.eligibleSubtotal === 'number' && input.eligibleSubtotal > 0
      ? { eligibleSubtotal: input.eligibleSubtotal }
      : {}),
    ...(input.priceSnapshot && input.priceSnapshot.length > 0
      ? { priceSnapshot: input.priceSnapshot }
      : {}),
    subtotal: input.subtotal,
    deliveryFee: input.deliveryFee,
    total: input.total,
    zoneId: input.zoneId,
    zoneName: input.zoneName,
    fulfilment: input.fulfilment ?? 'delivery',
    ...(input.delivery ? { delivery: input.delivery } : {}),
    ...(input.pickup ? { pickup: input.pickup } : {}),
    // A new order is always unpaid. Only staff can change this.
    paymentStatus: 'unpaid',
    status: input.status ?? 'draft',
    events: [{ status: input.status ?? 'draft', at: new Date().toISOString() }],
    customer: {
      fullName: input.customer.fullName.trim(),
      phone: normalisePhone(input.customer.phone),
      city: (input.customer.city ?? '').trim(),
      ...(input.customer.notes ? { notes: input.customer.notes.trim() } : {}),
    },
    sourcePage:
      input.sourcePage ?? (isBrowser() ? `${window.location.pathname}${window.location.search}` : '/cart'),
  };
  persist([order, ...existing].slice(0, 40));

  track('order_draft_created', { reference: order.reference, total: order.total });
  if (order.status === 'sent_whatsapp') {
    track('order_whatsapp_handoff', { reference: order.reference });
  }

  // The caller awaits `syncOrderDraft(order)` before opening WhatsApp. This
  // function only records the local draft, so no cloud save runs unawaited.
  return order;
}

export function updateOrder(id: string, patch: Partial<StoredOrder>): StoredOrder | null {
  const existing = snapshot();
  let updated: StoredOrder | null = null;
  const next = existing.map((order) => {
    if (order.id !== id) return order;
    updated = { ...order, ...patch, updatedAt: new Date().toISOString() };
    return updated;
  });
  if (updated) persist(next);
  return updated;
}

/**
 * A staff status move. Illegal moves (for example delivered → packed) are
 * refused instead of silently stored.
 */
export function updateOrderStatus(
  id: string,
  status: OrderStatus,
  by?: string,
): StoredOrder | null {
  const current = snapshot().find((order) => order.id === id);
  if (!current) return null;
  const patch = orderStatusPatch(current, status, by ? { by } : {});
  if (!patch) return null;
  return updateOrder(id, patch as Partial<StoredOrder>);
}

/**
 * Staff payment record. This is the only place a payment status changes, and it
 * never touches the order status.
 */
export function updateOrderPayment(
  id: string,
  status: PaymentStatus,
  by?: string,
): StoredOrder | null {
  const current = snapshot().find((order) => order.id === id);
  if (!current) return null;
  const patch = paymentPatch(current, status, by ? { by } : {});
  if (!patch) return null;
  return updateOrder(id, patch as Partial<StoredOrder>);
}

/**
 * Previews a staff status move without changing the local record, so the desk
 * can send it to the shared database first and apply it only after success.
 */
export function previewOrderStatus(
  order: StoredOrder,
  status: OrderStatus,
  by?: string,
): StoredOrder | null {
  const patch = orderStatusPatch(order, status, by ? { by } : {});
  if (!patch) return null;
  return {
    ...order,
    ...(patch as Partial<StoredOrder>),
    pendingStaffAction: 'status',
    updatedAt: new Date().toISOString(),
  };
}

/** Previews a staff payment move without changing the local record. */
export function previewOrderPayment(
  order: StoredOrder,
  status: PaymentStatus,
  by?: string,
): StoredOrder | null {
  const patch = paymentPatch(order, status, by ? { by } : {});
  if (!patch) return null;
  return {
    ...order,
    ...(patch as Partial<StoredOrder>),
    pendingStaffAction: 'payment',
    updatedAt: new Date().toISOString(),
  };
}

/** Previews a staff confirmation without changing the local record. */
export function previewConfirmOrder(order: StoredOrder, by?: string): StoredOrder | null {
  const preview = previewOrderStatus(order, 'confirmed', by);
  return preview ? { ...preview, pendingStaffAction: 'confirm' } : null;
}

/**
 * Staff confirmation, applied locally only after the shared database accepted
 * it. After Migration 2 the database trigger `order_drafts_stock_lifecycle`
 * owns stock deduction. The client sends no separate stock request.
 */
export function confirmOrder(id: string, by?: string): StoredOrder | null {
  const order = updateOrderStatus(id, 'confirmed', by);
  if (!order) return null;
  track('order_confirmed', { reference: order.reference, total: order.total });
  return order;
}

/** Replaces the cache after a cloud pull, keeping unsynced local rows. */
export function mergeCloudOrders(remote: StoredOrder[]): void {
  persist(mergeOrderRecords(snapshot(), remote));
}

export function subscribeOrders(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.orders) invalidate();
  };
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function useOrders(): StoredOrder[] {
  return useSyncExternalStore(subscribeOrders, readOrders, readOrders);
}

/* ------------------------------------------------------------------ *
 * Repeat handoff
 *
 * The same bag must not create a second order. The signature of the bag is
 * remembered with its reference, so a reload or a double click reopens the
 * same draft instead of issuing a new number.
 * ------------------------------------------------------------------ */

export const HANDOFF_TTL_MS = 6 * 60 * 60 * 1000;

export interface HandoffMemo {
  signature: string;
  reference: string;
  databaseId?: string;
  commercialHash?: string;
  at: string;
}

export function readHandoffMemo(signature: string): HandoffMemo | null {
  if (!signature) return null;
  const memo = driver.read<HandoffMemo | null>(STORAGE_KEYS.handoff, null);
  if (!memo || memo.signature !== signature) return null;
  const age = Date.now() - new Date(memo.at).getTime();
  if (!Number.isFinite(age) || age > HANDOFF_TTL_MS || age < 0) return null;
  return memo;
}

export function readHandoffReference(signature: string): string | null {
  return readHandoffMemo(signature)?.reference ?? null;
}

export function rememberHandoffReference(
  signature: string,
  reference: string,
  extra: { databaseId?: string; commercialHash?: string } = {},
): void {
  if (!signature || !reference) return;
  driver.write<HandoffMemo>(STORAGE_KEYS.handoff, {
    signature,
    reference,
    ...(extra.databaseId ? { databaseId: extra.databaseId } : {}),
    ...(extra.commercialHash ? { commercialHash: extra.commercialHash } : {}),
    at: new Date().toISOString(),
  });
}

/** Resolves the reference at handoff time against the current local orders. */
export function resolvePlannedReference(preferred?: string): string {
  const existing = snapshot();
  if (preferred && !existing.some((order) => order.reference === preferred)) return preferred;
  return nextOrderReference(existing);
}

/**
 * Finds a draft by its full reference (`PN-` or legacy `BL-`) or by the last
 * four digits of the customer's phone, which is what the review form asks for.
 */
export function findOrderByReference(value: string): StoredOrder | undefined {
  const needle = value.trim().toUpperCase();
  if (!needle) return undefined;
  return snapshot().find(
    (order) =>
      order.reference.toUpperCase() === needle ||
      (needle.length === 4 && order.customer.phone.replace(/\D/g, '').endsWith(needle)),
  );
}
