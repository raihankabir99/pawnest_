/**
 * Opt-in follow-ups.
 *
 * A follow-up is only recorded when the customer ticks the consent box. It
 * does not block the storefront when no backend is configured. Stock deduction
 * is owned by the database order lifecycle trigger; there is no client stock
 * hook here.
 */
import type { FollowUpRequest } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { submitFollowUp } from './submissions';
import { track } from './analytics';
import { ensureDatabaseId, findMatchingFollowUp } from './orderIdentity.mjs';
import { uuid } from './ids';

export function readFollowUps(): FollowUpRequest[] {
  const stored = driver.read<FollowUpRequest[]>(STORAGE_KEYS.followUps, []);
  return Array.isArray(stored) ? stored : [];
}

function saveFollowUp(record: FollowUpRequest): void {
  const existing = readFollowUps();
  const next = existing.some((item) => item.id === record.id)
    ? existing.map((item) => (item.id === record.id ? record : item))
    : [record, ...existing];
  driver.write(STORAGE_KEYS.followUps, next.slice(0, 100));
}

/**
 * Retries the cloud insert for one local follow-up. A legacy `follow-…` record
 * gets its UUID once, saved on the record, and every later retry reuses it.
 */
export function retryFollowUp(followUp: FollowUpRequest): FollowUpRequest {
  const ensured = ensureDatabaseId(followUp, uuid);
  const record =
    ensured.created || followUp.databaseId !== ensured.id
      ? { ...followUp, databaseId: ensured.id }
      : followUp;
  if (record !== followUp) saveFollowUp(record);
  void submitFollowUp(record);
  return record;
}

/** Records a consenting follow-up locally, then mirrors it to the backend. */
export function requestFollowUp(
  input: Omit<FollowUpRequest, 'id' | 'createdAt'>,
): FollowUpRequest | null {
  if (!input.consent) return null;

  // One follow-up per order reference and phone: a repeated checkout attempt
  // retries the existing record and its UUID instead of creating a duplicate.
  const existing = findMatchingFollowUp(readFollowUps(), input);
  if (existing) return retryFollowUp(existing);

  const record: FollowUpRequest = {
    ...input,
    id: `follow-${Date.now()}`,
    databaseId: uuid(),
    createdAt: new Date().toISOString(),
  };
  saveFollowUp(record);
  track('follow_up_opt_in', { channel: input.channel, reference: input.reference });
  void submitFollowUp(record);
  return record;
}
