export const KNOWN_STORE_SETTINGS_KEYS: string[];
export function extractSettingsExtras(raw: unknown): Record<string, unknown>;
export function mergeSettingsPayload(known: Record<string, unknown>, extras: Record<string, unknown>): Record<string, unknown>;
