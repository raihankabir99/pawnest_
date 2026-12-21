/**
 * Outbox safety rules — pure helpers shared by submissions and `node --test`.
 *
 * Order drafts are never inserted in the background. A guest order is stored
 * only by the explicit checkout handoff (fresh quote, awaited database answer,
 * then WhatsApp). The outbox keeps inquiries and follow-ups only; legacy queued
 * order entries are removed when the app starts and are never flushed.
 */

export const AUTO_RETRY_KINDS = ['inquiry', 'follow_up'];

/** Returns true only for kinds the background outbox may send. */
export function canAutoRetryKind(kind) {
  return AUTO_RETRY_KINDS.includes(kind);
}

/** Removes legacy queued order drafts so no ghost order can be created later. */
export function purgeLegacyOrderOutbox(entries) {
  if (!Array.isArray(entries)) return { entries: [], removed: 0 };
  const kept = entries.filter((entry) => entry && canAutoRetryKind(entry.kind));
  return { entries: kept, removed: entries.length - kept.length };
}
