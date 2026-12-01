/**
 * Opt-in follow-ups and post-confirmation hooks.
 *
 * Both are explicit: a follow-up is only recorded when the customer ticks the
 * consent box, and a stock sync only fires when staff confirm a draft. Neither
 * blocks the storefront when no backend is configured.
 */
import type { FollowUpRequest, StoredOrder } from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { submitFollowUp, submitStockSync, type SubmissionResult } from './submissions';
import { track } from './analytics';

export function readFollowUps(): FollowUpRequest[] {
  const stored = driver.read<FollowUpRequest[]>(STORAGE_KEYS.followUps, []);
  return Array.isArray(stored) ? stored : [];
}

/** Records a consenting follow-up locally, then mirrors it to the backend. */
export function requestFollowUp(
  input: Omit<FollowUpRequest, 'id' | 'createdAt'>,
): FollowUpRequest | null {
  if (!input.consent) return null;
  const record: FollowUpRequest = {
    ...input,
    id: `follow-${Date.now()}`,
    createdAt: new Date().toISOString(),
  };
  driver.write(STORAGE_KEYS.followUps, [record, ...readFollowUps()].slice(0, 100));
  track('follow_up_opt_in', { channel: input.channel, reference: input.reference });
  void submitFollowUp(record);
  return record;
}

/**
 * Stock hook. The local catalogue is never silently decremented — an order is
 * only confirmed after a specialist checks availability, so this reports the
 * intent to the configured backend and lets it own the count.
 */
export function requestStockSync(order: StoredOrder): Promise<SubmissionResult> {
  return submitStockSync(order);
}
