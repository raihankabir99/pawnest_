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
import { setKnowledgeSyncHandler } from './botStore';
import type { BotCategory, BotConversation, BotEntry, BotMiss, MascotSettings } from './botStore';
import type { CartLine, Inquiry, OrderStatus, StoredOrder } from '../types';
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
import { isSupabaseConfigured, supabase } from './supabase';
import { uuid } from './ids';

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
  'shipped',
  'delivered',
  'cancelled',
]);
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
export async function hasStaffAccess(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) return false;
  const probe = await supabase.from('inquiries').select('id').limit(1);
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

function linesFromItems(items: unknown): {
  lines: CartLine[];
  deliveryFee: number;
  total: number;
  zoneId: string;
  zoneName: string;
} {
  const fallback = { lines: [] as CartLine[], deliveryFee: 0, total: 0, zoneId: '', zoneName: '' };
  if (Array.isArray(items)) {
    return {
      ...fallback,
      lines: items
        .map((item) => item as Partial<CartLine>)
        .filter((line): line is CartLine => typeof line?.productId === 'string')
        .map((line) => ({ productId: line.productId, quantity: num(line.quantity, 1) || 1 })),
    };
  }
  if (items && typeof items === 'object') {
    const record = items as Row;
    const lines = Array.isArray(record.lines) ? record.lines : [];
    return {
      lines: lines
        .map((item) => item as Partial<CartLine>)
        .filter((line): line is CartLine => typeof line?.productId === 'string')
        .map((line) => ({ productId: line.productId, quantity: num(line.quantity, 1) || 1 })),
      deliveryFee: num(record.deliveryFee),
      total: num(record.total),
      zoneId: str(record.zoneId),
      zoneName: str((record.zoneName as Row | undefined)?.en),
    };
  }
  return fallback;
}

function orderFromRow(row: Row): StoredOrder {
  const status = str(row.status, 'draft');
  const items = linesFromItems(row.items_json);
  const subtotal = num(row.subtotal);
  const zoneName = str(row.delivery_zone) || items.zoneName || 'Delivery';
  return {
    id: str(row.id) || `order-${Date.now()}`,
    remoteId: str(row.id) || undefined,
    reference: str(row.reference_code),
    createdAt: str(row.created_at, new Date().toISOString()),
    lines: items.lines,
    subtotal,
    deliveryFee: items.deliveryFee,
    total: items.total || subtotal + items.deliveryFee,
    zoneId: items.zoneId || zoneName,
    zoneName: { en: zoneName },
    status: ORDER_STATUSES.has(status as OrderStatus) ? (status as OrderStatus) : 'draft',
    customer: {
      fullName: str(row.customer_name),
      phone: str(row.customer_phone),
      city: '',
      ...(str(row.notes) ? { notes: str(row.notes) } : {}),
    },
    sourcePage: str(row.source_page) || undefined,
  };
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
  return {
    id: str(row.id) || `kb-${Date.now()}`,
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
    conversation.messages.push({
      id: str(meta.id) || `msg-${str(message.id)}`,
      role: str(message.sender) === 'bot' ? 'bot' : 'visitor',
      text: str(message.text),
      at: str(message.created_at, new Date().toISOString()),
      ...(entryId ? { entryId } : {}),
    });
    if (entryId && !conversation.entryIds.includes(entryId)) {
      conversation.entryIds.push(entryId);
    }
  }

  return [...byConversation.values()];
}

export async function pullMisses(): Promise<BotMiss[] | null> {
  const data = await rows('bot_misses', 'last_seen_at', 100);
  return data ? data.map(missFromRow) : null;
}

export async function pullKnowledge(): Promise<BotEntry[] | null> {
  const data = await rows('kb_entries', 'sort_order', 500);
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

  // Prove the session is actually a staff session: RLS returns an error for a
  // signed-in user without the claim, and the desk must not claim "live".
  const probe = await supabase.from('inquiries').select('id').limit(1);
  if (probe.error) return null;

  const [inquiries, orders, conversations, misses, knowledge] = await Promise.all([
    hydrateFromCloud<Inquiry[]>(STORAGE_KEYS.inquiries, []),
    hydrateFromCloud<StoredOrder[]>(STORAGE_KEYS.orders, []),
    pullConversations(),
    pullMisses(),
    pullKnowledge(),
  ]);

  mergeCloudInquiries(inquiries ?? []);
  mergeCloudOrders(orders ?? []);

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


export async function syncOrderRecord(order: StoredOrder): Promise<boolean> {
  if (!supabase) return false;
  if (order.remoteId) {
    const { error } = await supabase
      .from('order_drafts')
      .update({ status: order.status, notes: order.customer.notes ?? null })
      .eq('id', order.remoteId);
    return !error;
  }
  const remoteId = uuid();
  const { error } = await supabase
    .from('order_drafts')
    .insert({
      id: remoteId,
      reference_code: order.reference,
      customer_name: order.customer.fullName,
      customer_phone: order.customer.phone,
      delivery_zone: order.zoneName.en,
      items_json: {
        lines: order.lines,
        deliveryFee: order.deliveryFee,
        total: order.total,
        zoneId: order.zoneId,
        zoneName: order.zoneName,
      },
      subtotal: order.subtotal,
      notes: order.customer.notes ?? null,
      status: order.status === 'draft' || order.status === 'sent_whatsapp' ? order.status : 'confirmed',
      source_page: order.sourcePage ?? null,
    });
  if (error) return false;
  updateOrder(order.id, { remoteId });
  return true;
}

const SYNCED_KEY = 'pawnest.bot.synced.v1';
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
 * Mirrors a conversation to the shared inbox. Conversations are inserted with a
 * client-generated UUID so the anon INSERT policies need no read-back, and each
 * message is sent at most once.
 */
export async function syncConversation(
  conversation: BotConversation,
  pagePath: string,
): Promise<boolean> {
  if (!supabase || conversation.sample) return false;
  const remoteId = remoteConversationId(conversation.id);
  const summary = conversation.messages
    .slice(-4)
    .map((message) => message.text.replace(/\s+/g, ' ').trim())
    .join(' ')
    .slice(0, 280);

  const conversationResult = await supabase.from('bot_conversations').insert({
    id: remoteId,
    session_key: conversation.id,
    page_path: pagePath,
    needs_human: conversation.needsHuman,
    resolved: conversation.resolved,
    summary,
  });
  if (conversationResult.error && conversationResult.error.code !== '23505') return false;

  const synced = readMap(SYNCED_KEY);
  const unsent = conversation.messages.filter((message) => !synced[message.id]);
  if (unsent.length === 0) return true;

  const payload = unsent.map((message) => ({
    conversation_id: remoteId,
    sender: message.role === 'bot' ? 'bot' : 'user',
    text: message.text,
    meta_json: { id: message.id, ...(message.entryId ? { entryId: message.entryId } : {}) },
  }));
  const { error } = await supabase.from('bot_messages').insert(payload);
  if (error) return false;
  for (const message of unsent) synced[message.id] = new Date().toISOString();
  writeMap(SYNCED_KEY, synced);
  return true;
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

/** Pushes the desk's edited knowledge base. Requires a staff session. */
export async function pushKnowledge(entries: BotEntry[]): Promise<boolean> {
  if (!supabase || entries.length === 0) return false;
  const { error } = await supabase.from('kb_entries').upsert(
    entries.map((entry, index) => ({
      category: entry.category,
      question: entry.question,
      answer: entry.answer,
      keywords_json: entry.keywords,
      active: entry.enabled,
      sort_order: index,
    })),
    { onConflict: 'question' },
  );
  return !error;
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
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured in this build.' };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) {
    return { ok: false, error: 'Sign in with a staff account to publish settings to every device.' };
  }
  const { error } = await supabase.from('mascot_config').upsert(
    {
      id: 'global',
      settings,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Ask every open storefront to fly home. Staff-only through RLS. */
export async function pushMascotHomeRequest(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured in this build.' };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) {
    return { ok: false, error: 'Sign in with a staff account to send this to every device.' };
  }
  const { error } = await supabase
    .from('mascot_config')
    .update({ home_request_at: new Date().toISOString(), updated_by: user.id })
    .eq('id', 'global');
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Registers the read-through cache and the KB push handler for the desk. */
export function installCloudSync(): void {
  if (!isSupabaseConfigured) return;
  setKnowledgeSyncHandler((entries) => {
    void pushKnowledge(entries);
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

// Configure the cache reader and KB push as soon as the module is loaded.
installCloudSync();
