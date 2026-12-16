export const UUID_PATTERN: RegExp;

export function isUuid(value: unknown): value is string;

export interface IdentifiedRecord {
  id?: string;
  databaseId?: string;
  remoteId?: string;
}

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
