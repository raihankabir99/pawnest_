/**
 * Database identity helpers for guest orders and follow-up requests.
 *
 * Local records keep their historic `id` (`order-…`, `follow-…`) so existing
 * kiosk data and desk code stay compatible. The shared database uses a real
 * UUID primary key. `databaseId` is that UUID: it is created once, saved with
 * the local record, and reused on every retry so the same logical record can
 * never be inserted under two different database identities.
 *
 * Guest order ownership also uses a high-entropy random access token
 * (`guestAccessToken`): the browser keeps the raw token locally and sends it
 * only via RPC arguments; the server stores only its SHA-256 hash and checks
 * it in constant time so a UUID alone never grants access to an order.
 *
 * Pure module: no DOM, storage or network access, so `node --test` covers it.
 */

/** Canonical UUID shape accepted by PostgreSQL (`uuid` columns). */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Minimum length for a cryptographically strong guest order access token. */
export const GUEST_TOKEN_MIN_LENGTH = 32;

const GUEST_TOKEN_PATTERN = /^[0-9a-f]{32,128}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

/** Validates a guest order access token before sending it to the server. */
export function isValidGuestToken(value) {
  return typeof value === 'string' && GUEST_TOKEN_PATTERN.test(value.trim());
}

/**
 * Generates a 256-bit cryptographically secure random hex token using Web Crypto.
 * Never falls back to `Math.random()`.
 */
export function generateGuestAccessToken() {
  const cryptoApi = globalThis?.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('Secure random generator is unavailable');
  }
  const bytes = new Uint8Array(32);
  cryptoApi.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Ensures a guest order carries one persistent high-entropy access token. */
export function ensureGuestAccessToken(record, createToken = generateGuestAccessToken) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('record must be an object');
  }
  if (isValidGuestToken(record.guestAccessToken)) {
    return { record, token: record.guestAccessToken.trim(), created: false };
  }
  if (typeof createToken !== 'function') {
    throw new TypeError('createToken must return a guest access token');
  }
  const token = createToken();
  if (!isValidGuestToken(token)) {
    throw new TypeError('createToken must return a valid guest access token');
  }
  const cleanToken = token.trim();
  return { record: { ...record, guestAccessToken: cleanToken }, token: cleanToken, created: true };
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
  if (digits.length === 12 && digits.startsWith('9665')) return digits;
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
