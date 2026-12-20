/**
 * Pure helpers for the store settings JSON blob. Unknown legacy keys are kept
 * exactly as they were when the owner saves a known field.
 */

export const KNOWN_STORE_SETTINGS_KEYS = [
  'storeName',
  'logoUrl',
  'whatsapp',
  'phone',
  'email',
  'address',
  'openingHours',
  'socialLinks',
  'seoTitle',
  'seoDescription',
  'updatedAt',
];

const KNOWN = new Set(KNOWN_STORE_SETTINGS_KEYS);

/** Returns every key the current StoreSettings type does not own. */
export function extractSettingsExtras(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const extras = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!KNOWN.has(key) && value !== undefined) extras[key] = value;
  }
  return extras;
}

/** Writes the known fields over the preserved unknown keys. */
export function mergeSettingsPayload(known, extras) {
  return {
    ...(extras && typeof extras === 'object' && !Array.isArray(extras) ? extras : {}),
    ...(known && typeof known === 'object' && !Array.isArray(known) ? known : {}),
  };
}
