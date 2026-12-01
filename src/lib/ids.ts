/**
 * Client-side UUIDs.
 *
 * Customer inserts use an id generated here instead of asking PostgREST to
 * return one: the anon role may INSERT into the submission tables but must not
 * SELECT them, and `insert().select()` would need both. Generating the key on
 * the client keeps the insert-only RLS model intact.
 */
export function uuid(): string {
  const cryptoApi = typeof crypto !== 'undefined' ? crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  // Fallback for older kiosk browsers: RFC 4122 version 4 shape.
  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Deterministic UUID for legacy local records that predate UUID client ids. */
export function stableUuid(value: string): string {
  // Make normalization idempotent so the endpoint and direct Supabase
  // transports always use the exact same key for an already-normalized UUID.
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    return value.toLowerCase();
  }
  const input = value || 'pawnest-inquiry';
  const seeds = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  const hashes = seeds.map((seed, index) => {
    let hash = seed >>> 0;
    for (let offset = 0; offset < input.length; offset += 1) {
      hash ^= input.charCodeAt(offset) + index * 17;
      hash = Math.imul(hash, 0x01000193) >>> 0;
      hash ^= hash >>> 13;
    }
    return hash.toString(16).padStart(8, '0');
  });
  const hex = hashes.join('').split('');
  hex[12] = '5';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const valueHex = hex.join('');
  return `${valueHex.slice(0, 8)}-${valueHex.slice(8, 12)}-${valueHex.slice(12, 16)}-${valueHex.slice(16, 20)}-${valueHex.slice(20, 32)}`;
}
