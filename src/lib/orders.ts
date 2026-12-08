/**
 * WhatsApp order drafts.
 *
 * A handoff is an order intent, not a payment: the shop records the bag, the
 * customer's name and phone, and a reference the showroom can quote. New
 * references use the PawNest `PN-YY-0001` format; drafts saved before the
 * rename (`BL-YY-0001`) stay readable and quotable forever.
 */
import { useSyncExternalStore } from 'react';
import type { Bilingual, CartBundleLine, CartLine, OrderStatus, StoredOrder } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { submitOrderDraft } from './submissions';
import { track } from './analytics';
import { requestStockSync } from './commerce';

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
    cache = Array.isArray(stored) ? stored.slice() : [];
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
 * `BL-26-0007` issues `PN-26-0008` rather than reusing a number.
 */
export function nextOrderReference(existing: StoredOrder[] = snapshot()): string {
  const year = String(new Date().getFullYear()).slice(2);
  const used = existing
    .map((order) => Number(order.reference.split('-')[2]))
    .filter((value) => Number.isFinite(value));
  const next = (used.length > 0 ? Math.max(...used) : 0) + 1;
  return `${ORDER_PREFIX}-${year}-${String(next).padStart(4, '0')}`;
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
  subtotal: number;
  deliveryFee: number;
  total: number;
  zoneId: string;
  zoneName: Bilingual;
  /** The reference already shown in the WhatsApp text; a fresh one if taken. */
  reference?: string;
  customer: DraftCustomer;
  sourcePage?: string;
  /** `sent_whatsapp` when the handoff happens in the same click, as in the cart. */
  status?: 'draft' | 'sent_whatsapp';
}

export function saveOrderDraft(input: DraftInput): StoredOrder {
  const existing = snapshot();
  const order: StoredOrder = {
    id: `order-${Date.now()}`,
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
    subtotal: input.subtotal,
    deliveryFee: input.deliveryFee,
    total: input.total,
    zoneId: input.zoneId,
    zoneName: input.zoneName,
    status: input.status ?? 'draft',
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
  void submitOrderDraft(order).then((result) => {
    track('order_draft_transport', {
      reference: order.reference,
      transport: result.transport,
    });
    if (result.remoteId) updateOrder(order.id, { remoteId: result.remoteId });
  });

  return order;
}

export function updateOrder(id: string, patch: Partial<StoredOrder>): StoredOrder | null {
  const existing = snapshot();
  let updated: StoredOrder | null = null;
  const next = existing.map((order) => {
    if (order.id !== id) return order;
    updated = { ...order, ...patch };
    return updated;
  });
  if (updated) persist(next);
  return updated;
}

export function updateOrderStatus(id: string, status: OrderStatus): StoredOrder | null {
  return updateOrder(id, { status });
}

/**
 * Staff confirmation. The local record flips first, then the stock hook and
 * the owner notification run — both are best-effort and never block the desk.
 */
export function confirmOrder(id: string): StoredOrder | null {
  const order = updateOrderStatus(id, 'confirmed');
  if (!order) return null;
  track('order_confirmed', { reference: order.reference, total: order.total });
  // Stock hook: the backend owns the count; the shop never decrements silently.
  void requestStockSync(order);
  return order;
}

/** Replaces the cache after a cloud pull, keeping unsynced local rows. */
export function mergeCloudOrders(remote: StoredOrder[]): void {
  const byKey = new Map<string, StoredOrder>();
  for (const order of snapshot()) byKey.set(order.remoteId ?? order.reference, order);
  for (const order of remote) {
    const key = order.remoteId ?? order.reference;
    const existing = byKey.get(key);
    byKey.set(key, existing ? { ...existing, ...order } : order);
  }
  persist([...byKey.values()]);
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
