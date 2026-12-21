/**
 * Shared-database bridge for the staff desk and Aseel's transcripts.
 *
 * Reads are guarded by Supabase RLS, so this module never has to decide who is
 * an admin: an unauthenticated visitor asking for inquiries simply gets nothing
 * back, and the desk stays on its local cache. Writes to staff-owned fields use
 * the signed-in session; writes from the storefront use the anon key and the
 * insert-only policies.
 *
 * Everything here degrades to `null` when Supabase is not configured.
 */
import { useSyncExternalStore } from 'react';
import {
  applyRemoteMascot,
  setKnowledgeMutationHandlers,
  setKnowledgeSyncHandler,
  setMissMutationHandlers,
} from './botStore';
import type { BotCategory, BotConversation, BotEntry, BotMiss, MascotSettings } from './botStore';
import {
  deleteKnowledgeEntryFromBackend,
  fetchActiveMissesFromBackend,
  fetchPublicKnowledgeFromBackend,
  resolveAllMissesInBackend,
  resolveMissInBackend,
  saveKnowledgeEntryToBackend,
  syncConversationToBackend,
} from './bot-sync.mjs';
import type { CartBundleLine, CartLine, Inquiry, OrderStatus, StoredOrder } from '../types';
import {
  STORAGE_KEYS,
  configureCloudReader,
  driver,
  hydrateFromCloud,
} from './persistence';
import {
  updateInquiry,
  mergeCloudInquiries,
} from './inquiries';
import { mergeCloudOrders, updateOrder } from './orders';
import { orderRecordFromRow, parseOrderItems } from './orderReadback.mjs';
import { databaseBundleLines, databaseOrderLines } from './orderWorkflow.mjs';
import { ensureDatabaseId } from './orderIdentity.mjs';
import { isSupabaseConfigured, supabase } from './supabase';
import { normaliseRole, type DeskRole } from './roles.mjs';
import { uuid } from './ids';
import { STAFF_UPDATE_TIMEOUT_MS, callWithTimeout } from './checkoutHandoff.mjs';

export interface StaffSyncResult {
  ok: boolean;
  reason?: 'sync_failed' | 'timeout' | 'conflict' | 'not_allowed' | 'not_found' | 'reference_taken' | string;
  order?: StoredOrder;
  replayed?: boolean;
}

type Row = Record<string, unknown>;

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;
const num = (value: unknown, fallback = 0): number => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const bool = (value: unknown, fallback = false): boolean =>
  typeof value === 'boolean' ? value : fallback;

const INQUIRY_STATUSES = new Set(['new', 'contacted', 'closed']);
const INQUIRY_TYPES = new Set(['bird', 'product', 'visit', 'general']);
const ORDER_STATUSES = new Set<OrderStatus>([
  'draft',
  'sent_whatsapp',
  'confirmed',
  'packed',
  'ready_for_pickup',
  'shipped',
  'delivered',
  'cancelled',
]);
const PAYMENT_STATUSES = new Set(['unpaid', 'paid']);
const BOT_CATEGORIES = new Set<BotCategory>([
  'Birds',
  'Habitats',
  'Orders',
  'Visits',
  'Care',
  'General',
]);

export const isCloudEnabled = isSupabaseConfigured;

/* ------------------------------------------------------------------ *
 * Staff session
 * ------------------------------------------------------------------ */

export async function signInStaff(
  email: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function signOutStaff(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function hasStaffSession(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session?.user);
}

/**
 * A signed-in account is not automatically a staff account. This probes a
 * staff-only read: RLS errors for a user without the `app_metadata.role` claim,
 * so the desk never shows “Live” to a customer's own login.
 */
/** Who is signed in; used to sign confirmations and payment records. */
export async function currentStaffLabel(): Promise<string> {
  if (!supabase) return '';
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.email ?? '';
}

/**
 * The role from the server-issued token (`app_metadata.role`). A user cannot
 * edit this claim, and a missing or unknown value grants nothing.
 */
export async function getStaffRole(): Promise<DeskRole | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return normaliseRole(data.session?.user?.app_metadata?.role);
}

export async function hasStaffAccess(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) return false;
  // Orders are readable by both roles, so this probe works for the shop team
  // too; inquiries are owner-only and can no longer serve as the check.
  const probe = await supabase.from('order_drafts').select('id').limit(1);
  return !probe.error;
}

/* ------------------------------------------------------------------ *
 * Row → local record
 * ------------------------------------------------------------------ */

function inquiryFromRow(row: Row): Inquiry {
  const topic = str(row.topic, 'general');
  const status = str(row.status, 'new');
  return {
    id: str(row.id) || `inq-${Date.now()}`,
    remoteId: str(row.id) || undefined,
    type: INQUIRY_TYPES.has(topic as Inquiry['type']) ? (topic as Inquiry['type']) : 'general',
    referenceId: str(row.item_ref) || undefined,
    reference: str(row.reference_code) || undefined,
    fullName: str(row.name),
    phone: str(row.phone),
    email: str(row.email) || undefined,
    city: str(row.city) || undefined,
    preferredDate: str(row.preferred_date) || undefined,
    message: str(row.message),
    createdAt: str(row.created_at, new Date().toISOString()),
    status: INQUIRY_STATUSES.has(status) ? (status as Inquiry['status']) : 'new',
    staffNotes: str(row.staff_notes) || undefined,
    sourcePage: str(row.source_page) || undefined,
    topic,
  };
}

/** Parses an order line blob; canonical and legacy fields are both accepted. */
export function linesFromItems(items: unknown) {
  return parseOrderItems(items);
}

/** Maps a remote order row to the local StoredOrder contract. */
export function orderFromRow(row: Row): StoredOrder {
  return orderRecordFromRow(row);
}

function missFromRow(row: Row): BotMiss {
  return {
    id: str(row.id) || `miss-${Date.now()}`,
    query: str(row.query),
    at: str(row.last_seen_at) || str(row.created_at, new Date().toISOString()),
    path: str(row.page_path, '/'),
    count: num(row.ask_count, 1) || 1,
  };
}

function knowledgeFromRow(row: Row): BotEntry {
  const category = str(row.category, 'General');
  const keywords = Array.isArray(row.keywords_json)
    ? row.keywords_json.filter((item): item is string => typeof item === 'string')
    : [];
  const rowId = str(row.id) || `kb-${Date.now()}`;
  return {
    id: rowId,
    remoteId: str(row.id) || undefined,
    question: str(row.question),
    answer: str(row.answer),
    keywords,
    category: BOT_CATEGORIES.has(category as BotCategory)
      ? (category as BotCategory)
      : 'General',
    enabled: bool(row.active, true),
    sample: false,
  };
}

/* ------------------------------------------------------------------ *
 * Pull
 * ------------------------------------------------------------------ */

export interface DeskSnapshot {
  inquiries: Inquiry[];
  orders: StoredOrder[];
  conversations: BotConversation[];
  misses: BotMiss[];
  knowledge: BotEntry[];
  fetchedAt: string;
}

async function rows(table: string, order: string, limit: number): Promise<Row[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .order(order, { ascending: false })
    .limit(limit);
  if (error) return null;
  return (data as Row[] | null) ?? [];
}

export async function pullInquiries(): Promise<Inquiry[] | null> {
  const data = await rows('inquiries', 'created_at', 300);
  return data ? data.map(inquiryFromRow) : null;
}

export async function pullOrders(): Promise<StoredOrder[] | null> {
  const data = await rows('order_drafts', 'created_at', 300);
  return data ? data.map(orderFromRow) : null;
}

async function pullConversations(): Promise<BotConversation[] | null> {
  const conversations = await rows('bot_conversations', 'updated_at', 120);
  if (!conversations) return null;
  if (conversations.length === 0 || !supabase) return [];

  const ids = conversations.map((row) => str(row.id)).filter(Boolean);
  const { data, error } = await supabase
    .from('bot_messages')
    .select('*')
    .in('conversation_id', ids)
    .order('created_at', { ascending: true })
    .limit(2000);
  if (error) return null;

  const byConversation = new Map<string, BotConversation>();
  for (const row of conversations) {
    const id = str(row.id);
    byConversation.set(id, {
      id: str(row.session_key) || id,
      startedAt: str(row.created_at, new Date().toISOString()),
      updatedAt: str(row.updated_at, new Date().toISOString()),
      messages: [],
      needsHuman: bool(row.needs_human),
      resolved: bool(row.resolved),
      entryIds: [],
    });
  }

  for (const message of (data as Row[] | null) ?? []) {
    const conversation = byConversation.get(str(message.conversation_id));
    if (!conversation) continue;
    const meta = (message.meta_json as Row | null) ?? {};
    const entryId = str(meta.entryId) || undefined;
    const sources = Array.isArray(meta.sources)
      ? meta.sources.filter((item): item is string => typeof item === 'string')
      : [];
    conversation.messages.push({
      id: str(meta.id) || `msg-${str(message.id)}`,
      role: str(message.sender) === 'bot' ? 'bot' : 'visitor',
      text: str(message.text),
      at: str(message.created_at, new Date().toISOString()),
      ...(entryId ? { entryId } : {}),
      ...(sources.length > 0 ? { sources } : {}),
    });
    if (entryId && !conversation.entryIds.includes(entryId)) {
      conversation.entryIds.push(entryId);
    }
  }

  return [...byConversation.values()];
}

export async function pullMisses(): Promise<BotMiss[] | null> {
  const data = await fetchActiveMissesFromBackend(supabase);
  return data ? data.map(missFromRow) : null;
}

export async function pullKnowledge(): Promise<BotEntry[] | null> {
  const data = await rows('kb_entries', 'sort_order', 500);
  return data ? data.map(knowledgeFromRow) : null;
}

/** Public visitor read of active published knowledge-base entries only. */
export async function pullPublicKnowledge(): Promise<BotEntry[] | null> {
  const data = await fetchPublicKnowledgeFromBackend(supabase);
  return data ? data.map(knowledgeFromRow) : null;
}

/**
 * One staff refresh: inquiries and orders come through `hydrateFromCloud`, which
 * writes them into the kiosk cache through `persistence.ts`; transcripts, misses
 * and the knowledge base are pulled alongside. RLS decides what is visible.
 */
export async function pullDesk(): Promise<DeskSnapshot | null> {
  if (!supabase) return null;
  if (!(await hasStaffSession())) return null;

  // Prove the session is actually a desk session: RLS returns an error for a
  // signed-in user without a role claim, and the desk must not claim "live".
  const probe = await supabase.from('order_drafts').select('id').limit(1);
  if (probe.error) return null;

  const [inquiries, orders, conversations, misses, knowledge, mascot] = await Promise.all([
    hydrateFromCloud<Inquiry[]>(STORAGE_KEYS.inquiries, []),
    hydrateFromCloud<StoredOrder[]>(STORAGE_KEYS.orders, []),
    pullConversations(),
    pullMisses(),
    pullKnowledge(),
    pullMascotConfig(),
  ]);

  mergeCloudInquiries(inquiries ?? []);
  mergeCloudOrders(orders ?? []);
  if (mascot) applyRemoteMascot(mascot.settings, mascot.homeRequestAt, mascot.updatedAt);

  return {
    inquiries: inquiries ?? [],
    orders: orders ?? [],
    conversations: conversations ?? [],
    misses: misses ?? [],
    knowledge: knowledge ?? [],
    fetchedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ *
 * Push
 * ------------------------------------------------------------------ */

/** Push a staff edit back to the shared inbox. Local status/notes live on
 * `inquiry.id` until this runs; the remote row is keyed by `inquiry.remoteId`.
 */
export async function syncInquiryRecord(inquiry: Inquiry): Promise<boolean> {
  if (!supabase) return false;
  if (inquiry.remoteId) {
    const { error } = await supabase
      .from('inquiries')
      .update({
        status: inquiry.status,
        staff_notes: inquiry.staffNotes ?? null,
        ...(inquiry.reference ? { reference_code: inquiry.reference } : {}),
      })
      .eq('id', inquiry.remoteId);
    return !error;
  }
  // A record taken offline earlier is inserted on the next staff refresh. The
  // key is generated here so the insert needs no read-back.
  const remoteId = uuid();
  const { error } = await supabase
    .from('inquiries')
    .insert({
      id: remoteId,
      name: inquiry.fullName,
      phone: inquiry.phone,
      email: inquiry.email ?? null,
      city: inquiry.city ?? null,
      topic: inquiry.topic ?? inquiry.type,
      item_ref: inquiry.referenceId ?? null,
      reference_code: inquiry.reference ?? null,
      preferred_date: inquiry.preferredDate ?? null,
      message: inquiry.message,
      status: inquiry.status,
      staff_notes: inquiry.staffNotes ?? null,
      source_page: inquiry.sourcePage ?? null,
    });
  if (error) return false;
  updateInquiry(inquiry.id, { remoteId });
  return true;
}


/**
 * Staff-owned order fields, shared by the insert and the update. Only a signed-in
 * staff session can write these: RLS rejects everyone else.
 */
function orderStaffColumns(order: StoredOrder): Row {
  return {
    status: order.status,
    notes: order.customer.notes ?? null,
    payment_status: order.paymentStatus ?? 'unpaid',
    paid_at: order.paidAt ?? null,
    paid_by: order.paidBy ?? null,
    confirmed_at: order.confirmedAt ?? null,
    confirmed_by: order.confirmedBy ?? null,
    status_history: order.events ?? [],
    updated_at: new Date().toISOString(),
  };
}

function orderFulfilmentColumns(order: StoredOrder): Row {
  return {
    fulfilment_method: order.fulfilment ?? 'delivery',
    delivery_city: order.delivery?.city ?? null,
    delivery_area: order.delivery?.area ?? null,
    delivery_address: order.delivery?.address ?? null,
    pickup_showroom: order.pickup?.showroom ?? null,
    pickup_date: order.pickup?.date || null,
    pickup_time: order.pickup?.time ?? null,
    delivery_fee: order.deliveryFee,
    discount_amount: order.discountAmount ?? 0,
    promo_code: order.promoCode ?? null,
    promo_percent: order.promoPercent ?? 0,
    eligible_subtotal: order.eligibleSubtotal ?? 0,
    price_snapshot: order.priceSnapshot ?? [],
    total: order.total,
  };
}

function isMissingCloudFunction(
  error: { code?: string; message?: string } | null | undefined,
  name: string,
): boolean {
  if (!error) return false;
  if (error.code === 'PGRST202' || error.code === 'PGRST205' || error.code === '42883') return true;
  const message = String(error.message ?? '');
  return message.includes(name) && /could not find|does not exist|not found/i.test(message);
}

/** Server-side optimistic staff update with mutation id idempotency. */
async function staffOrderApplyRpc(
  order: StoredOrder,
  action: 'status' | 'payment' | 'confirm',
): Promise<{ supported: boolean; result?: StaffSyncResult }> {
  if (!supabase || !order.remoteId) return { supported: false };
  const rpcAction = action === 'confirm' ? 'confirm' : action === 'payment' ? 'payment' : 'status';
  const value =
    rpcAction === 'payment'
      ? (order.paymentStatus ?? 'unpaid')
      : rpcAction === 'confirm'
        ? 'confirmed'
        : order.status;
  // Optimistic locking is mandatory: never send NULL to bypass version checks.
  if (typeof order.version !== 'number' || !Number.isInteger(order.version) || order.version < 1) {
    return { supported: true, result: { ok: false, reason: 'conflict' } };
  }
  const expectedVersion = order.version;
  const mutationId = uuid();
  const paymentMethod =
    rpcAction === 'payment' && value === 'paid'
      ? (order.paymentMethod ?? 'whatsapp_confirmed')
      : null;
  const paymentSource =
    rpcAction === 'payment' && value === 'paid'
      ? (order.paymentSource ?? 'desk')
      : null;
  try {
    const call = await callWithTimeout(
      Promise.resolve(
        supabase.rpc('staff_order_apply', {
          p_order_id: order.remoteId,
          p_action: rpcAction,
          p_value: value,
          p_expected_version: expectedVersion,
          p_mutation_id: mutationId,
          p_payment_method: paymentMethod,
          p_payment_source: paymentSource,
        }),
      ),
      STAFF_UPDATE_TIMEOUT_MS,
    );
    if (call.status === 'timeout') {
      return { supported: true, result: { ok: false, reason: 'timeout' } };
    }
    if (call.status === 'rejected') {
      return { supported: true, result: { ok: false, reason: 'sync_failed' } };
    }
    const response = call.value as {
      data?: unknown;
      error?: { code?: string; message?: string } | null;
    };
    if (response?.error) {
      if (isMissingCloudFunction(response.error, 'staff_order_apply')) {
        return { supported: false };
      }
      return { supported: true, result: { ok: false, reason: 'sync_failed' } };
    }
    const data = (response?.data ?? null) as {
      ok?: boolean;
      code?: string;
      order?: Record<string, unknown>;
      replayed?: boolean;
    } | null;
    if (data?.ok) {
      const remote = data.order ? orderRecordFromRow(data.order) : null;
      if (remote) {
        // Only version/audit metadata is synced here; the Admin caller applies
        // the local status/payment patch after this success.
        updateOrder(order.id, {
          ...(remote.version !== undefined ? { version: remote.version } : {}),
          ...(remote.remoteId ? { remoteId: remote.remoteId } : {}),
          ...(remote.databaseId ? { databaseId: remote.databaseId } : {}),
          ...(remote.paymentHistory ? { paymentHistory: remote.paymentHistory } : {}),
        });
      }
      return {
        supported: true,
        result: { ok: true, ...(remote ? { order: remote } : {}), replayed: Boolean(data.replayed) },
      };
    }
    const code = String(data?.code ?? 'sync_failed');
    if (code === 'conflict' || code === 'stale_version' || code === 'version_required') {
      return {
        supported: true,
        result: {
          ok: false,
          reason: 'conflict',
          ...(data?.order ? { order: orderRecordFromRow(data.order) } : {}),
        },
      };
    }
    if (code === 'invalid_transition' || code === 'not_allowed') {
      return { supported: true, result: { ok: false, reason: 'not_allowed' } };
    }
    if (code === 'not_found') {
      return { supported: true, result: { ok: false, reason: 'not_found' } };
    }
    return { supported: true, result: { ok: false, reason: 'sync_failed' } };
  } catch {
    return { supported: true, result: { ok: false, reason: 'sync_failed' } };
  }
}

/** Idempotent staff-created order through the server RPC. */
async function staffOrderCreateRpc(
  order: StoredOrder,
  remoteId: string,
  row: Row,
): Promise<{ supported: boolean; result?: StaffSyncResult }> {
  if (!supabase) return { supported: false };
  const mutationId = uuid();
  try {
    const call = await callWithTimeout(
      Promise.resolve(
        supabase.rpc('staff_order_create', {
          p_id: remoteId,
          p_payload: row,
          p_mutation_id: mutationId,
        }),
      ),
      STAFF_UPDATE_TIMEOUT_MS,
    );
    if (call.status === 'timeout') {
      return { supported: true, result: { ok: false, reason: 'timeout' } };
    }
    if (call.status === 'rejected') {
      return { supported: true, result: { ok: false, reason: 'sync_failed' } };
    }
    const response = call.value as {
      data?: unknown;
      error?: { code?: string; message?: string } | null;
    };
    if (response?.error) {
      if (isMissingCloudFunction(response.error, 'staff_order_create')) {
        return { supported: false };
      }
      return { supported: true, result: { ok: false, reason: 'sync_failed' } };
    }
    const data = (response?.data ?? null) as {
      ok?: boolean;
      code?: string;
      order?: Record<string, unknown>;
    } | null;
    if (data?.ok) {
      const remote = data.order ? orderRecordFromRow(data.order) : null;
      if (remote) {
        updateOrder(order.id, {
          remoteId: remote.remoteId ?? remoteId,
          databaseId: remote.databaseId ?? remoteId,
          ...(remote.version !== undefined ? { version: remote.version } : {}),
        });
      } else {
        updateOrder(order.id, { remoteId });
      }
      return { supported: true, result: { ok: true, ...(remote ? { order: remote } : {}) } };
    }
    if (data?.code === 'reference_taken') {
      return { supported: true, result: { ok: false, reason: 'reference_taken' } };
    }
    return { supported: true, result: { ok: false, reason: 'sync_failed' } };
  } catch {
    return { supported: true, result: { ok: false, reason: 'sync_failed' } };
  }
}

/**
 * Staff order update: server RPC first (optimistic version, audit event,
 * idempotent mutation id), then fallback only for a project without the Batch
 * 1B migration. Never mutates local fields on failure.
 */
export async function syncOrderRecord(order: StoredOrder): Promise<StaffSyncResult> {
  if (!supabase) return { ok: false, reason: 'sync_failed' };
  const action = order.pendingStaffAction ?? 'status';
  if (order.remoteId) {
    const rpc = await staffOrderApplyRpc(order, action);
    if (rpc.supported) return rpc.result ?? { ok: false, reason: 'sync_failed' };
    // Legacy fallback: prepared migration not applied yet. Status, payment and
    // notes are mutable; prices, items, promo values and fulfilment are frozen
    // at creation and must not be sent on a staff edit.
    const { error } = await supabase
      .from('order_drafts')
      .update(orderStaffColumns(order))
      .eq('id', order.remoteId);
    if (!error) return { ok: true };
    // Retry with the same mutable staff fields so a payment record is never
    // dropped by a fallback update.
    const legacy = await supabase
      .from('order_drafts')
      .update(orderStaffColumns(order))
      .eq('id', order.remoteId);
    return legacy.error ? { ok: false, reason: 'sync_failed' } : { ok: true };
  }
  // A desk-created row uses the same persisted UUID as a guest insert, so a
  // retry can never create a second logical order.
  const ensured = ensureDatabaseId(order, uuid);
  const remoteId = ensured.id;
  if (ensured.created || order.databaseId !== remoteId) {
    updateOrder(order.id, { databaseId: remoteId });
  }
  const insertRow: Row = {
    id: remoteId,
    reference_code: order.reference,
    customer_name: order.customer.fullName,
    customer_phone: order.customer.phone,
    delivery_zone: order.zoneName.en,
    items_json: {
      lines: databaseOrderLines(order.lines),
      bundleLines: databaseBundleLines(order.bundleLines ?? []),
      ...(order.promoCode ? { promoCode: order.promoCode } : {}),
      ...(order.discountAmount ? { discountAmount: order.discountAmount } : {}),
      deliveryFee: order.deliveryFee,
      total: order.total,
      zoneId: order.zoneId,
      zoneName: order.zoneName,
    },
    subtotal: order.subtotal,
    ...orderStaffColumns(order),
    ...orderFulfilmentColumns(order),
    // A staff-created row may start in any staff status.
    status: order.status === 'draft' || order.status === 'sent_whatsapp' ? order.status : 'confirmed',
    source_page: order.sourcePage ?? null,
  };
  const createRpc = await staffOrderCreateRpc(order, remoteId, insertRow);
  if (createRpc.supported) return createRpc.result ?? { ok: false, reason: 'sync_failed' };
  const { error } = await supabase
    .from('order_drafts')
    .insert({
      id: remoteId,
      reference_code: order.reference,
      customer_name: order.customer.fullName,
      customer_phone: order.customer.phone,
      delivery_zone: order.zoneName.en,
      items_json: {
        lines: databaseOrderLines(order.lines),
        bundleLines: databaseBundleLines(order.bundleLines ?? []),
        ...(order.promoCode ? { promoCode: order.promoCode } : {}),
        ...(order.discountAmount ? { discountAmount: order.discountAmount } : {}),
        deliveryFee: order.deliveryFee,
        total: order.total,
        zoneId: order.zoneId,
        zoneName: order.zoneName,
      },
      subtotal: order.subtotal,
      ...orderStaffColumns(order),
      ...orderFulfilmentColumns(order),
      // A staff-created row may start in any staff status.
      status: order.status === 'draft' || order.status === 'sent_whatsapp' ? order.status : 'confirmed',
      source_page: order.sourcePage ?? null,
    });
  if (error) {
    // The row may already exist under this same UUID (for example the guest
    // insert succeeded but its response was lost). Treat only a primary-key
    // clash as an existing row and apply the staff update; a reference_code
    // clash belongs to another order and stays a failure.
    if (error.code === '23505' && !/reference_code/i.test(`${error.message ?? ''}`)) {
      const { error: updateError } = await supabase
        .from('order_drafts')
        .update(orderStaffColumns(order))
        .eq('id', remoteId);
      if (!updateError) {
        updateOrder(order.id, { remoteId });
        return { ok: true };
      }
    }
    return { ok: false, reason: /reference_code/i.test(`${error.message ?? ''}`) ? 'reference_taken' : 'sync_failed' };
  }
  updateOrder(order.id, { remoteId });
  return { ok: true };
}

const SYNCED_KEY = 'pawnest.bot.synced.v1';
const HANDOFF_SYNCED_KEY = 'pawnest.bot.handoff.v1';
const REMOTE_CONVERSATION_KEY = 'pawnest.bot.remote.v1';

function readMap(key: string): Record<string, string> {
  return driver.read<Record<string, string>>(key, {});
}

function writeMap(key: string, value: Record<string, string>): void {
  driver.write(key, value);
}

function remoteConversationId(localId: string): string {
  const map = readMap(REMOTE_CONVERSATION_KEY);
  if (!map[localId]) {
    map[localId] = uuid();
    writeMap(REMOTE_CONVERSATION_KEY, map);
  }
  return map[localId];
}

/**
 * Mirrors a conversation to the shared inbox. Visitor messages go through
 * `bot_messages` (`sender = 'user'`), bot replies go through the ownership-
 * checked `append_bot_message` RPC, and handoffs go through `flag_bot_handoff`.
 */
export async function syncConversation(
  conversation: BotConversation,
  pagePath: string,
): Promise<boolean> {
  if (!supabase || conversation.sample) return false;
  const remoteId = remoteConversationId(conversation.id);
  const synced = readMap(SYNCED_KEY);
  const handoffSyncedMap = readMap(HANDOFF_SYNCED_KEY);

  return syncConversationToBackend(supabase, conversation, pagePath, {
    remoteId,
    syncedMessages: synced,
    handoffSynced: Boolean(handoffSyncedMap[conversation.id]),
    markMessageSynced: (messageId) => {
      synced[messageId] = new Date().toISOString();
      writeMap(SYNCED_KEY, synced);
    },
    markHandoffSynced: (conversationId) => {
      handoffSyncedMap[conversationId] = new Date().toISOString();
      writeMap(HANDOFF_SYNCED_KEY, handoffSyncedMap);
    },
  });
}

/** Staff-only update when marking a conversation resolved or reopened. */
export async function syncConversationStatus(
  sessionKey: string,
  resolved: boolean,
): Promise<boolean> {
  if (!supabase || !sessionKey) return false;
  const { error } = await supabase
    .from('bot_conversations')
    .update({ resolved })
    .eq('session_key', sessionKey);
  return !error;
}

/**
 * One question Aseel could not answer, aggregated centrally.
 *
 * The RPC folds a repeat onto the existing row and bumps `ask_count`, which a
 * plain insert cannot do under the insert-only visitor policy. A project that
 * has not applied the upsert migration yet still records the miss through the
 * fallback insert, so the desk never loses one.
 */
export async function syncMiss(query: string, path: string): Promise<boolean> {
  if (!supabase) return false;
  const tokenKey =
    query
      .toLowerCase()
      .replace(/[^\p{L}\p{N} ]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160) || query.trim().toLowerCase().slice(0, 160) || 'unmatched';
  const pagePath = (path || '/').slice(0, 200);

  const upsert = await supabase.rpc('record_bot_miss', {
    p_token_key: tokenKey,
    p_query: query.slice(0, 500),
    p_page_path: pagePath,
  });
  if (!upsert.error) return true;

  const { error } = await supabase.from('bot_misses').insert({
    token_key: tokenKey,
    query: query.slice(0, 500),
    page_path: pagePath,
    ask_count: 1,
  });
  return !error;
}

/** Soft-resolve a grouped unanswered question in Supabase (staff-only via RLS). */
export async function resolveRemoteBotMiss(
  tokenKey: string,
): Promise<{ ok: boolean; error?: string }> {
  return resolveMissInBackend(supabase, tokenKey);
}

/** Soft-resolve all open unanswered questions in Supabase (staff-only via RLS). */
export async function resolveAllRemoteBotMisses(): Promise<{ ok: boolean; error?: string }> {
  return resolveAllMissesInBackend(supabase);
}

/** Save or update a single knowledge-base entry by ID (staff-only via RLS). */
export async function syncKnowledgeEntry(
  entry: BotEntry,
  sortOrder = 0,
): Promise<{ ok: boolean; remoteId?: string; error?: string }> {
  return saveKnowledgeEntryToBackend(supabase, entry, sortOrder, uuid);
}

/** Delete a single knowledge-base entry by ID (staff-only via RLS). */
export async function deleteRemoteKnowledgeEntry(
  entry: BotEntry,
): Promise<{ ok: boolean; error?: string }> {
  return deleteKnowledgeEntryFromBackend(supabase, entry);
}

/** Pushes the desk's edited knowledge base. Requires a staff session. */
export async function pushKnowledge(entries: BotEntry[]): Promise<boolean> {
  if (!supabase || entries.length === 0) return false;
  let allOk = true;
  for (let index = 0; index < entries.length; index++) {
    const result = await saveKnowledgeEntryToBackend(supabase, entries[index], index, uuid);
    if (!result.ok) allOk = false;
  }
  return allOk;
}

/**
 * The shared mascot configuration. One row, readable by everyone, writable only
 * by a staff session (RLS). A project without the mascot migration simply
 * returns null and the storefront keeps its local configuration.
 */
export interface RemoteMascotConfig {
  settings: Record<string, unknown>;
  homeRequestAt: string | null;
  updatedAt: string | null;
}

export async function pullMascotConfig(): Promise<RemoteMascotConfig | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('mascot_config')
    .select('settings, home_request_at, updated_at')
    .eq('id', 'global')
    .maybeSingle();
  if (error || !data) return null;
  return {
    settings: (data.settings ?? {}) as Record<string, unknown>,
    homeRequestAt: typeof data.home_request_at === 'string' ? data.home_request_at : null,
    updatedAt: typeof data.updated_at === 'string' ? data.updated_at : null,
  };
}

/**
 * Publish the desk's mascot settings. Requires a signed-in staff session; the
 * browser never uses a service-role key and the anon key cannot write.
 */
export async function pushMascotConfig(
  settings: MascotSettings,
): Promise<{ ok: boolean; updatedAt?: string; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured in this build.' };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) {
    return { ok: false, error: 'Sign in with a staff account to publish settings to every device.' };
  }
  const updatedAt = new Date().toISOString();
  const { error } = await supabase.from('mascot_config').upsert(
    {
      id: 'global',
      settings,
      updated_by: user.id,
      updated_at: updatedAt,
    },
    { onConflict: 'id' },
  );
  return error ? { ok: false, error: error.message } : { ok: true, updatedAt };
}

/** Ask every open storefront to fly home. Staff-only through RLS. */
export async function pushMascotHomeRequest(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured in this build.' };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) {
    return { ok: false, error: 'Sign in with a staff account to send this to every device.' };
  }
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('mascot_config')
    .update({ home_request_at: now, updated_at: now, updated_by: user.id })
    .eq('id', 'global');
  return error ? { ok: false, error: error.message } : { ok: true };
}

export interface BotCloudStatus {
  ok: boolean;
  message: string;
  at: string;
}

const BOT_CLOUD_EVENT = 'pawnest:bot-cloud-status';
let botCloudStatus: BotCloudStatus | null = null;

function setBotCloudStatus(next: BotCloudStatus | null): void {
  botCloudStatus = next;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BOT_CLOUD_EVENT));
  }
}

function subscribeBotCloudStatus(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = () => listener();
  window.addEventListener(BOT_CLOUD_EVENT, handler);
  return () => window.removeEventListener(BOT_CLOUD_EVENT, handler);
}

export function useBotCloudStatus(): BotCloudStatus | null {
  return useSyncExternalStore(
    subscribeBotCloudStatus,
    () => botCloudStatus,
    () => null,
  );
}

/** Registers the read-through cache, KB handlers, and miss handlers for the desk. */
export function installCloudSync(): void {
  if (!isSupabaseConfigured) return;
  setKnowledgeSyncHandler((entries) => {
    void pushKnowledge(entries);
  });
  setKnowledgeMutationHandlers({
    onSave: async (entry, sortOrder) => {
      if (!(await hasStaffAccess())) {
        const message = 'Saved locally only — sign in with a staff account to sync knowledge entries.';
        setBotCloudStatus({ ok: false, message, at: new Date().toISOString() });
        return { ok: false, error: message };
      }
      const result = await syncKnowledgeEntry(entry, sortOrder);
      setBotCloudStatus({
        ok: result.ok,
        message: result.ok
          ? 'Knowledge entry synced to Supabase.'
          : `Saved locally only — Supabase sync failed: ${result.error ?? 'Unknown error'}`,
        at: new Date().toISOString(),
      });
      return result;
    },
    onDelete: async (entry) => {
      if (!(await hasStaffAccess())) {
        const message = 'Removed locally only — sign in with a staff account to delete from Supabase.';
        setBotCloudStatus({ ok: false, message, at: new Date().toISOString() });
        return { ok: false, error: message };
      }
      const result = await deleteRemoteKnowledgeEntry(entry);
      setBotCloudStatus({
        ok: result.ok,
        message: result.ok
          ? 'Knowledge entry deleted from Supabase.'
          : `Removed locally only — Supabase delete failed: ${result.error ?? 'Unknown error'}`,
        at: new Date().toISOString(),
      });
      return result;
    },
  });
  setMissMutationHandlers({
    onResolve: async (tokenKey) => {
      if (!(await hasStaffAccess())) return false;
      const result = await resolveRemoteBotMiss(tokenKey);
      if (!result.ok) {
        setBotCloudStatus({
          ok: false,
          message: `Resolved locally only — Supabase update failed: ${result.error ?? 'Unknown error'}`,
          at: new Date().toISOString(),
        });
      }
      return result.ok;
    },
    onClear: async () => {
      if (!(await hasStaffAccess())) return false;
      const result = await resolveAllRemoteBotMisses();
      if (!result.ok) {
        setBotCloudStatus({
          ok: false,
          message: `Cleared locally only — Supabase update failed: ${result.error ?? 'Unknown error'}`,
          at: new Date().toISOString(),
        });
      }
      return result.ok;
    },
  });
  configureCloudReader({
    read: async <T>(key: string): Promise<T | null> => {
      if (key === STORAGE_KEYS.inquiries) {
        const inquiries = await pullInquiries();
        return (inquiries as T | null) ?? null;
      }
      if (key === STORAGE_KEYS.orders) {
        const orders = await pullOrders();
        return (orders as T | null) ?? null;
      }
      return null;
    },
  });
}

// Configure the cache reader and sync handlers as soon as the module is loaded.
installCloudSync();
