/**
 * Database identity helpers for guest orders and follow-up requests.
 *
 * Local records keep their historic `id` (`order-…`, `follow-…`) so existing
 * kiosk data and desk code stay compatible. The shared database uses a real
 * UUID primary key. `databaseId` is that UUID: it is created once, saved with
 * the local record, and reused on every retry so the same logical record can
 * never be inserted under two different database identities.
 *
 * Pure module: no DOM, storage or network access, so `node --test` covers it.
 */

/** Canonical UUID shape accepted by PostgreSQL (`uuid` columns). */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

/**
 * The database UUID for a local order or follow-up record, or `null` when the
 * record has no valid identity yet. Precedence:
 *   1. `databaseId` (new explicit contract),
 *   2. `remoteId` (a row already stored/pulled from the database),
 *   3. `id` (when it already is a UUID, e.g. rows returned by the database).
 */
export function recordDatabaseId(record) {
  if (!record || typeof record !== 'object') return null;
  for (const candidate of [record.databaseId, record.remoteId, record.id]) {
    if (isUuid(candidate)) return candidate.trim();
  }
  return null;
}

/**
 * Ensures a record has one stable, valid database UUID.
 *
 * When a valid id already exists it is reused and returned unchanged. When the
 * record is legacy (for example `id: order-…`) a UUID is created once by
 * `createId`; the caller must persist the returned `record` before any retry.
 * `createId` must return a valid UUID (use `uuid()` from `ids.ts`).
 */
export function ensureDatabaseId(record, createId) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('record must be an object');
  }
  const existing = recordDatabaseId(record);
  if (existing) {
    if (record.databaseId === existing) return { record, id: existing, created: false };
    return { record: { ...record, databaseId: existing }, id: existing, created: false };
  }
  if (typeof createId !== 'function') {
    throw new TypeError('createId must return a UUID');
  }
  const id = createId();
  if (!isUuid(id)) {
    throw new TypeError('createId must return a valid UUID');
  }
  return { record: { ...record, databaseId: id.trim() }, id: id.trim(), created: true };
}

function canonicalPhone(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('05')) return `966${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('966')) return digits;
  if (digits.length === 9 && digits.startsWith('5')) return `966${digits}`;
  return digits;
}

/**
 * Stable dedupe key for a follow-up request tied to an order reference.
 * Returns `''` when there is no reference to dedupe on.
 */
export function followUpIdentityKey(record) {
  if (!record || typeof record !== 'object') return '';
  const reference = String(record.reference ?? '').trim().toUpperCase();
  const phone = canonicalPhone(record.phone);
  return reference && phone ? `${reference}|${phone}` : '';
}

/** Finds an existing follow-up for the same order reference and phone. */
export function findMatchingFollowUp(records, record) {
  const key = followUpIdentityKey(record);
  if (!key) return null;
  const list = Array.isArray(records) ? records : [];
  return list.find((candidate) => followUpIdentityKey(candidate) === key) ?? null;
}
