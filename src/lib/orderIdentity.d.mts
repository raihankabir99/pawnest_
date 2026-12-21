export const UUID_PATTERN: RegExp;
export const GUEST_TOKEN_MIN_LENGTH: number;

export function isUuid(value: unknown): value is string;
export function isValidGuestToken(value: unknown): value is string;
export function generateGuestAccessToken(): string;

export interface IdentifiedRecord {
  id?: string;
  databaseId?: string;
  remoteId?: string;
  guestAccessToken?: string;
}

export function ensureGuestAccessToken<T extends IdentifiedRecord>(
  record: T,
  createToken?: () => string,
): { record: T & { guestAccessToken: string }; token: string; created: boolean };

export function recordDatabaseId(record: IdentifiedRecord | null | undefined): string | null;

export function ensureDatabaseId<T extends IdentifiedRecord>(
  record: T,
  createId: () => string,
): { record: T & { databaseId: string }; id: string; created: boolean };

export interface FollowUpIdentityFields {
  reference?: string;
  phone?: string;
}

export function followUpIdentityKey(record: FollowUpIdentityFields | null | undefined): string;

export function findMatchingFollowUp<T extends FollowUpIdentityFields>(
  records: T[] | null | undefined,
  record: FollowUpIdentityFields,
): T | null;
