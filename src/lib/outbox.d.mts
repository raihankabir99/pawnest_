export const AUTO_RETRY_KINDS: string[];
export function canAutoRetryKind(kind: string): boolean;
export function purgeLegacyOrderOutbox<T extends { kind?: string }>(
  entries: T[] | null | undefined,
): { entries: T[]; removed: number };
