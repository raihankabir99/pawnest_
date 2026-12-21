/**
 * Staff order changes — server first, local second.
 *
 * The desk may only change its local order status or payment state after the
 * shared database accepted the change. If the save fails or throws, the local
 * order stays at its last confirmed state and the caller shows an error.
 */

/**
 * Runs one staff change: server first, local second. A refused, conflicted,
 * timed-out or thrown server answer never changes the local order.
 *
 * @param {{ preview: object | null, sync: (order: object) => Promise<boolean | { ok: boolean, reason?: string, order?: object }>, apply?: (syncResult?: object) => object | null }} input
 * @returns {Promise<{ ok: boolean, reason?: 'not_allowed' | 'sync_failed' | 'apply_failed' | 'timeout' | 'conflict' | string, applied?: object, result?: object }>}
 */
export async function commitStaffOrderChange({ preview, sync, apply }) {
  if (!preview) return { ok: false, reason: 'not_allowed' };

  let syncResult = null;
  if (typeof sync === 'function') {
    try {
      syncResult = await sync(preview);
    } catch {
      syncResult = { ok: false, reason: 'sync_failed' };
    }
  }

  const accepted = typeof syncResult === 'boolean' ? syncResult : Boolean(syncResult?.ok);
  if (!accepted) {
    const reason =
      syncResult && typeof syncResult === 'object' && typeof syncResult.reason === 'string'
        ? syncResult.reason
        : 'sync_failed';
    return { ok: false, reason };
  }

  let applied = null;
  try {
    applied =
      typeof apply === 'function'
        ? apply(syncResult && typeof syncResult === 'object' ? syncResult : undefined)
        : null;
  } catch {
    applied = null;
  }
  if (!applied) return { ok: false, reason: 'apply_failed' };
  return {
    ok: true,
    applied,
    ...(syncResult && typeof syncResult === 'object' ? { result: syncResult } : {}),
  };
}
