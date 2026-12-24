/**
 * Submission boundary for inquiries, order drafts and opt-in capture.
 *
 * Three transports, tried in order, and none of them can cost the shop a lead:
 *
 *   1. `VITE_PAWNEST_SUBMIT_ENDPOINT` — the Edge Function or any intake URL.
 *   2. Supabase anon `INSERT` with RLS, when the project is configured.
 *   3. `fallback` — the record is already in the local cache (written by the
 *      caller), so the UI keeps its WhatsApp handoff, which always works.
 *
 * Failures on a configured transport are queued in an outbox and retried when
 * the browser comes back online or the next submission succeeds.
 */
import type { FollowUpRequest, Inquiry, StoredOrder } from '../types';
import {
  databaseBundleLines,
  databaseOrderLines,
  isValidSaudiPhone as isCanonicalSaudiPhone,
  normalisePhone as normaliseSaudiPhone,
} from './orderWorkflow.mjs';
import { STORAGE_KEYS, driver } from './persistence';
import { isValidGuestToken, recordDatabaseId } from './orderIdentity.mjs';
import { isSupabaseConfigured, supabase } from './supabase';
import {
  DETAIL_SYNC_TIMEOUT_MS,
  ORDER_SAVE_TIMEOUT_MS,
  callWithTimeout,
} from './checkoutHandoff.mjs';
import { canAutoRetryKind, purgeLegacyOrderOutbox } from './outbox.mjs';

export type SubmissionTransport = 'endpoint' | 'supabase' | 'fallback';
export interface SubmissionResult {
  transport: SubmissionTransport;
  ok: boolean;
  error?: string;
  /** Server-generated primary key, when the backend returned one. */
  remoteId?: string;
  /** Human-readable reference echoed back by the intake function. */
  reference?: string;
  /** Whether the failure is worth retrying on the next flush, e.g. a network drop or a 5xx/429. */
  retryable?: boolean;
  /** `reference_taken`: the database already holds this order reference. */
  code?: string;
  /** Explicit outcome; timeout and ambiguous mean the server may have stored the row. */
  status?: 'ok' | 'rejected' | 'timeout' | 'ambiguous';
  errorKind?: 'timeout' | 'transport' | 'server' | 'client';
  ambiguous?: boolean;
  /** Saved row returned by the idempotent submit RPC. */
  authoritativeRow?: Record<string, unknown>;
}

export interface DetailSyncResult {
  ok: boolean;
  outcome: 'ok' | 'rejected' | 'timeout' | 'ambiguous' | 'unavailable';
  reason?: string;
}

export interface ReconcileResult {
  ok: boolean;
  found: boolean;
  row?: Record<string, unknown>;
  reason?: 'timeout' | 'unavailable' | 'not_found' | 'invalid';
}

export type SubmissionKind =
  | 'inquiry'
  | 'order_draft'
  | 'follow_up';

interface SubmissionConfig {
  endpoint: string | null;
  timeoutMs: number;
}

function readEnvEndpoint(): string | null {
  try {
    const value = import.meta.env.VITE_PAWNEST_SUBMIT_ENDPOINT as string | undefined;
    return value && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

let config: SubmissionConfig = {
  endpoint: readEnvEndpoint(),
  timeoutMs: 8000,
};

/* ------------------------------------------------------------------ *
 * Validation — mirrored by the database checks and the Edge Function
 * ------------------------------------------------------------------ */

export function normalisePhone(phone: string): string {
  return normaliseSaudiPhone(phone);
}

export function isValidSaudiPhone(phone: string): boolean {
  return isCanonicalSaudiPhone(phone);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

const clean = (value: string | undefined, max = 4000): string =>
  (value ?? '').trim().slice(0, max);

/* ------------------------------------------------------------------ *
 * Outbox — retried when the connection returns
 * ------------------------------------------------------------------ */

interface OutboxEntry {
  kind: SubmissionKind;
  payload: unknown;
  at: string;
}

function readOutbox(): OutboxEntry[] {
  const stored = driver.read<OutboxEntry[]>(STORAGE_KEYS.outbox, []);
  return Array.isArray(stored) ? stored : [];
}

function writeOutbox(entries: OutboxEntry[]): void {
  driver.write(STORAGE_KEYS.outbox, entries.slice(-50));
}

function enqueue(kind: SubmissionKind, payload: unknown): void {
  // Order drafts never enter the background outbox: only the explicit checkout
  // handoff may store a guest order.
  if (!canAutoRetryKind(kind)) return;
  const key = JSON.stringify({ kind, payload });
  const existing = readOutbox();
  if (existing.some((entry) => JSON.stringify({ kind: entry.kind, payload: entry.payload }) === key)) {
    return;
  }
  writeOutbox([...existing, { kind, payload, at: new Date().toISOString() }]);
}

let flushing = false;

async function flushOutbox(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const purged = purgeLegacyOrderOutbox(readOutbox());
    if (purged.removed > 0) writeOutbox(purged.entries);
    const entries = purged.entries;
    if (entries.length === 0) return;
    const remaining: OutboxEntry[] = [];
    for (const entry of entries) {
      if (!canAutoRetryKind(entry.kind)) continue;
      const result = await deliver(entry.kind, entry.payload);
      if (!result.ok) {
        const error = result.error ?? '';
        if (!result.retryable && !isRetryableError(error)) {
          // terminal client error — drop the outbox entry so the queue does
          // not retry a payload that will only fail again.
          continue;
        }
        remaining.push(entry);
      }
    }
    writeOutbox(remaining);
  } finally {
    flushing = false;
  }
}

function installOutboxFlush(): void {
  if (typeof window === 'undefined') return;
  if ((window as Window & { __pawnestOutbox?: boolean }).__pawnestOutbox) return;
  (window as Window & { __pawnestOutbox?: boolean }).__pawnestOutbox = true;
  window.addEventListener('online', () => {
    void flushOutbox();
  });
}

/* ------------------------------------------------------------------ *
 * Transports
 * ------------------------------------------------------------------ */

function payloadFor(kind: SubmissionKind, payload: unknown): Record<string, unknown> {
  if (kind === 'inquiry') {
    const inquiry = payload as Inquiry;
    return {
      id: inquiry.id,
      name: clean(inquiry.fullName, 120),
      phone: normalisePhone(inquiry.phone),
      email: inquiry.email ? clean(inquiry.email, 200) : null,
      city: inquiry.city ? clean(inquiry.city, 80) : null,
      topic: inquiry.topic ?? inquiry.type,
      item_ref: inquiry.referenceId ? clean(inquiry.referenceId, 120) : null,
      preferred_date: inquiry.preferredDate ?? null,
      message: clean(inquiry.message),
      status: 'new',
      source_page: inquiry.sourcePage ? clean(inquiry.sourcePage, 200) : null,
    };
  }
  if (kind === 'order_draft') {
    const order = payload as StoredOrder;
    return {
      // `databaseId` is the persisted UUID primary key; local `id` stays for
      // device-local lookups and is never sent to the uuid column.
      id: recordDatabaseId(order),
      reference_code: order.reference,
      customer_name: clean(order.customer.fullName, 120),
      customer_phone: normalisePhone(order.customer.phone),
      delivery_zone: order.zoneName.en,
      items_json: {
        lines: databaseOrderLines(order.lines),
        bundleLines: databaseBundleLines(order.bundleLines ?? []),
        deliveryFee: order.deliveryFee,
        total: order.total,
        zoneId: order.zoneId,
        zoneName: order.zoneName,
      },
      subtotal: order.subtotal,
      notes: order.customer.notes ? clean(order.customer.notes) : null,
      // Fulfilment and money are stored as real columns, not only inside the
      // JSON blob, so the desk can filter and export them.
      fulfilment_method: order.fulfilment ?? 'delivery',
      delivery_city: order.delivery?.city ? clean(order.delivery.city, 120) : null,
      delivery_area: order.delivery?.area ? clean(order.delivery.area, 120) : null,
      delivery_address: order.delivery?.address ? clean(order.delivery.address, 500) : null,
      pickup_showroom: order.pickup?.showroom ? clean(order.pickup.showroom, 200) : null,
      pickup_date: order.pickup?.date || null,
      pickup_time: order.pickup?.time ? clean(order.pickup.time, 40) : null,
      delivery_fee: order.deliveryFee,
      discount_amount: order.discountAmount ?? 0,
      // The code, its percentage and the part of the bag it touched are frozen
      // with the order, so a later edit to the rule never changes history.
      promo_code: order.promoCode ?? null,
      promo_percent: order.promoPercent ?? 0,
      eligible_subtotal: order.eligibleSubtotal ?? 0,
      price_snapshot: order.priceSnapshot ?? [],
      total: order.total,
      // Customer paths only ever create a draft or record the handoff; staff
      // confirmation is a separate, authenticated update.
      status: order.status === 'sent_whatsapp' ? 'sent_whatsapp' : 'draft',
      // A customer can never write the payment fields.
      payment_status: 'unpaid',
      source_page: order.sourcePage ? clean(order.sourcePage, 200) : null,
    };
  }
  if (kind === 'follow_up') {
    const followUp = payload as FollowUpRequest;
    return {
      id: recordDatabaseId(followUp),
      name: clean(followUp.name, 120),
      phone: normalisePhone(followUp.phone),
      channel: followUp.channel,
      consent: followUp.consent,
      reference_code: followUp.reference ? clean(followUp.reference, 40) : null,
    };
  }
  return {};
}

function tableFor(kind: SubmissionKind): string | null {
  switch (kind) {
    case 'inquiry':
      return 'inquiries';
    case 'order_draft':
      return 'order_drafts';
    case 'follow_up':
      return 'follow_up_requests';
    default:
      return null;
  }
}

/** The intake URL, only when explicitly configured. There is no dormant function fallback. */
function endpointFor(_kind: SubmissionKind): string | null {
  return config.endpoint;
}

async function postEndpoint(
  kind: SubmissionKind,
  payload: unknown,
): Promise<SubmissionResult | null> {
  if (payload === null || payload === undefined) return null;
  const endpoint = endpointFor(kind);
  if (!endpoint) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const requestBody = payload === undefined ? {} : payload;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ type: kind, payload: requestBody, submittedAt: new Date().toISOString() }),
      signal: controller.signal,
      keepalive: true,
    });
    if (!response.ok) {
      return {
        transport: 'endpoint',
        ok: false,
        error: `HTTP ${response.status}`,
        retryable: isRetryableStatusCode(response.status),
      };
    }
    const body = (await response.json().catch(() => ({}))) as {
      id?: string;
      reference?: string;
      data?: { id?: string; reference?: string };
    };
    return {
      transport: 'endpoint',
      ok: true,
      remoteId: body.id ?? body.data?.id,
      reference: body.reference ?? body.data?.reference,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Request failed';
    return { transport: 'endpoint', ok: false, error: message, retryable: true };
  } finally {
    clearTimeout(timer);
  }
}

/** Columns added by the fulfilment/payment migration. */
const NEW_ORDER_COLUMNS = [
  'fulfilment_method',
  'delivery_city',
  'delivery_area',
  'delivery_address',
  'pickup_showroom',
  'pickup_date',
  'pickup_time',
  'delivery_fee',
  'discount_amount',
  'promo_code',
  'promo_percent',
  'eligible_subtotal',
  'price_snapshot',
  'total',
  'payment_status',
];

function withoutNewOrderColumns(row: Record<string, unknown>): Record<string, unknown> {
  const next = { ...row };
  for (const key of NEW_ORDER_COLUMNS) delete next[key];
  return next;
}

async function insertSupabase(
  kind: SubmissionKind,
  payload: unknown,
): Promise<SubmissionResult | null> {
  const table = tableFor(kind);
  if (!supabase || !table) return null;
  const row = payloadFor(kind, payload);
  try {
    // No `.select()`: the anon role may INSERT but not read these tables, and a
    // RETURNING clause would be denied by RLS. The key is generated here.
    const { error } = await supabase.from(table).insert(row);
    if (error) {
      if (error.code === '23505') {
        // The same draft retried under its own id is already stored: a success.
        // A clash on `reference_code` is a different order holding this number,
        // so this draft was NOT saved and must not be reported as saved.
        if (kind === 'order_draft' && isReferenceConflict(error)) {
          return {
            transport: 'supabase',
            ok: false,
            error: 'reference_taken',
            code: 'reference_taken',
            retryable: false,
          };
        }
        return { transport: 'supabase', ok: true, remoteId: String(row.id ?? '') };
      }
      // The database may not have the newer columns yet. The order is still
      // recorded in full inside `items_json`, so retry without them instead of
      // losing the handoff.
      if (kind === 'order_draft' && (error.code === 'PGRST204' || /column/i.test(error.message))) {
        const legacy = await supabase.from(table).insert(withoutNewOrderColumns(row));
        if (!legacy.error) return { transport: 'supabase', ok: true, remoteId: String(row.id ?? '') };
        if (legacy.error.code === '23505') {
          if (isReferenceConflict(legacy.error)) {
            return {
              transport: 'supabase',
              ok: false,
              error: 'reference_taken',
              code: 'reference_taken',
              retryable: false,
            };
          }
          if (kind === 'order_draft') {
            // A duplicate UUID with an unverified payload must NOT open
            // WhatsApp: the saved row may differ from what the customer sees.
            return {
              transport: 'supabase',
              ok: false,
              error: 'duplicate_unverified',
              code: 'duplicate_unverified',
              status: 'rejected',
              errorKind: 'server',
              retryable: false,
            };
          }
          return { transport: 'supabase', ok: true, remoteId: String(row.id ?? '') };
        }
      }
      return { transport: 'supabase', ok: false, error: error.message, retryable: false };
    }
    return { transport: 'supabase', ok: true, remoteId: String(row.id ?? '') };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Insert failed';
    return {
      transport: 'supabase',
      ok: false,
      status: 'ambiguous',
      error: message,
      errorKind: 'transport',
      retryable: true,
      ambiguous: true,
    };
  }
}

function isReferenceConflict(error: { message?: string; details?: string; hint?: string }): boolean {
  return /reference_code/i.test(`${error.message ?? ''} ${error.details ?? ''} ${error.hint ?? ''}`);
}

function isRetryableStatusCode(status: number): boolean {
  if (status >= 500 && status < 600) return true;
  if (status === 429) return true;
  return false;
}

function isRetryableError(error: string): boolean {
  if (/^HTTP \d+$/.test(error)) {
    const status = Number(error.slice(5));
    if (Number.isNaN(status)) return false;
    if (status >= 500 && status < 600) return true;
    if (status === 429) return true;
    return false;
  }
  if (/fetch|network|abort|timeout|econnrefused|etonconnected|etimedout/i.test(error)) return true;
  return false;
}

async function deliver(kind: SubmissionKind, payload: unknown): Promise<SubmissionResult> {
  const endpointResult = await postEndpoint(kind, payload);
  if (endpointResult?.ok) return endpointResult;

  const supabaseResult = await insertSupabase(kind, payload);
  if (supabaseResult?.ok) return supabaseResult;

  const configured = Boolean(config.endpoint) || isSupabaseConfigured;
  const error = endpointResult?.error ?? supabaseResult?.error;
  const retryable = endpointResult?.retryable ?? supabaseResult?.retryable ?? true;

  if (configured) {
    // Terminal 4xx failures are not queued — they will never succeed on retry.
    // Guest orders are also never queued: a failed or timed-out order needs an
    // explicit handoff retry (fresh quote, reconciliation, database ack).
    if (retryable && canAutoRetryKind(kind)) {
      if (tableFor(kind)) enqueue(kind, payload);
      installOutboxFlush();
    }
    return { transport: 'fallback' as const, ok: false, error, retryable };
  }
  return { transport: 'fallback' as const, ok: false, error: 'No submission backend configured', retryable: false };
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

export async function submitInquiry(inquiry: Inquiry): Promise<SubmissionResult> {
  if (inquiry.fullName.trim().length < 2) {
    return { transport: 'fallback', ok: false, error: 'Name is too short' };
  }
  if (!isValidSaudiPhone(inquiry.phone)) {
    return { transport: 'fallback', ok: false, error: 'Invalid phone number' };
  }
  if (inquiry.email && !isValidEmail(inquiry.email)) {
    return { transport: 'fallback', ok: false, error: 'Invalid email address' };
  }
  return deliver('inquiry', inquiry);
}

function isMissingFunction(error: { code?: string; message?: string } | null | undefined, name: string): boolean {
  if (!error) return false;
  if (error.code === 'PGRST202' || error.code === 'PGRST205' || error.code === '42883') return true;
  const message = String(error.message ?? '');
  return message.includes(name) && /could not find|does not exist|not found/i.test(message);
}

/**
 * Stores one guest order through the idempotent `order_draft_submit` RPC.
 * The UUID is the idempotency key: the function returns the existing saved row
 * without updating it, or inserts once and returns the authoritative row.
 * `reference_taken` is a definite refusal; timeout and transport errors are
 * ambiguous and mean the server may have stored the row.
 */
export async function submitOrderDraft(order: StoredOrder): Promise<SubmissionResult> {
  const databaseId = recordDatabaseId(order);
  if (!databaseId) {
    return {
      transport: 'fallback',
      ok: false,
      error: 'Order databaseId must be a valid UUID',
      status: 'rejected',
      errorKind: 'client',
      retryable: false,
    };
  }
  const guestToken = typeof order.guestAccessToken === 'string' ? order.guestAccessToken.trim() : '';
  if (supabase && isSupabaseConfigured) {
    if (!isValidGuestToken(guestToken)) {
      return {
        transport: 'supabase',
        ok: false,
        error: 'invalid_token',
        code: 'invalid_token',
        status: 'rejected',
        errorKind: 'client',
        retryable: false,
      };
    }
    const row = payloadFor('order_draft', order);
    try {
      const call = await callWithTimeout(
        Promise.resolve(
          supabase.rpc('order_draft_submit', {
            p_id: databaseId,
            p_payload: row,
            p_guest_token: guestToken,
          }),
        ),
        ORDER_SAVE_TIMEOUT_MS,
      );
      if (call.status === 'timeout') {
        return {
          transport: 'supabase',
          ok: false,
          status: 'timeout',
          error: 'timeout',
          code: 'timeout',
          errorKind: 'timeout',
          retryable: true,
          ambiguous: true,
        };
      }
      if (call.status === 'rejected') {
        return {
          transport: 'supabase',
          ok: false,
          status: 'ambiguous',
          error: 'network_error',
          errorKind: 'transport',
          retryable: true,
          ambiguous: true,
        };
      }
      const response = call.value as { data?: unknown; error?: { code?: string; message?: string } | null };
      if (response?.error) {
        if (isMissingFunction(response.error, 'order_draft_submit') || response.error.code === '404') {
          // The guest submit RPC is the only authorized insert path.
          return {
            transport: 'supabase',
            ok: false,
            status: 'rejected',
            error: 'checkout_service_unavailable',
            code: 'checkout_service_unavailable',
            errorKind: 'server',
            retryable: false,
          };
        }
        return {
          transport: 'supabase',
          ok: false,
          status: 'ambiguous',
          error: response.error.message ?? 'rpc_failed',
          errorKind: 'transport',
          retryable: true,
          ambiguous: true,
        };
      }
      const result = (response?.data ?? null) as {
        ok?: boolean;
        outcome?: string;
        code?: string;
        error?: string;
        order?: Record<string, unknown>;
      } | null;
      if (!result || typeof result !== 'object') {
        return {
          transport: 'supabase',
          ok: false,
          status: 'ambiguous',
          error: 'empty_rpc_answer',
          errorKind: 'transport',
          retryable: true,
          ambiguous: true,
        };
      }
      if (result.ok === true && result.order) {
        return {
          transport: 'supabase',
          ok: true,
          status: 'ok',
          remoteId: databaseId,
          authoritativeRow: result.order,
        };
      }
      if (result.code === 'reference_taken' || result.outcome === 'reference_taken') {
        return {
          transport: 'supabase',
          ok: false,
          error: 'reference_taken',
          code: 'reference_taken',
          status: 'rejected',
          errorKind: 'server',
          retryable: false,
        };
      }
      if (result.code === 'unauthorized' || result.code === 'invalid_token' || result.outcome === 'forbidden') {
        return {
          transport: 'supabase',
          ok: false,
          error: 'unauthorized',
          code: result.code ?? 'unauthorized',
          status: 'rejected',
          errorKind: 'server',
          retryable: false,
        };
      }
      return {
        transport: 'supabase',
        ok: false,
        error: result.error ?? result.code ?? 'rejected',
        code: result.code ?? 'rejected',
        status: 'rejected',
        errorKind: 'server',
        retryable: false,
      };
    } catch (error) {
      return {
        transport: 'supabase',
        ok: false,
        status: 'ambiguous',
        error: error instanceof Error ? error.message : 'network_error',
        errorKind: 'transport',
        retryable: true,
        ambiguous: true,
      };
    }
  }
  return deliver('order_draft', order);
}

/**
 * Read-only reconciliation by saved UUID and phone. Used before retrying an
 * ambiguous save so the client adopts an existing row instead of inserting or
 * opening WhatsApp with different totals.
 */
export async function reconcileOrderDraft(order: StoredOrder): Promise<ReconcileResult> {
  const databaseId = recordDatabaseId(order);
  const phone = normalisePhone(order.customer?.phone ?? '');
  const guestToken = typeof order.guestAccessToken === 'string' ? order.guestAccessToken.trim() : '';
  if (!databaseId || !isValidSaudiPhone(phone) || !isValidGuestToken(guestToken)) {
    return { ok: false, found: false, reason: 'invalid' };
  }
  if (!supabase || !isSupabaseConfigured) {
    return { ok: false, found: false, reason: 'unavailable' };
  }
  try {
    const call = await callWithTimeout(
      Promise.resolve(
        supabase.rpc('order_draft_reconcile', {
          p_id: databaseId,
          p_phone: phone,
          p_guest_token: guestToken,
        }),
      ),
      DETAIL_SYNC_TIMEOUT_MS,
    );
    if (call.status === 'timeout') return { ok: false, found: false, reason: 'timeout' };
    if (call.status === 'rejected') return { ok: false, found: false, reason: 'unavailable' };
    const response = call.value as { data?: unknown; error?: { code?: string; message?: string } | null };
    if (response?.error) return { ok: false, found: false, reason: 'unavailable' };
    if (!response?.data) return { ok: true, found: false, reason: 'not_found' };
    return { ok: true, found: true, row: response.data as Record<string, unknown> };
  } catch {
    return { ok: false, found: false, reason: 'unavailable' };
  }
}

/**
 * Pushes corrected details for an order the customer already handed off.
 *
 * The database function only touches the customer-editable fields of an unpaid
 * order whose phone matches; it never accepts a price or a total. The call is
 * bounded: timeout and server refusal are reported separately.
 */
export async function syncOrderDetails(order: StoredOrder): Promise<DetailSyncResult> {
  if (!supabase || !isSupabaseConfigured) {
    return { ok: false, outcome: 'unavailable', reason: 'unavailable' };
  }
  const phone = normalisePhone(order.customer?.phone ?? '');
  const guestToken = typeof order.guestAccessToken === 'string' ? order.guestAccessToken.trim() : '';
  if (!isValidSaudiPhone(phone) || !isValidGuestToken(guestToken)) {
    return { ok: false, outcome: 'rejected', reason: 'invalid_token' };
  }
  try {
    const call = await callWithTimeout(
      Promise.resolve(
        supabase.rpc('update_order_details', {
          p_reference: order.reference,
          p_phone: phone,
          p_guest_token: guestToken,
          p_payload: {
            customer_name: clean(order.customer.fullName, 120),
            notes: order.customer.notes ? clean(order.customer.notes) : null,
            fulfilment: order.fulfilment ?? 'delivery',
            delivery: order.delivery ?? null,
            pickup: order.pickup ?? null,
            zone_id: order.zoneId,
            zone_name: order.zoneName.en,
          },
        }),
      ),
      DETAIL_SYNC_TIMEOUT_MS,
    );
    if (call.status === 'timeout') return { ok: false, outcome: 'timeout', reason: 'timeout' };
    if (call.status === 'rejected') {
      return { ok: false, outcome: 'ambiguous', reason: 'network_error' };
    }
    const response = call.value as { data?: unknown; error?: { code?: string; message?: string } | null };
    if (response?.error) {
      if (isMissingFunction(response.error, 'update_order_details')) {
        return { ok: false, outcome: 'unavailable', reason: 'rpc_unavailable' };
      }
      return { ok: false, outcome: 'rejected', reason: response.error.message ?? 'update_refused' };
    }
    if (response?.data === false) {
      return { ok: false, outcome: 'rejected', reason: 'update_refused' };
    }
    return { ok: true, outcome: 'ok' };
  } catch {
    return { ok: false, outcome: 'ambiguous', reason: 'network_error' };
  }
}

export function submitFollowUp(followUp: FollowUpRequest): Promise<SubmissionResult> {
  if (!recordDatabaseId(followUp)) {
    return Promise.resolve({
      transport: 'fallback',
      ok: false,
      error: 'Follow-up databaseId must be a valid UUID',
      retryable: false,
    });
  }
  return deliver('follow_up', followUp);
}

/** Flushes queued submissions; called once on boot from `App.tsx`. */
export function initSubmissions(): void {
  installOutboxFlush();
  // Remove legacy queued guest orders on boot: they must never be inserted in
  // the background after the customer was told the order was not sent.
  const purged = purgeLegacyOrderOutbox(readOutbox());
  if (purged.removed > 0) writeOutbox(purged.entries);
  if (purged.entries.length > 0 && (config.endpoint || isSupabaseConfigured)) {
    void flushOutbox();
  }
}
