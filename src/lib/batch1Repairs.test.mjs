import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  decidePromoReservation,
  decideQuote,
  saveThenHandoff,
  shouldReleasePromoOnSyncFailure,
  whatsappHandoffAllowed,
  withTimeout,
} from './checkoutHandoff.mjs';
import { syncDraftWithRetries } from './draftSync.mjs';
import { commitStaffOrderChange } from './staffOrderActions.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

const quoteOk = {
  ok: true,
  productSubtotal: 450,
  discount: 50,
  deliveryFee: 25,
  total: 425,
  unitPrices: { 'cage-1': 450 },
  lines: [{ productId: 'cage-1', unitPrice: 450 }],
  missing: [],
};

/* ------------------------------------------------------------------ *
 * P0-01 — both delivery and pickup need a successful server quote
 * ------------------------------------------------------------------ */

test('P0-01: a successful server quote is accepted for delivery and pickup', () => {
  const delivery = decideQuote(quoteOk);
  assert.equal(delivery.ok, true);
  assert.deepEqual(
    {
      subtotal: delivery.numbers.subtotal,
      discount: delivery.numbers.discount,
      deliveryFee: delivery.numbers.deliveryFee,
      total: delivery.numbers.total,
    },
    { subtotal: 450, discount: 50, deliveryFee: 25, total: 425 },
  );

  const pickup = decideQuote({ ...quoteOk, deliveryFee: 0, total: 400 });
  assert.equal(pickup.ok, true);
  assert.equal(pickup.numbers.deliveryFee, 0);
  assert.equal(pickup.numbers.total, 400);
});

test('P0-01: missing, refused, incomplete, malformed or empty quotes block the handoff', () => {
  assert.deepEqual(decideQuote(null), { ok: false, reason: 'quote_unavailable' });
  assert.deepEqual(decideQuote(undefined), { ok: false, reason: 'quote_unavailable' });
  assert.deepEqual(decideQuote({ ok: false, reason: 'missing_delivery_zone' }), {
    ok: false,
    reason: 'missing_delivery_zone',
  });
  assert.deepEqual(decideQuote({ ...quoteOk, ok: false, reason: 'unknown_delivery_zone' }), {
    ok: false,
    reason: 'unknown_delivery_zone',
  });
  assert.equal(decideQuote({ ...quoteOk, missing: ['cage-1'] }).ok, false);
  assert.equal(decideQuote({ ...quoteOk, missing: ['cage-1'] }).reason, 'missing_lines');
  assert.equal(decideQuote({ ...quoteOk, total: undefined }).reason, 'invalid_quote');
  assert.equal(decideQuote({ ...quoteOk, productSubtotal: -1 }).reason, 'invalid_quote');
  assert.equal(decideQuote({ ...quoteOk, deliveryFee: Number.NaN }).reason, 'invalid_quote');
  assert.equal(decideQuote(quoteOk, { hasLines: false }).reason, 'empty_cart');
});

/* ------------------------------------------------------------------ *
 * P1-01 — promo reservation fails closed
 * ------------------------------------------------------------------ */

test('P1-01: promo reservation accepts only a successful answer with a server token', () => {
  assert.deepEqual(decidePromoReservation(null), { ok: false, reason: 'reservation_unavailable' });
  assert.deepEqual(decidePromoReservation(undefined), { ok: false, reason: 'reservation_unavailable' });
  assert.deepEqual(decidePromoReservation({ ok: false, reason: 'usage_limit' }), {
    ok: false,
    reason: 'usage_limit',
  });
  assert.deepEqual(decidePromoReservation({ ok: true }), {
    ok: false,
    reason: 'reservation_unverified',
  });
  assert.deepEqual(decidePromoReservation({ ok: true, token: '   ' }), {
    ok: false,
    reason: 'reservation_unverified',
  });
  assert.deepEqual(decidePromoReservation({ ok: true, token: 'release-token' }), {
    ok: true,
    token: 'release-token',
  });
  assert.equal(decidePromoReservation({ ok: true, token: 't' }, { applied: false }).ok, true);
});

test('P1-01: a timed-out promo RPC returns no answer, which blocks the reservation', async () => {
  const slow = new Promise(() => {});
  const answer = await withTimeout(slow, 20, () => null);
  assert.equal(answer, null);
  assert.equal(decidePromoReservation(answer).ok, false);
  assert.equal(decidePromoReservation(answer).reason, 'reservation_unavailable');
});

test('P1-01: promo release happens only on a definite save refusal, not an ambiguous retry', () => {
  assert.equal(shouldReleasePromoOnSyncFailure({ ok: false, retryable: false }), true);
  assert.equal(shouldReleasePromoOnSyncFailure({ ok: false, retryable: true }), false);
  assert.equal(shouldReleasePromoOnSyncFailure({ ok: false, error: 'timeout' }), false);
  assert.equal(shouldReleasePromoOnSyncFailure({ ok: false, error: 'timeout', retryable: true }), false);
  assert.equal(shouldReleasePromoOnSyncFailure({ ok: false, retryable: false }, { hadStoredOrder: true }), false);
  assert.equal(shouldReleasePromoOnSyncFailure({ ok: true }), false);
  assert.equal(shouldReleasePromoOnSyncFailure(null), false);
});

/* ------------------------------------------------------------------ *
 * P0-03 — database acknowledgement before WhatsApp
 * ------------------------------------------------------------------ */

test('P0-03: WhatsApp is not allowed until the save result is ok', () => {
  assert.equal(whatsappHandoffAllowed(null), false);
  assert.equal(whatsappHandoffAllowed(undefined), false);
  assert.equal(whatsappHandoffAllowed({ ok: false, error: 'timeout' }), false);
  assert.equal(whatsappHandoffAllowed({ ok: false, code: 'reference_taken' }), false);
  assert.equal(whatsappHandoffAllowed({ ok: true }), true);
});

test('P0-03: WhatsApp opens only after the database accepted the order and uses the final reference', async () => {
  const events = [];
  const result = await saveThenHandoff({
    draft: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004' },
    syncDraft: async (draft) => {
      events.push('save:start');
      await Promise.resolve();
      events.push('save:accepted');
      return {
        result: { transport: 'supabase', ok: true, remoteId: UUID_A },
        order: { ...draft, reference: 'PN-26-0005', remoteId: UUID_A },
      };
    },
    buildMessage: (order) => {
      events.push(`message:${order.reference}`);
      return `ref ${order.reference} total 425`;
    },
    openWhatsapp: (message) => {
      events.push(`open:${message}`);
      return true;
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.stage, 'whatsapp');
  assert.equal(result.opened, true);
  assert.equal(result.order.reference, 'PN-26-0005');
  assert.deepEqual(events, [
    'save:start',
    'save:accepted',
    'message:PN-26-0005',
    'open:ref PN-26-0005 total 425',
  ]);
});

test('P0-03: a failed, refused or thrown save never opens WhatsApp', async () => {
  for (const syncDraft of [
    async () => ({ result: { transport: 'supabase', ok: false, error: 'HTTP 503' }, order: { id: 'order-1' } }),
    async () => ({ result: { transport: 'supabase', ok: false, code: 'reference_taken', error: 'reference_taken' }, order: { id: 'order-1' } }),
    async () => {
      throw new Error('network down');
    },
  ]) {
    let opened = 0;
    const result = await saveThenHandoff({
      draft: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004' },
      syncDraft,
      buildMessage: () => 'should not be built',
      openWhatsapp: () => {
        opened += 1;
        return true;
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.stage, 'save');
    assert.equal(opened, 0);
  }
});

test('P0-03: a blocked WhatsApp window is separate from a failed save and the message stays ready', async () => {
  const result = await saveThenHandoff({
    draft: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004' },
    syncDraft: async (draft) => ({
      result: { transport: 'supabase', ok: true, remoteId: UUID_A },
      order: draft,
    }),
    buildMessage: () => 'final message',
    openWhatsapp: () => false,
  });

  assert.equal(result.ok, true);
  assert.equal(result.stage, 'saved');
  assert.equal(result.opened, false);
  assert.equal(result.message, 'final message');
});

test('P0-03: a save that never answers times out and stays blocked', async () => {
  const failures = [];
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0042' },
    submit: () => new Promise(() => {}),
    timeoutMs: 20,
    onFailed: (reference, error) => failures.push(`${reference}:${error}`),
  });

  assert.equal(outcome.result.ok, false);
  assert.equal(outcome.result.error, 'timeout');
  assert.equal(outcome.result.retryable, true);
  assert.deepEqual(failures, ['PN-26-0042:timeout']);

  let opened = 0;
  const handoff = await saveThenHandoff({
    draft: outcome.order,
    syncDraft: async () => outcome,
    buildMessage: () => 'must not build',
    openWhatsapp: () => {
      opened += 1;
      return true;
    },
  });
  assert.equal(handoff.ok, false);
  assert.equal(handoff.stage, 'save');
  assert.equal(opened, 0);
});

test('P0-03: reference conflict renumbers the same row and repoints promo before the retry', async () => {
  const events = [];
  const serverRows = new Map();
  const draft = { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004', promoCode: 'AHSA25' };

  const outcome = await syncDraftWithRetries({
    order: draft,
    submit: async (candidate) => {
      events.push(`submit:${candidate.reference}`);
      if (candidate.reference === 'PN-26-0004') {
        return {
          transport: 'supabase',
          ok: false,
          error: 'reference_taken',
          code: 'reference_taken',
          retryable: false,
        };
      }
      if (!serverRows.has(candidate.databaseId)) serverRows.set(candidate.databaseId, { ...candidate });
      return { transport: 'supabase', ok: true, remoteId: candidate.databaseId };
    },
    referencesInUse: ['PN-26-0001', 'PN-26-0002', 'PN-26-0003', 'PN-26-0004'],
    repointPromo: async (from, to) => {
      events.push(`repoint:${from}->${to}`);
      return true;
    },
    onHandoffRename: (from, to) => events.push(`rename:${from}->${to}`),
    persistRenumber: (id, reference) => ({ ...draft, id, reference }),
    persistRemoteId: (id, remoteId) => events.push(`remote:${id}:${remoteId}`),
    onPending: (reference) => events.push(`pending:${reference}`),
    onSynced: (reference) => events.push(`synced:${reference}`),
    onFailed: () => events.push('failed'),
  });

  assert.equal(outcome.result.ok, true);
  assert.equal(outcome.order.reference, 'PN-26-0005');
  assert.equal(outcome.order.id, 'order-1');
  assert.equal(outcome.order.databaseId, UUID_A);
  assert.equal(serverRows.size, 1);
  assert.equal([...serverRows.values()][0].reference, 'PN-26-0005');
  assert.deepEqual(events, [
    'pending:PN-26-0004',
    'submit:PN-26-0004',
    'repoint:PN-26-0004->PN-26-0005',
    'rename:PN-26-0004->PN-26-0005',
    'pending:PN-26-0005',
    'submit:PN-26-0005',
    'synced:PN-26-0005',
    `remote:order-1:${UUID_A}`,
  ]);
});

test('P0-03: a failed promo repoint stops the retry instead of losing the discount', async () => {
  const events = [];
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0004', promoCode: 'AHSA25' },
    submit: async () => {
      events.push('submit');
      return {
        transport: 'supabase',
        ok: false,
        error: 'reference_taken',
        code: 'reference_taken',
        retryable: false,
      };
    },
    referencesInUse: ['PN-26-0004'],
    repointPromo: async () => false,
    onHandoffRename: () => events.push('rename'),
    persistRenumber: () => {
      events.push('renumber');
      return null;
    },
    onFailed: (reference, error) => events.push(`failed:${reference}:${error}`),
  });

  assert.equal(outcome.result.ok, false);
  assert.equal(outcome.result.code, 'promo_repoint_failed');
  assert.equal(outcome.order.reference, 'PN-26-0004');
  assert.deepEqual(events, ['submit', 'failed:PN-26-0004:promo_repoint_failed']);
});

test('P0-03: a retry with the same UUID never creates a second row', async () => {
  const rows = new Map();
  let attempts = 0;
  const submit = async (candidate) => {
    attempts += 1;
    if (attempts === 1) {
      return { transport: 'supabase', ok: false, error: 'timeout', retryable: true };
    }
    if (!rows.has(candidate.databaseId)) rows.set(candidate.databaseId, { ...candidate });
    return { transport: 'supabase', ok: true, remoteId: candidate.databaseId };
  };
  const draft = { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0042' };

  const first = await syncDraftWithRetries({ order: draft, submit, timeoutMs: 100 });
  assert.equal(first.result.ok, false);
  const second = await syncDraftWithRetries({ order: draft, submit, timeoutMs: 100 });
  assert.equal(second.result.ok, true);
  assert.equal(second.order.databaseId, UUID_A);
  assert.equal(second.result.remoteId, UUID_A);
  assert.equal(rows.size, 1);
  assert.equal(attempts, 2);
});

test('P0-03: a duplicate UUID answer is the same saved order, not a second row', async () => {
  const rows = new Map();
  const draft = { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0042' };
  rows.set(UUID_A, draft);
  let submits = 0;

  const outcome = await syncDraftWithRetries({
    order: draft,
    submit: async (candidate) => {
      submits += 1;
      // submissions.ts treats a 23505 on the same draft UUID as the already-saved row.
      return rows.has(candidate.databaseId)
        ? { transport: 'supabase', ok: true, remoteId: candidate.databaseId }
        : { transport: 'supabase', ok: false, error: 'unexpected', retryable: false };
    },
  });

  assert.equal(outcome.result.ok, true);
  assert.equal(outcome.order.databaseId, UUID_A);
  assert.equal(rows.size, 1);
  assert.equal(submits, 1);
});

test('P0-03: repeated reference conflicts stop after a bounded number of attempts', async () => {
  let submits = 0;
  const failures = [];
  const outcome = await syncDraftWithRetries({
    order: { id: 'order-1', databaseId: UUID_A, reference: 'PN-26-0001' },
    submit: async () => {
      submits += 1;
      return {
        transport: 'supabase',
        ok: false,
        error: 'reference_taken',
        code: 'reference_taken',
        retryable: false,
      };
    },
    referencesInUse: ['PN-26-0001', 'PN-26-0002', 'PN-26-0003'],
    onFailed: (reference, error) => failures.push(`${reference}:${error}`),
  });

  assert.equal(outcome.result.ok, false);
  assert.equal(outcome.result.code, 'reference_taken');
  assert.equal(submits, 3, 'exactly three submit attempts (initial + two renumbers)');
  assert.equal(failures.length, 1);
  assert.match(failures[0], /^PN-26-000[0-9]:reference_taken$/);
});

/* ------------------------------------------------------------------ *
 * P0-02 — staff status and payment updates are server-first
 * ------------------------------------------------------------------ */

test('P0-02: a staff change applies locally only after the server accepted it', async () => {
  const events = [];
  const local = { id: 'order-1', status: 'draft', paymentStatus: 'unpaid' };
  const preview = { ...local, status: 'confirmed' };
  const apply = () => {
    events.push('apply');
    return { ...local, status: preview.status };
  };

  const result = await commitStaffOrderChange({
    preview,
    sync: async (candidate) => {
      events.push(`sync:${candidate.status}`);
      await Promise.resolve();
      events.push('sync:done');
      return true;
    },
    apply,
  });

  assert.equal(result.ok, true);
  assert.equal(result.applied.status, 'confirmed');
  assert.deepEqual(events, ['sync:confirmed', 'sync:done', 'apply']);
});

test('P0-02: a refused or thrown server update leaves the local order unchanged', async () => {
  let applied = 0;
  const local = { id: 'order-1', status: 'confirmed', paymentStatus: 'unpaid' };
  const preview = { ...local, paymentStatus: 'paid' };

  const refused = await commitStaffOrderChange({
    preview,
    sync: async () => false,
    apply: () => {
      applied += 1;
      return preview;
    },
  });
  assert.deepEqual(refused, { ok: false, reason: 'sync_failed' });
  assert.equal(applied, 0);

  const thrown = await commitStaffOrderChange({
    preview,
    sync: async () => {
      throw new Error('offline');
    },
    apply: () => {
      applied += 1;
      return preview;
    },
  });
  assert.deepEqual(thrown, { ok: false, reason: 'sync_failed' });
  assert.equal(applied, 0);

  const notAllowed = await commitStaffOrderChange({
    preview: null,
    sync: async () => true,
    apply: () => {
      applied += 1;
      return preview;
    },
  });
  assert.deepEqual(notAllowed, { ok: false, reason: 'not_allowed' });
  assert.equal(applied, 0);
  assert.equal(local.status, 'confirmed');
  assert.equal(local.paymentStatus, 'unpaid');
});

/* ------------------------------------------------------------------ *
 * Source contracts — the UI uses the tested paths
 * ------------------------------------------------------------------ */

test('P0-01/P0-03/P1-01 source: Cart requires the same server gates for pickup and delivery', () => {
  const cart = read('src/pages/Cart.tsx');
  assert.doesNotMatch(cart, /if \(!isPickup && !serverNumbers\)/);
  assert.doesNotMatch(cart, /reservation && !reservation\.ok/);
  assert.doesNotMatch(cart, /void syncOrderDetails/);
  assert.doesNotMatch(cart, /serverNumbers\?\.(subtotal|deliveryFee|total|discount)/);
  assert.doesNotMatch(cart, /window\.open\(waLink\(finalMessage\)/);
  assert.match(cart, /const quoteDecision = decideQuote\(quote, \{ hasLines: promoSendLines\.length > 0 \}\);/);
  assert.match(cart, /if \(!quoteDecision\.ok\)/);
  assert.match(cart, /const reserved = await reservePromo\(/);
  assert.match(cart, /const promoDecision = decidePromoReservation\(reserved\);/);
  assert.match(cart, /if \(!promoDecision\.ok\)/);
  assert.ok(cart.indexOf('const reserved = await reservePromo(') < cart.indexOf('recordRedemption({'));
  assert.ok(cart.indexOf('await saveThenHandoff({') < cart.indexOf('recordRedemption({'));
  assert.match(cart, /openWhatsapp: \(message\) => openWhatsAppWindow\(waLink\(message\)\)/);
  assert.match(cart, /handoffState/);
  assert.match(cart, /useState<HandoffState>\('idle'\)/);
});

test('P0-03 source: draft save has no fire-and-forget mirror and awaits the sync loop', () => {
  const orders = read('src/lib/orders.ts');
  assert.doesNotMatch(orders, /void mirrorDraft/);
  assert.match(orders, /export async function syncOrderDraft\(order: StoredOrder\): Promise<DraftSyncOutcome>/);
  assert.match(orders, /const outcome = await syncDraftWithRetries\(\{/);
  assert.match(orders, /repointPromo: async \(from, to\) => \{[\s\S]*?hasPromoReservation\(from\)[\s\S]*?repointPromoReservation\(from, to\)/);
  assert.match(orders, /export async function retryOrderSync[\s\S]*?await syncOrderDraft\(order\)/);
});

test('P0-02 source: Admin awaits the server before local status, payment and confirmation', () => {
  const admin = read('src/pages/Admin.tsx');
  const desk = read('src/components/admin/Desk.tsx');
  assert.doesNotMatch(admin, /void syncOrderRecord/);
  assert.equal((admin.match(/await commitStaffOrderChange\(\{/g) ?? []).length, 3);
  assert.match(admin, /previewOrderStatus\(order, status, actor\)/);
  assert.match(admin, /previewOrderPayment\(order, status, actor\)/);
  assert.match(admin, /previewConfirmOrder\(order, actor\)/);
  assert.match(admin, /sync: \(candidate: StoredOrder\) => syncOrderRecord\(candidate\)/);
  assert.match(admin, /apply: \(\) => updateOrderStatus\(order\.id, status, actor\)/);
  assert.match(admin, /apply: \(\) => updateOrderPayment\(order\.id, status, actor\)/);
  assert.match(admin, /apply: \(\) => confirmOrder\(order\.id, actor\)/);

  assert.match(desk, /const run = async \(action: \(\) => Promise<StaffActionResult>\)/);
  assert.match(desk, /const result = await action\(\)/);
  assert.match(desk, /disabled=\{!canManage \|\| busy\}/);
  assert.match(desk, /The shop system did not accept this change\. The order keeps its last saved status and payment state\./);
});

test('P1-01 source: promo RPCs time out as a blocking answer and repoint reports success', () => {
  const promos = read('src/lib/promoCodes.ts');
  assert.match(promos, /withTimeout\(Promise\.resolve\(request\), PROMO_RPC_TIMEOUT_MS, \(\) => null\)/);
  assert.match(
    promos,
    /export async function repointPromoReservation\(from: string, to: string\): Promise<boolean>/,
  );
  assert.match(promos, /if \(!response \|\| response\.error \|\| response\.data === false\) return false;/);
  assert.doesNotMatch(promos, /void repointPromoReservation/);
});
