/**
 * Checkout handoff gates — pure helpers shared by the cart and `node --test`.
 *
 * Rules live here so they can be tested without a browser or Supabase:
 *   1. Both delivery and pickup need a successful server quote.
 *   2. An applied promo needs a successful server reservation with a token.
 *   3. WhatsApp opens only after the database accepted the order.
 *   4. Every network wait is bounded. A timeout is not a server refusal: the
 *      server may still have stored the row, so a timeout never proves "not
 *      saved" and never starts a renumber or a promo release.
 *
 * No DOM, storage or network access lives in this module.
 */

/** Time allowed for one promo RPC before it is treated as a timeout. */
export const PROMO_RPC_TIMEOUT_MS = 12000;

/** Time allowed for one promo release call. */
export const PROMO_RELEASE_TIMEOUT_MS = 8000;

/** Time allowed for one order save attempt before it is treated as a timeout. */
export const ORDER_SAVE_TIMEOUT_MS = 15000;

/** Time allowed for the server quote. */
export const QUOTE_TIMEOUT_MS = 12000;

/** Time allowed for the existing-order detail correction. */
export const DETAIL_SYNC_TIMEOUT_MS = 12000;

/** Time allowed for one staff desk update. */
export const STAFF_UPDATE_TIMEOUT_MS = 12000;

/**
 * Resolves `promise`, or resolves with `onTimeout` after `ms`.
 */
export function withTimeout(promise, ms, onTimeout) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        resolve(typeof onTimeout === 'function' ? onTimeout() : onTimeout);
      } catch (error) {
        reject(error);
      }
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Bounded call that keeps the three outcomes apart:
 *   - `{ status: 'ok', value }`
 *   - `{ status: 'rejected', error }` — the request failed before an answer
 *   - `{ status: 'timeout' }` — no answer in time; the server may have committed.
 */
export async function callWithTimeout(promise, ms) {
  try {
    const value = await withTimeout(Promise.resolve(promise), ms, () => TIMEOUT_MARKER);
    if (value === TIMEOUT_MARKER) return { status: 'timeout' };
    return { status: 'ok', value };
  } catch (error) {
    return { status: 'rejected', error };
  }
}

const TIMEOUT_MARKER = Symbol('pawnest.timeout');

/**
 * Classifies a save result. `timeout` and `ambiguous` mean the server may have
 * stored the order; only a definite `rejected` answer proves it did not.
 */
export function classifySaveResult(result) {
  if (!result || typeof result !== 'object') return { outcome: 'rejected', retryable: false };
  if (result.ok === true) return { outcome: 'ok', retryable: false };
  const code = String(result.code ?? '');
  const error = String(result.error ?? '');
  if (
    result.status === 'timeout' ||
    result.errorKind === 'timeout' ||
    code === 'timeout' ||
    error === 'timeout'
  ) {
    return { outcome: 'timeout', retryable: true };
  }
  if (result.errorKind === 'transport' || result.retryable === true || result.ambiguous === true) {
    return { outcome: 'ambiguous', retryable: true };
  }
  return { outcome: 'rejected', retryable: false };
}

/**
 * Decides whether a server quote may be used for the handoff. Pickup and
 * delivery use the same rule: missing, refused, timed-out, incomplete or
 * malformed quotes block the order. Local preview numbers are never a fallback.
 */
export function decideQuote(quote, { hasLines = true } = {}) {
  if (!hasLines) return { ok: false, reason: 'empty_cart' };
  if (!quote || typeof quote !== 'object') return { ok: false, reason: 'quote_unavailable' };
  if (!quote.ok) return { ok: false, reason: quote.reason || 'quote_refused' };
  if (Array.isArray(quote.missing) && quote.missing.length > 0) {
    return { ok: false, reason: 'missing_lines', missing: quote.missing.slice() };
  }

  const raw = {
    subtotal: quote.productSubtotal,
    discount: quote.discount,
    deliveryFee: quote.deliveryFee,
    total: quote.total,
  };
  const numbers = {
    subtotal: amount(raw.subtotal),
    discount: amount(raw.discount),
    deliveryFee: amount(raw.deliveryFee),
    total: amount(raw.total),
  };
  if (Object.values(numbers).some((value) => value === null)) {
    return { ok: false, reason: 'invalid_quote' };
  }

  return {
    ok: true,
    numbers: {
      subtotal: numbers.subtotal,
      discount: numbers.discount,
      deliveryFee: numbers.deliveryFee,
      total: numbers.total,
      unitPrices:
        quote.unitPrices && typeof quote.unitPrices === 'object' ? quote.unitPrices : {},
      lines: Array.isArray(quote.lines) ? quote.lines : [],
    },
  };
}

const amount = (value) => {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
};

/**
 * Decides whether an applied promo code may continue. `null` (no answer,
 * offline, timeout, RPC error) is a failure, never a pass. A successful answer
 * without a release token is also refused.
 */
export function decidePromoReservation(reservation, { applied = true } = {}) {
  if (!applied) return { ok: true, token: null };
  if (!reservation || typeof reservation !== 'object') {
    return { ok: false, reason: 'reservation_unavailable' };
  }
  if (!reservation.ok) {
    return {
      ok: false,
      reason: reservation.reason || 'promo_refused',
      ...(reservation.timedOut === true ? { timedOut: true } : {}),
    };
  }
  const token = typeof reservation.token === 'string' ? reservation.token.trim() : '';
  if (!token) return { ok: false, reason: 'reservation_unverified' };
  return { ok: true, token };
}

/* ------------------------------------------------------------------ *
 * Explicit hand-off state machine
 *
 * Local draft and saved server order are separate facts. Opening the WhatsApp
 * window is separate from sending the message, and both are separate from the
 * staff confirmation in the desk.
 * ------------------------------------------------------------------ */

export const HANDOFF_STATES = [
  'idle',
  'draft_local',
  'promo_reserved',
  'save_pending',
  'save_uncertain',
  'sync_failed',
  'server_persisted',
  'whatsapp_pending',
  'whatsapp_opened',
];

export const WHATSAPP_READY_STATES = ['whatsapp_pending', 'whatsapp_opened'];
export const SERVER_SAVED_STATES = ['server_persisted', ...WHATSAPP_READY_STATES];

const TRANSITIONS = {
  idle: { start: 'draft_local', reset: 'idle' },
  draft_local: { promo_reserved: 'promo_reserved', save_start: 'save_pending', reset: 'idle' },
  promo_reserved: { save_start: 'save_pending', reset: 'idle' },
  save_pending: {
    save_ok: 'server_persisted',
    save_timeout: 'save_uncertain',
    save_ambiguous: 'save_uncertain',
    save_rejected: 'sync_failed',
    reset: 'idle',
  },
  save_uncertain: {
    reconcile_found: 'server_persisted',
    save_start: 'save_pending',
    save_rejected: 'sync_failed',
    reset: 'idle',
  },
  sync_failed: { save_start: 'save_pending', reset: 'idle' },
  server_persisted: {
    message_ready: 'whatsapp_pending',
    whatsapp_opened: 'whatsapp_opened',
    reset: 'idle',
  },
  whatsapp_pending: { whatsapp_opened: 'whatsapp_opened', reset: 'idle' },
  whatsapp_opened: { reset: 'idle' },
};

/** Returns the next explicit state, or the same state for an unknown event. */
export function nextHandoffState(state, event) {
  const current = HANDOFF_STATES.includes(state) ? state : 'idle';
  return TRANSITIONS[current]?.[event] ?? current;
}

export function isWhatsappReadyState(state) {
  return WHATSAPP_READY_STATES.includes(state);
}

export function isServerSavedState(state) {
  return SERVER_SAVED_STATES.includes(state);
}

/** WhatsApp may open only after the database acknowledged the saved order. */
export function whatsappHandoffAllowed(result) {
  return Boolean(result && result.ok === true);
}

/**
 * A promo reservation is released only when the server definitely refused the
 * order. A timeout or lost response is ambiguous: the server may have stored
 * the order, so the reservation stays until reconciliation proves otherwise.
 * A stored order never loses its reservation.
 */
export function shouldReleasePromoOnSyncFailure(result, { hadStoredOrder = false } = {}) {
  if (hadStoredOrder) return false;
  if (!result || typeof result !== 'object') return false;
  const classified = classifySaveResult(result);
  return classified.outcome === 'rejected';
}

/**
 * Saves the draft to the shared database, checks the authoritative saved
 * totals, then builds the final message and opens WhatsApp — in that order.
 * `openWhatsapp` is never called when the save fails, times out, mismatches or
 * throws. A blocked WhatsApp window is reported separately from a failed save.
 */
export async function saveThenHandoff({
  draft,
  syncDraft,
  buildMessage,
  openWhatsapp,
  validateAuthoritative,
}) {
  let outcome;
  try {
    outcome = await syncDraft(draft);
  } catch (error) {
    return {
      ok: false,
      stage: 'save',
      error: error instanceof Error ? error.message : 'save_failed',
    };
  }

  const result = outcome?.result;
  if (!whatsappHandoffAllowed(result)) {
    return {
      ok: false,
      stage: 'save',
      result,
      order: outcome?.order ?? draft,
      error: result?.code ?? result?.error ?? 'save_failed',
    };
  }

  const order = outcome?.order ?? draft;
  if (typeof validateAuthoritative === 'function') {
    let check;
    try {
      check = validateAuthoritative(order, result);
    } catch {
      check = { ok: false, reason: 'authoritative_check_failed' };
    }
    if (check && check.ok === false) {
      return {
        ok: false,
        stage: 'authoritative',
        result,
        order,
        error: check.reason ?? 'authoritative_mismatch',
        authoritative: check.authoritative,
      };
    }
  }

  let message;
  try {
    message = buildMessage(order);
  } catch {
    return { ok: false, stage: 'message', result, order, error: 'message_failed' };
  }

  let opened = false;
  try {
    opened = Boolean(openWhatsapp(message));
  } catch {
    opened = false;
  }

  return {
    ok: true,
    stage: opened ? 'whatsapp' : 'saved',
    order,
    result,
    message,
    opened,
  };
}
