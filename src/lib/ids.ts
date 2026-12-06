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

/** Query-local reference code for a new inquiry, e.g. `PN-26-0001`. Stays stable
 * per form instance so a retry does not create a fresh reference string. */
export function nextInquiryReference(): string {
  const year = String(new Date().getFullYear()).slice(2);
  // Seed from the existing inquiries cache when available so a kiosk keeps
  // quoting references in the same sequence as the desk.
  try {
    if (typeof window !== 'undefined') {
      const cached = window.localStorage.getItem('birdlovers.inquiries');
      if (cached) {
        const parsed = JSON.parse(cached) as Array<{ reference?: string }>;
        const used = parsed
          .map((item) => (typeof item?.reference === 'string' ? Number(item.reference.slice(-4)) : NaN))
          .filter((value) => Number.isFinite(value));
        if (used.length > 0) {
          const next = Math.max(...used) + 1;
          return `PN-${year}-${String(next).padStart(4, '0')}`;
        }
      }
    }
  } catch {
    /* ignore corrupt cache */
  }
  return `PN-${year}-0001`;
}
