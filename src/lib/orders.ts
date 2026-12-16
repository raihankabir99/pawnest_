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
import {
  orderStatusPatch,
  paymentPatch,
  nextOrderReference as nextReference,
  nextReferenceAttempt,
} from './orderWorkflow.mjs';
import { submitOrderDraft, type SubmissionResult } from './submissions';
import { orderSyncFailed, orderSyncPending, orderSyncSynced } from './orderSync';
import { track } from './analytics';
import { ensureDatabaseId } from './orderIdentity.mjs';
import { uuid } from './ids';
import { repointPromoReservation } from './promoCodes';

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
  /** The reference already shown in the WhatsApp text; a fresh one if taken. */
  reference?: string;
  customer: DraftCustomer;
  sourcePage?: string;
  /** `sent_whatsapp` when the handoff happens in the same click, as in the cart. */
  status?: 'draft' | 'sent_whatsapp';
}

/**
 * Mirrors one draft to the configured backend and records what really happened,
 * so the cart can show Synced only when Supabase accepted the row.
 *
 * If the database already holds this reference, the draft keeps the same row id
 * — so no second order is made — takes the next free number, and tries again.
 * Which number to take and when to stop are decided by `nextReferenceAttempt`
 * in `orderWorkflow.mjs`, not here. The handoff memo is moved with the draft,
 * so a later visit finds this draft instead of opening a new one under the
 * refused number.
 */
function mirrorDraft(
  order: StoredOrder,
  reference: string = order.reference,
  renumberedFrom?: string,
  attemptsMade = 0,
): Promise<SubmissionResult> {
  // Every database write uses one persisted UUID. A legacy local draft (saved
  // before `databaseId` existed) gets its UUID once here, before the first
  // attempt, so a retry or a renumber can never create a second logical row.
  const ensured = ensureDatabaseId(order, uuid);
  let base = order;
  if (ensured.created || order.databaseId !== ensured.id) {
    base = updateOrder(order.id, { databaseId: ensured.id }) ?? ensured.record;
  }
  const candidate = reference === base.reference ? base : { ...base, reference };
  orderSyncPending(reference, renumberedFrom);
  return submitOrderDraft(candidate).then((result) => {
    track('order_draft_transport', {
      reference,
      transport: result.transport,
    });
    if (result.ok) {
      orderSyncSynced(reference, renumberedFrom);
      if (result.remoteId) updateOrder(base.id, { remoteId: result.remoteId });
      return result;
    }
    if (result.code === 'reference_taken') {
      const attempt = nextReferenceAttempt(
        { id: base.id, reference },
        snapshot().map((draft) => draft.reference),
        { attemptsMade: attemptsMade + 1, renumberedFrom },
      );
      if (attempt) {
        const updated =
          updateOrder(base.id, { reference: attempt.reference }) ??
          { ...base, reference: attempt.reference };
        replaceHandoffReference(reference, attempt.reference);
        // A promo reservation belongs to the order reference: move it with the
        // new number, so the discount is not stripped as unearned.
        void repointPromoReservation(reference, attempt.reference);
        return mirrorDraft(updated, attempt.reference, attempt.renumberedFrom, attempt.attemptsMade);
      }
    }
    orderSyncFailed(reference, result.code ?? result.error ?? 'unknown', renumberedFrom);
    return result;
  });
}

/**
 * Tries the cloud save again for a draft that failed. The draft id never
 * changes, so a retry can never make a second order; if the reference is taken
 * the attempt takes the next free number in the same draft.
 */
export function retryOrderSync(order: StoredOrder): Promise<SubmissionResult> {
  return mirrorDraft(order);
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
  const order: StoredOrder = {
    id: `order-${Date.now()}`,
    databaseId: uuid(),
    reference:
      input.reference && !existing.some((order) => order.reference === input.reference)
        ? input.reference
        : nextOrderReference(existing),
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
      phone: input.customer.phone.trim(),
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

  // Mirror the draft to the shared database or endpoint when configured. The
  // WhatsApp handoff in the cart remains the customer-facing path either way.
  void mirrorDraft(order);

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
 * Staff confirmation. The local record flips first; the desk then pushes the
 * status update to the shared row. After Migration 2 the database trigger
 * `order_drafts_stock_lifecycle` owns stock deduction. The client sends no
 * separate stock request.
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

interface HandoffMemo {
  signature: string;
  reference: string;
  at: string;
}

export function readHandoffReference(signature: string): string | null {
  if (!signature) return null;
  const memo = driver.read<HandoffMemo | null>(STORAGE_KEYS.handoff, null);
  if (!memo || memo.signature !== signature) return null;
  const age = Date.now() - new Date(memo.at).getTime();
  if (!Number.isFinite(age) || age > HANDOFF_TTL_MS || age < 0) return null;
  return memo.reference;
}

export function rememberHandoffReference(signature: string, reference: string): void {
  if (!signature || !reference) return;
  driver.write<HandoffMemo>(STORAGE_KEYS.handoff, {
    signature,
    reference,
    at: new Date().toISOString(),
  });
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
