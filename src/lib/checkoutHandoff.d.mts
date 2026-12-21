export const PROMO_RPC_TIMEOUT_MS: number;
export const PROMO_RELEASE_TIMEOUT_MS: number;
export const ORDER_SAVE_TIMEOUT_MS: number;
export const QUOTE_TIMEOUT_MS: number;
export const DETAIL_SYNC_TIMEOUT_MS: number;
export const STAFF_UPDATE_TIMEOUT_MS: number;

export function withTimeout<T>(
  promise: PromiseLike<T>,
  ms: number,
  onTimeout: T | (() => T),
): Promise<T>;

export type TimeoutCall<T> =
  | { status: 'ok'; value: T }
  | { status: 'rejected'; error: unknown }
  | { status: 'timeout' };

export function callWithTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<TimeoutCall<T>>;

export type SaveOutcome = 'ok' | 'timeout' | 'ambiguous' | 'rejected';

export function classifySaveResult(result: unknown): { outcome: SaveOutcome; retryable: boolean };

export interface QuoteDecisionNumbers {
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  unitPrices: Record<string, number>;
  lines: unknown[];
}

export type QuoteDecision =
  | { ok: true; numbers: QuoteDecisionNumbers }
  | { ok: false; reason: string; missing?: string[] };

export function decideQuote(quote: unknown, options?: { hasLines?: boolean }): QuoteDecision;

export type PromoReservationDecision =
  | { ok: true; token: string | null }
  | { ok: false; reason: string; timedOut?: boolean };

export function decidePromoReservation(
  reservation: unknown,
  options?: { applied?: boolean },
): PromoReservationDecision;

export type HandoffState =
  | 'idle'
  | 'draft_local'
  | 'promo_reserved'
  | 'save_pending'
  | 'save_uncertain'
  | 'sync_failed'
  | 'server_persisted'
  | 'whatsapp_pending'
  | 'whatsapp_opened';

export const HANDOFF_STATES: HandoffState[];
export const WHATSAPP_READY_STATES: HandoffState[];
export const SERVER_SAVED_STATES: HandoffState[];
export function nextHandoffState(state: HandoffState | string, event: string): HandoffState;
export function isWhatsappReadyState(state: HandoffState | string): boolean;
export function isServerSavedState(state: HandoffState | string): boolean;

export function whatsappHandoffAllowed(result: unknown): boolean;

export function shouldReleasePromoOnSyncFailure(
  result: { ok: boolean; retryable?: boolean; code?: string; error?: string; errorKind?: string; status?: string } | null | undefined,
  options?: { hadStoredOrder?: boolean },
): boolean;

export type HandoffResult<TOrder, TResult> =
  | {
      ok: true;
      stage: 'saved' | 'whatsapp';
      order: TOrder;
      result: TResult;
      message: string;
      opened: boolean;
    }
  | { ok: false; stage: 'save'; order?: TOrder; result?: TResult; error: string }
  | {
      ok: false;
      stage: 'authoritative';
      order: TOrder;
      result: TResult;
      error: string;
      authoritative?: unknown;
    }
  | { ok: false; stage: 'message'; order: TOrder; result: TResult; error: string };

export function saveThenHandoff<TOrder, TResult extends { ok: boolean }>(input: {
  draft: TOrder;
  syncDraft: (draft: TOrder) => Promise<{ result: TResult; order?: TOrder } | undefined>;
  buildMessage: (order: TOrder) => string;
  openWhatsapp: (message: string) => boolean;
  validateAuthoritative?: (
    order: TOrder,
    result: TResult,
  ) => { ok: boolean; reason?: string; authoritative?: unknown };
}): Promise<HandoffResult<TOrder, TResult>>;
