/**
 * Draft sync loop — saves one guest order draft and waits for the real answer.
 *
 * The draft keeps one local id and one database UUID across every attempt, so a
 * retry can never create a second row. When the database says another order
 * already holds the reference, the draft takes the next free number in the
 * same row and the promo reservation moves with it before the next insert.
 *
 * A timeout or lost response is ambiguous: the server may have stored the row.
 * The loop reports it as uncertain, does not renumber, and never auto-releases
 * a promo. The next explicit retry reconciles the saved UUID first.
 *
 * Nothing here touches the DOM, storage or Supabase directly; the caller passes
 * the network and persistence callbacks, so `node --test` covers every path.
 */
import { nextReferenceAttempt, MAX_REFERENCE_ATTEMPTS } from './orderWorkflow.mjs';
import { ORDER_SAVE_TIMEOUT_MS, classifySaveResult, withTimeout } from './checkoutHandoff.mjs';

/**
 * @returns {Promise<{ result: object, order: object, authoritativeRow?: unknown }>} the
 * final server answer and the draft as it now stands (with any new reference or remote id).
 */
export async function syncDraftWithRetries({
  order,
  submit,
  reconcile,
  shouldReconcile = false,
  referencesInUse = [],
  persistRenumber,
  onHandoffRename,
  repointPromo,
  persistRemoteId,
  onApplied,
  onPending,
  onSynced,
  onFailed,
  onUncertain,
  attemptsMade = 0,
  renumberedFrom,
  timeoutMs = ORDER_SAVE_TIMEOUT_MS,
  maxAttempts = MAX_REFERENCE_ATTEMPTS,
}) {
  let current = order;
  let reference = order?.reference;
  let submitsMade = attemptsMade;
  let renamedFrom = renumberedFrom;

  // Reconcile before any insert when the last attempt ended ambiguously. The
  // server answers by UUID + phone: a stored row is adopted, a confirmed miss
  // allows the same UUID to be inserted again, and a timeout stops the loop.
  if (shouldReconcile && typeof reconcile === 'function') {
    let reconciled;
    try {
      reconciled = await reconcile(current);
    } catch {
      reconciled = { found: false, stop: true, result: { transport: 'supabase', ok: false, status: 'timeout', error: 'timeout', errorKind: 'timeout', retryable: true } };
    }
    if (reconciled?.found) {
      const result = reconciled.result ?? { transport: 'supabase', ok: true, remoteId: current?.databaseId };
      const savedOrder = { ...(reconciled.order ?? current), syncState: 'server_persisted' };
      onSynced?.(savedOrder.reference, renamedFrom);
      return { result, order: savedOrder, ...(result.authoritativeRow ? { authoritativeRow: result.authoritativeRow } : {}) };
    }
    if (reconciled?.stop) {
      const result = reconciled.result ?? { transport: 'supabase', ok: false, status: 'timeout', error: 'timeout', errorKind: 'timeout', retryable: true };
      onFailed?.(reference, result.error ?? 'timeout', renamedFrom);
      onUncertain?.(reference, result.error ?? 'timeout', renamedFrom, result);
      return { result, order: current };
    }
  }

  for (;;) {
    onPending?.(reference, renamedFrom);
    submitsMade += 1;

    let result;
    try {
      const request = Promise.resolve().then(() => submit(current));
      result = await withTimeout(request, timeoutMs, () => ({
        transport: 'supabase',
        ok: false,
        status: 'timeout',
        error: 'timeout',
        errorKind: 'timeout',
        retryable: true,
        ambiguous: true,
      }));
    } catch (error) {
      result = {
        transport: 'fallback',
        ok: false,
        status: 'ambiguous',
        error: error instanceof Error ? error.message : 'save_failed',
        errorKind: 'transport',
        retryable: true,
        ambiguous: true,
      };
    }

    if (result?.ok) {
      onSynced?.(reference, renamedFrom);
      let savedOrder = current;
      if (result.remoteId) {
        persistRemoteId?.(current.id, result.remoteId);
        savedOrder = { ...current, remoteId: result.remoteId };
      }
      if (typeof onApplied === 'function') {
        const applied = onApplied(current, result);
        if (applied) savedOrder = applied;
      }
      return {
        result,
        order: savedOrder,
        ...(result.authoritativeRow ? { authoritativeRow: result.authoritativeRow } : {}),
      };
    }

    if (result?.code === 'reference_taken' && current?.reference) {
      const taken = typeof referencesInUse === 'function' ? referencesInUse() : referencesInUse;
      const attempt = nextReferenceAttempt(
        { id: current.id, reference: current.reference },
        taken,
        {
          attemptsMade: submitsMade,
          renumberedFrom: renamedFrom,
          ...(Number.isFinite(maxAttempts) ? { maxAttempts } : {}),
        },
      );

      if (attempt) {
        if (current.promoCode && typeof repointPromo === 'function') {
          let moved = false;
          try {
            moved = await repointPromo(current.reference, attempt.reference);
          } catch {
            moved = false;
          }
          if (moved === 'missing') {
            const failed = {
              ...result,
              ok: false,
              code: 'promo_reservation_missing',
              error: 'promo_reservation_missing',
              retryable: false,
            };
            onFailed?.(current.reference, 'promo_reservation_missing', renamedFrom);
            return { result: failed, order: current };
          }
          if (!moved) {
            const failed = {
              ...result,
              ok: false,
              code: 'promo_repoint_failed',
              error: 'promo_repoint_failed',
              retryable: true,
            };
            onFailed?.(current.reference, 'promo_repoint_failed', renamedFrom);
            return { result: failed, order: current };
          }
        }

        onHandoffRename?.(current.reference, attempt.reference);
        const persisted = persistRenumber?.(current.id, attempt.reference);
        current = persisted ?? { ...current, reference: attempt.reference };
        reference = attempt.reference;
        renamedFrom = attempt.renumberedFrom ?? renamedFrom;
        continue;
      }
    }

    const classified = classifySaveResult(result);
    onFailed?.(reference, result?.code ?? result?.error ?? 'unknown', renamedFrom);
    if (classified.outcome === 'timeout' || classified.outcome === 'ambiguous') {
      onUncertain?.(reference, result?.error ?? result?.code ?? 'unknown', renamedFrom, result);
    }
    return { result, order: current };
  }
}
