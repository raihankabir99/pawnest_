import type { StoredOrder } from '../types';
import type { SubmissionResult } from './submissions';

export interface ReconcileOutcome {
  found: boolean;
  stop?: boolean;
  result?: SubmissionResult;
  order?: StoredOrder;
}

export function syncDraftWithRetries(input: {
  order: StoredOrder;
  submit: (order: StoredOrder) => Promise<SubmissionResult> | SubmissionResult;
  reconcile?: (order: StoredOrder) => Promise<ReconcileOutcome> | ReconcileOutcome;
  shouldReconcile?: boolean;
  referencesInUse?: string[] | (() => string[]);
  persistRenumber?: (id: string, reference: string) => StoredOrder | null | undefined;
  onHandoffRename?: (from: string, to: string) => void;
  repointPromo?: (from: string, to: string) => Promise<boolean | 'missing'> | boolean | 'missing';
  persistRemoteId?: (id: string, remoteId: string) => void;
  onApplied?: (order: StoredOrder, result: SubmissionResult) => StoredOrder | null | undefined;
  onPending?: (reference: string, renumberedFrom?: string) => void;
  onSynced?: (reference: string, renumberedFrom?: string) => void;
  onFailed?: (reference: string, error: string, renumberedFrom?: string) => void;
  onUncertain?: (
    reference: string,
    error: string,
    renumberedFrom: string | undefined,
    result: SubmissionResult,
  ) => void;
  attemptsMade?: number;
  renumberedFrom?: string;
  timeoutMs?: number;
  maxAttempts?: number;
}): Promise<{ result: SubmissionResult; order: StoredOrder; authoritativeRow?: unknown }>;
