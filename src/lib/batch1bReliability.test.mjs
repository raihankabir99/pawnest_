import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  callWithTimeout,
  classifySaveResult,
  decidePromoReservation,
  decideQuote,
  nextHandoffState,
  saveThenHandoff,
  shouldReleasePromoOnSyncFailure,
} from './checkoutHandoff.mjs';
import { syncDraftWithRetries } from './draftSync.mjs';
import {
  authoritativeMismatch,
  commercialSnapshotHash,
  messageInputFromAuthoritativeOrder,
} from './orderSnapshot.mjs';
import { canAutoRetryKind, purgeLegacyOrderOutbox } from './outbox.mjs';
import { commitStaffOrderChange } from './staffOrderActions.mjs';
import { buildOrderMessage } from './orderWorkflow.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

const quote = { subtotal: 100, discount: 10, deliveryFee: 15, total: 105, promoCode: 'AHSA25' };

const savedOrder = {
  id: 'order-local-1',
  databaseId: UUID_A,
  remoteId: UUID_A,
  reference: 'PN-26-0005',
  createdAt: '2026-12-21T08:00:00.000Z',
  lines: [{ productId: 'p1', quantity: 1, key: 'p1' }],
  promoCode: 'AHSA25',
  discountAmount: 10,
  subtotal: 100,
  deliveryFee: 15,
  total: 105,
  zoneId: 'zone-1',
  zoneName: { en: 'Zone', ar: 'منطقة' },
  fulfilment: 'delivery',
  delivery: { city: 'Al Hofuf', area: 'Area', address: 'Street 12345' },
  paymentStatus: 'unpaid',
  status: 'sent_whatsapp',
  customer: { fullName: 'Customer', phone: '0551234567', city: 'Al Hofuf' },
  priceSnapshot: [
    {
      lineType: 'product',
      productId: 'p1',
      quantity: 1,
      unitPrice: 100,
      regularPrice: 100,
      productNameEn: 'Bird Cage',
      productNameAr: 'قفص طيور',
    },
  ],
};

/* 1. Bounded timeouts; timeout is distinct from server rejection ---------- */

test('B1B-01: timeouts are bounded and distinct from ok and rejected', async () => {
  const ok = await callWithTimeout(Promise.resolve('answer'), 50);
  assert.deepEqual(ok, { status: 'ok', value: 'answer' });

  const rejected = await callWithTimeout(Promise.reject(new Error('network down')), 50);
  assert.equal(rejected.status, 'rejected');

  const timeout = await callWithTimeout(new Promise(() => {}), 20);
  assert.deepEqual(timeout, { status: 'timeout' });

  assert.equal(classifySaveResult({ ok: true }).outcome, 'ok');
  assert.equal(classifySaveResult({ ok: false, code: 'reference_taken', retryable: false }).outcome, 'rejected');
  assert.equal(classifySaveResult({ ok: false, status: 'timeout', error: 'timeout' }).outcome, 'timeout');
  assert.equal(classifySaveResult({ ok: false, error: 'HTTP 503', retryable: true }).outcome, 'ambiguous');

  const timedOutQuote = decideQuote({ ok: false, reason: 'timeout' });
  assert.deepEqual(timedOutQuote, { ok: false, reason: 'timeout' });
  assert.notEqual(timedOutQuote.reason, 'quote_refused');
});

test('B1B-01 source: quote, detail sync, promo RPC and Admin updates all use bounded timeouts', () => {
  const pricing = read('src/lib/productDiscounts.ts');
  const submissions = read('src/lib/submissions.ts');
  const cloud = read('src/lib/cloud.ts');
  const promos = read('src/lib/promoCodes.ts');

  assert.match(pricing, /callWithTimeout\(/);
  assert.match(pricing, /QUOTE_TIMEOUT_MS/);
  assert.match(submissions, /DETAIL_SYNC_TIMEOUT_MS/);
  assert.match(submissions, /ORDER_SAVE_TIMEOUT_MS/);
  assert.match(submissions, /callWithTimeout\(/);
  assert.match(cloud, /STAFF_UPDATE_TIMEOUT_MS/);
  assert.match(cloud, /callWithTimeout\(/);
  assert.match(promos, /PROMO_RELEASE_TIMEOUT_MS/);
  assert.match(promos, /timedOut: true/);
});

/* 2. Timeout never renumbers, auto-releases or invents a new UUID ------- */

test('B1B-02: a timeout keeps the same UUID/reference and never renumbers or releases', async () => {
  const events = [];
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004', promoCode: 'AHSA25' },
    submit: () => new Promise(() => {}),
    timeoutMs: 20,
    repointPromo: async () => {
      events.push('repoint');
      return true;
    },
    persistRenumber: () => {
      events.push('renumber');
      return null;
    },
    onUncertain: (reference, error) => events.push(`uncertain:${reference}:${error}`),
    onFailed: (reference, error) => events.push(`failed:${reference}:${error}`),
  });

  assert.equal(outcome.result.ok, false);
  assert.equal(outcome.result.status, 'timeout');
  assert.equal(outcome.result.ambiguous, true);
  assert.equal(outcome.order.reference, 'PN-26-0004');
  assert.equal(outcome.order.databaseId, UUID_A);
  assert.deepEqual(events, [
    'failed:PN-26-0004:timeout',
    'uncertain:PN-26-0004:timeout',
  ]);
  assert.equal(shouldReleasePromoOnSyncFailure(outcome.result), false);
  assert.equal(shouldReleasePromoOnSyncFailure({ ok: false, code: 'reference_taken', retryable: false }), true);
});

/* 3. Stable UUID and reconcile before retrying an ambiguous insert ------- */

test('B1B-03: an uncertain retry reconciles by UUID first and adopts the saved row without inserting', async () => {
  let submits = 0;
  let reconciles = 0;
  const outcome = await syncDraftWithRetries({
    order: {
      id: 'order-1',
      databaseId: UUID_A,
      reference: 'PN-26-0004',
      syncState: 'save_uncertain',
      customer: { phone: '0551234567' },
    },
    shouldReconcile: true,
    reconcile: async () => {
      reconciles += 1;
      return {
        found: true,
        result: { transport: 'supabase', ok: true, remoteId: UUID_A, authoritativeRow: { id: UUID_A } },
        order: savedOrder,
      };
    },
    submit: async () => {
      submits += 1;
      return { transport: 'supabase', ok: true, remoteId: UUID_A };
    },
  });

  assert.equal(reconciles, 1);
  assert.equal(submits, 0);
  assert.equal(outcome.result.ok, true);
  assert.equal(outcome.order.reference, 'PN-26-0005');
  assert.equal(outcome.order.syncState, 'server_persisted');
});

test('B1B-03: a confirmed reconcile miss retries with the same UUID, never a new one', async () => {
  const submittedIds = [];
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004', syncState: 'save_uncertain' },
    shouldReconcile: true,
    reconcile: async () => ({ found: false }),
    submit: async (candidate) => {
      submittedIds.push(candidate.databaseId);
      return {
        transport: 'supabase',
        ok: true,
        remoteId: candidate.databaseId,
        authoritativeRow: { id: candidate.databaseId, reference_code: candidate.reference },
      };
    },
  });

  assert.equal(outcome.result.ok, true);
  assert.deepEqual(submittedIds, [UUID_A]);
});

test('B1B-03: a reconcile timeout blocks the retry instead of inserting again', async () => {
  let submits = 0;
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004', syncState: 'save_uncertain' },
    shouldReconcile: true,
    reconcile: async () => ({
      found: false,
      stop: true,
      result: {
        transport: 'supabase',
        ok: false,
        status: 'timeout',
        error: 'timeout',
        code: 'timeout',
        errorKind: 'timeout',
        retryable: true,
      },
    }),
    submit: async () => {
      submits += 1;
      return { transport: 'supabase', ok: true };
    },
  });

  assert.equal(submits, 0);
  assert.equal(outcome.result.ok, false);
  assert.equal(outcome.result.status, 'timeout');
});

/* 4. Outbox safety ------------------------------------------------------- */

test('B1B-04: guest orders never enter or flush through the background outbox', () => {
  assert.equal(canAutoRetryKind('order_draft'), false);
  assert.equal(canAutoRetryKind('inquiry'), true);
  assert.equal(canAutoRetryKind('follow_up'), true);

  const queued = [
    { kind: 'order_draft', payload: { reference: 'PN-26-0001' } },
    { kind: 'inquiry', payload: { name: 'A' } },
    { kind: 'follow_up', payload: { reference: 'PN-26-0002' } },
    { kind: 'order_draft', payload: { reference: 'PN-26-0003' } },
  ];
  const purged = purgeLegacyOrderOutbox(queued);
  assert.equal(purged.removed, 2);
  assert.deepEqual(purged.entries.map((entry) => entry.kind), ['inquiry', 'follow_up']);

  const submissions = read('src/lib/submissions.ts');
  assert.match(submissions, /if \(!canAutoRetryKind\(kind\)\) return;/);
  assert.match(submissions, /if \(retryable && canAutoRetryKind\(kind\)\)/);
  assert.match(submissions, /initSubmissions\(\): void \{[\s\S]*?purgeLegacyOrderOutbox\(readOutbox\(\)\)/);
  assert.match(submissions, /async function flushOutbox[\s\S]*?purgeLegacyOrderOutbox/);
});

/* 5. Promo reservation TTL, atomic release/repoint and usage -------------- */

test('B1B-05: promo decisions keep timeout distinct and block on missing token', () => {
  assert.deepEqual(decidePromoReservation({ ok: false, reason: 'timeout', timedOut: true }), {
    ok: false,
    reason: 'timeout',
    timedOut: true,
  });
  assert.equal(decidePromoReservation({ ok: false, reason: 'timeout', timedOut: true }).timedOut, true);
  assert.equal(decidePromoReservation({ ok: false, reason: 'usage_limit' }).timedOut, undefined);
  assert.equal(decidePromoReservation({ ok: true, token: 't' }).ok, true);
});

test('B1B-05 source: server promo lifetime, release and repoint are token/TTL bound', () => {
  const migration = read('supabase/migrations/20261221090000_batch1b_reliability.sql');
  const promos = read('src/lib/promoCodes.ts');

  assert.match(migration, /add column if not exists expires_at timestamptz/);
  assert.match(migration, /add column if not exists consumed_at timestamptz/);
  assert.match(migration, /v_expires timestamptz := now\(\) \+ interval '24 hours'/);
  assert.match(migration, /perform public\.promo_cleanup_expired\(\);/);
  assert.match(migration, /reference_used/);
  assert.match(migration, /reference_in_use/);
  // Release is token-bound and unconsumed; no fixed 24h created_at cutoff.
  const releaseStart = migration.indexOf('create or replace function public.promo_release');
  const releaseEnd = migration.indexOf('create or replace function public.promo_repoint');
  const release = migration.slice(releaseStart, releaseEnd);
  assert.match(release, /release_token = p_token/);
  assert.match(release, /consumed_at is null/);
  assert.doesNotMatch(release, /created_at > now\(\) - interval '24 hours'/);
  // Repoint is atomic for old reference + token + unconsumed + unexpired.
  const repointStart = migration.indexOf('create or replace function public.promo_repoint');
  const repointEnd = migration.indexOf('2. Order insert checks');
  const repoint = migration.slice(repointStart, repointEnd);
  assert.match(repoint, /order_reference = p_old_reference/);
  assert.match(repoint, /release_token = p_token/);
  assert.match(repoint, /consumed_at is null/);
  assert.match(repoint, /expires_at > now\(\)/);
  // Insert rejects missing/expired/consumed reservations and consumes once.
  assert.match(migration, /Promo reservation not found/);
  assert.match(migration, /Promo reservation expired/);
  assert.match(migration, /Promo reservation already used/);
  assert.match(migration, /set consumed_at = now\(\)/);
  assert.match(migration, /create trigger order_drafts_a_promo_reservation/);
  assert.match(migration, /create trigger order_drafts_consume_promo/);
  // Usage counts active/consumed redemptions, not stale used_count.
  assert.match(migration, /r\.consumed_at is not null or r\.expires_at > now\(\)/);
  // Client release is awaited with final reference/token and blocks on pending.
  assert.match(promos, /PENDING_RELEASE_KEY/);
  assert.match(promos, /hasPendingPromoRelease/);
  assert.match(promos, /retryPendingPromoRelease/);
  assert.match(promos, /writePendingRelease\(\{ reference, token: proof/);
  const cart = read('src/pages/Cart.tsx');
  assert.doesNotMatch(cart, /void releasePromo/);
  assert.match(cart, /const released = await releasePromo\(failedOrder\.reference, reservedToken\)/);
  assert.match(cart, /if \(hasPendingPromoRelease\(\)\)/);
});

/* 6. Immutable snapshot, explicit new attempt and authoritative message -- */

test('B1B-06: cart/promo changes create a different commercial snapshot hash', () => {
  const base = {
    lines: [{ productId: 'p1', quantity: 1, options: { size: 'small' } }],
    bundleLines: [],
    promoCode: 'AHSA25',
    fulfilment: 'delivery',
    zoneId: 'zone-1',
  };
  const baseHash = commercialSnapshotHash(base);
  assert.notEqual(commercialSnapshotHash({ ...base, lines: [{ productId: 'p1', quantity: 2, options: { size: 'small' } }] }), baseHash);
  assert.notEqual(commercialSnapshotHash({ ...base, promoCode: null }), baseHash);
  assert.notEqual(commercialSnapshotHash({ ...base, fulfilment: 'pickup' }), baseHash);
  assert.equal(commercialSnapshotHash(base), baseHash);
});

test('B1B-06: authoritative mismatch blocks when saved totals differ from the quote', () => {
  assert.equal(authoritativeMismatch(quote, savedOrder), null);
  assert.equal(
    authoritativeMismatch({ ...quote, total: 80 }, savedOrder),
    'total_changed',
  );
  assert.equal(
    authoritativeMismatch({ ...quote, promoCode: null }, savedOrder),
    'promo_changed',
  );
  assert.equal(authoritativeMismatch(quote, null), 'authoritative_missing');
});

test('B1B-06: WhatsApp message uses the saved authoritative row, not the local quote', () => {
  const input = messageInputFromAuthoritativeOrder(
    { ...savedOrder, total: 105, subtotal: 100 },
    { lang: 'en' },
  );
  assert.equal(input.reference, 'PN-26-0005');
  assert.equal(input.total, 105);
  assert.equal(input.lines[0].name, 'Bird Cage');
  assert.equal(input.lines[0].unitPrice, 100);
  const message = buildOrderMessage(input, 'en', (value) => `${value} SAR`);
  assert.match(message, /Reference: PN-26-0005/);
  assert.match(message, /Total: 105 SAR/);
  assert.doesNotMatch(message, /Total: 80 SAR/);
});

test('B1B-06: authoritative mismatch prevents WhatsApp from opening', async () => {
  let opened = 0;
  const result = await saveThenHandoff({
    draft: savedOrder,
    syncDraft: async (draft) => ({
      result: { transport: 'supabase', ok: true, remoteId: UUID_A, authoritativeRow: { id: UUID_A } },
      order: { ...draft, total: 105 },
    }),
    validateAuthoritative: () => ({ ok: false, reason: 'total_changed', authoritative: { total: 105 } }),
    buildMessage: () => {
      throw new Error('message must not be built');
    },
    openWhatsapp: () => {
      opened += 1;
      return true;
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.stage, 'authoritative');
  assert.equal(result.error, 'total_changed');
  assert.equal(opened, 0);
});

test('B1B-06 source: handoff persists identity before network, blocks changed snapshot and builds from saved order', () => {
  const cart = read('src/pages/Cart.tsx');
  const orders = read('src/lib/orders.ts');
  const snapshot = read('src/lib/orderSnapshot.mjs');

  // No silent reference substitution in saveOrderDraft.
  assert.doesNotMatch(orders, /input\.reference && !existing\.some/);
  assert.match(orders, /const reference = input\.reference \?\? nextOrderReference\(existing\);/);
  // Attempt memo is written before saveThenHandoff for new drafts and existing orders.
  const memoBeforeSave = cart.indexOf('rememberHandoffReference(bagSignature, draft.reference');
  assert.ok(memoBeforeSave > -1);
  assert.ok(memoBeforeSave < cart.lastIndexOf('await saveThenHandoff({'));
  assert.match(cart, /existingHash !== commercialHash/);
  assert.match(cart, /reconcileOrderDraft\(existing\)/);
  assert.match(cart, /const plannedReference = existing \? existing\.reference : resolvePlannedReference\(\);/);
  // Authoritative validation and message always come from the saved order.
  assert.match(cart, /validateAuthoritative: \(finalOrder\) =>/);
  assert.match(cart, /authoritativeMismatch\(/);
  assert.match(cart, /messageInputFromAuthoritativeOrder\(finalOrder/);
  assert.match(cart, /It differs from the earlier quote, so WhatsApp was not opened/);
  assert.match(snapshot, /export function messageInputFromAuthoritativeOrder/);

  // State machine keeps local/failed/saved/WhatsApp states separate.
  assert.equal(nextHandoffState('save_pending', 'save_timeout'), 'save_uncertain');
  assert.equal(nextHandoffState('save_pending', 'save_rejected'), 'sync_failed');
  assert.equal(nextHandoffState('save_uncertain', 'reconcile_found'), 'server_persisted');
  assert.equal(nextHandoffState('server_persisted', 'message_ready'), 'whatsapp_pending');
  assert.equal(nextHandoffState('whatsapp_pending', 'whatsapp_opened'), 'whatsapp_opened');
  assert.equal(nextHandoffState('save_uncertain', 'whatsapp_opened'), 'save_uncertain');
});

/* 7. Admin concurrency, version check, audit events and stock idempotency -- */

test('B1B-07 source: migration adds version, audit events, optimistic RPC and removes direct staff update', () => {
  const migration = read('supabase/migrations/20261221090000_batch1b_reliability.sql');

  assert.match(migration, /add column if not exists version integer not null default 1/);
  assert.match(migration, /new\.version := coalesce\(old\.version, 0\) \+ 1/);
  assert.match(migration, /drop policy if exists order_drafts_staff_update/);
  assert.match(migration, /create table if not exists public\.order_events/);
  assert.match(migration, /unique \(order_id, mutation_id, action\)/);
  assert.match(migration, /grant select on public\.order_events to authenticated/);
  assert.doesNotMatch(migration, /grant (insert|update|delete)[^;]*on public\.order_events/i);
  assert.match(migration, /create or replace function public\.staff_order_apply/);
  assert.match(migration, /from public\.order_drafts where id = p_order_id for update/);
  assert.match(migration, /where e\.order_id = p_order_id and e\.mutation_id = p_mutation_id/);
  assert.match(migration, /v_order\.version is distinct from p_expected_version/);
  assert.match(migration, /'code', 'conflict'/);
  assert.match(migration, /insert into public\.order_events/);
  assert.match(migration, /coalesce\(status_history, '\[\]'::jsonb\) \|\| jsonb_build_array\(v_event\)/);
  assert.match(migration, /payment_history = coalesce\(payment_history/);
  assert.match(migration, /create or replace function public\.staff_order_create/);
  // Existing stock deduction guard stays in place and is triggered once.
  const orderMigration = read('supabase/migrations/20261215091000_catalog_server_pricing_and_orders.sql');
  assert.match(orderMigration, /if exists \(select 1 from public\.order_stock_allocations where order_id = p_order_id\) then\s+return;/);
});

test('B1B-07: staff change failure/conflict/timeout never mutates local order', async () => {
  let applied = 0;
  const preview = { ...savedOrder, status: 'confirmed', pendingStaffAction: 'confirm' };

  for (const syncResult of [
    { ok: false, reason: 'conflict' },
    { ok: false, reason: 'timeout' },
    { ok: false, reason: 'sync_failed' },
  ]) {
    const result = await commitStaffOrderChange({
      preview,
      sync: async () => syncResult,
      apply: () => {
        applied += 1;
        return preview;
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, syncResult.reason);
  }
  assert.equal(applied, 0);

  const success = await commitStaffOrderChange({
    preview,
    sync: async () => ({ ok: true, order: { ...savedOrder, status: 'confirmed', version: 3 } }),
    apply: (sync) => ({ applied: true, version: sync?.order?.version }),
  });
  assert.equal(success.ok, true);
  assert.equal(success.applied.version, 3);
  assert.equal(success.result.order.status, 'confirmed');
});

test('B1B-07 source: cloud uses staff RPC with timeout/conflict and Desk shows distinct messages', () => {
  const cloud = read('src/lib/cloud.ts');
  const desk = read('src/components/admin/Desk.tsx');
  const admin = read('src/pages/Admin.tsx');

  assert.match(cloud, /supabase\.rpc\('staff_order_apply'/);
  assert.match(cloud, /supabase\.rpc\('staff_order_create'/);
  assert.match(cloud, /p_expected_version:/);
  assert.match(cloud, /p_mutation_id: mutationId/);
  assert.match(cloud, /reason: 'conflict'/);
  assert.match(cloud, /reason: 'timeout'/);
  assert.match(cloud, /callWithTimeout\(/);
  // Legacy fallback stays only when the RPC is missing.
  assert.match(cloud, /if \(isMissingCloudFunction\(response\.error, 'staff_order_apply'\)\)/);
  assert.match(desk, /result\?\.reason === 'conflict'/);
  assert.match(desk, /result\?\.reason === 'timeout'/);
  assert.match(desk, /The shop system did not accept this change\. The order keeps its last saved status and payment state\./);
  assert.match(admin, /outcome\.reason === 'conflict'/);
  assert.match(admin, /outcome\.reason === 'timeout'/);
});

/* 8. Reference conflict: exact three attempts and one logical draft ------ */

test('B1B-08: two reference conflicts then success use exactly three submits and one UUID', async () => {
  const refs = ['PN-26-0004', 'PN-26-0005', 'PN-26-0006'];
  const submitted = [];
  const stored = new Map();
  let n = 0;
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: refs[0] },
    submit: async (candidate) => {
      submitted.push(candidate.reference);
      n += 1;
      if (n <= 2) {
        return {
          transport: 'supabase',
          ok: false,
          code: 'reference_taken',
          error: 'reference_taken',
          status: 'rejected',
          retryable: false,
        };
      }
      stored.set(candidate.databaseId, { ...candidate });
      return {
        transport: 'supabase',
        ok: true,
        status: 'ok',
        remoteId: candidate.databaseId,
        authoritativeRow: { id: candidate.databaseId, reference_code: candidate.reference },
      };
    },
    referencesInUse: ['PN-26-0001', 'PN-26-0002', 'PN-26-0003'],
    persistRenumber: (id, reference) => ({ id: 'order-1', databaseId: UUID_A, reference }),
  });

  assert.equal(outcome.result.ok, true);
  assert.deepEqual(submitted, ['PN-26-0004', 'PN-26-0005', 'PN-26-0006']);
  assert.equal(stored.size, 1);
  assert.equal([...stored.values()][0].databaseId, UUID_A);
  assert.equal([...stored.values()][0].reference, 'PN-26-0006');
});

test('B1B-08: after three conflicts the loop stops at exactly three submits', async () => {
  let submits = 0;
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0001' },
    submit: async () => {
      submits += 1;
      return {
        transport: 'supabase',
        ok: false,
        code: 'reference_taken',
        error: 'reference_taken',
        status: 'rejected',
        retryable: false,
      };
    },
    referencesInUse: ['PN-26-0001', 'PN-26-0002', 'PN-26-0003', 'PN-26-0004'],
    persistRenumber: (id, reference) => ({ id: 'order-1', databaseId: UUID_A, reference }),
  });

  assert.equal(submits, 3);
  assert.equal(outcome.result.ok, false);
  assert.equal(outcome.result.code, 'reference_taken');
  assert.equal(submits, 3);
  assert.equal(outcome.order.reference, 'PN-26-0006');
});

/* 9. Legacy promo draft has a clear path, not an infinite block ---------- */

test('B1B-09: a promo draft without a local reservation fails clearly instead of renumbering', async () => {
  const events = [];
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004', promoCode: 'AHSA25' },
    submit: async () => {
      events.push('submit');
      return {
        transport: 'supabase',
        ok: false,
        code: 'reference_taken',
        error: 'reference_taken',
        status: 'rejected',
        retryable: false,
      };
    },
    referencesInUse: ['PN-26-0004'],
    repointPromo: async () => 'missing',
    persistRenumber: () => {
      events.push('renumber');
      return null;
    },
    onFailed: (reference, error) => events.push(`failed:${reference}:${error}`),
  });

  assert.equal(outcome.result.ok, false);
  assert.equal(outcome.result.code, 'promo_reservation_missing');
  assert.equal(outcome.result.retryable, false);
  assert.equal(outcome.order.reference, 'PN-26-0004');
  assert.deepEqual(events, ['submit', 'failed:PN-26-0004:promo_reservation_missing']);
});

/* 10. WhatsApp popup blocked stays saved with a ready message ------------ */

test('B1B-10: a blocked WhatsApp window keeps the saved order and final message ready', async () => {
  const result = await saveThenHandoff({
    draft: savedOrder,
    syncDraft: async (draft) => ({
      result: { transport: 'supabase', ok: true, remoteId: UUID_A },
      order: draft,
    }),
    buildMessage: (order) => `saved ${order.reference} ${order.total}`,
    openWhatsapp: () => false,
  });

  assert.equal(result.ok, true);
  assert.equal(result.stage, 'saved');
  assert.equal(result.opened, false);
  assert.equal(result.message, 'saved PN-26-0005 105');
});

/* 11. Reconcile helper contract in submissions.ts ------------------------ */

test('B1B-11 source: guest submit uses idempotent RPC, read-only reconcile and explicit timeout codes', () => {
  const submissions = read('src/lib/submissions.ts');
  assert.match(submissions, /supabase\.rpc\('order_draft_submit'/);
  assert.match(submissions, /supabase\.rpc\('order_draft_reconcile'/);
  assert.match(submissions, /p_id: databaseId,\s*p_payload: row,\s*p_guest_token: guestToken/);
  assert.match(submissions, /p_id: databaseId,\s*p_phone: phone,\s*p_guest_token: guestToken/);
  assert.match(submissions, /authoritativeRow: result\.order/);
  assert.match(submissions, /status: 'timeout'/);
  assert.match(submissions, /errorKind: 'timeout'/);
  // A duplicate UUID without the authoritative row is not treated as success.
  assert.match(submissions, /duplicate_unverified/);
  // Still no automatic order draft enqueue.
  assert.doesNotMatch(submissions, /enqueue\('order_draft'/);
});

/* 12. Legacy order readback keeps version and payment audit -------------- */

test('B1B-12 source: order readback maps version/payment_history and local id stays stable', () => {
  const readback = read('src/lib/orderReadback.mjs');
  assert.match(readback, /const version = Number\.isFinite\(Number\(row\.version\)\)/);
  assert.match(readback, /payment_history/);
  assert.match(readback, /export function authoritativeOrderFromRow/);
  assert.match(readback, /id: current\.id \?\? merged\.id/);
  assert.match(readback, /syncState: 'server_persisted'/);
  const orders = read('src/lib/orders.ts');
  assert.match(orders, /reconcileOrderDraft\(/);
  assert.match(orders, /shouldReconcile/);
  assert.match(orders, /syncState: 'save_uncertain'/);
  assert.match(orders, /resolvePlannedReference/);
});
