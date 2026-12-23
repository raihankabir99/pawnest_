export type ProviderId = 'gemini' | 'openai' | 'anthropic' | 'custom';
export type CostTier = 'economical' | 'standard';

export interface ModelMetadata {
  id: string;
  provider: ProviderId;
  name: string;
  costTier: CostTier;
  contextWindow: number | null;
  multilingual: boolean;
  supportedLanguages: string[];
  reasoning: boolean;
  toolCalling: boolean;
  verified: boolean;
  pricingVerified: boolean;
  inputPerMillionUsd: number | null;
  outputPerMillionUsd: number | null;
  liveConfirmed?: boolean;
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  configured: boolean;
  envVars: string[];
  modelsEndpointConfigured: boolean;
  customModel?: string;
}

export interface ModelSelectionCriteria {
  question?: string;
  lang?: string;
  complexity?: 'simple' | 'moderate' | 'complex';
  requiresMultilingual?: boolean;
  economicalFirst?: boolean;
  allowEscalation?: boolean;
  fallbackEnabled?: boolean;
  providerPriority?: string[];
  disabledProviders?: string[];
  preferredProvider?: string | null;
  preferredModel?: string | null;
}

export interface BudgetSnapshot {
  day: string;
  month: string;
  dailyRequests: number;
  monthlyRequests: number;
  dailyReserved: number;
  monthlyReserved: number;
  dailyTokens: number;
  monthlyTokens: number;
  totalProviderAttempts: number;
  failedAttempts: number;
  dailyLimit: number;
  monthlyLimit: number;
  enforcement: 'instance_atomic';
  costReliable: boolean;
  estimatedCostUsd: number | null;
  note: string;
}

export const DEPRECATED_MODELS: Set<string>;
export const SUPPORTED_MODELS: ModelMetadata[];
export const PROVIDER_IDS: ProviderId[];

export function discoverConfiguredProviders(env?: Record<string, string | undefined>): ProviderStatus[];
export function getAvailableModels(
  configuredProviders: ProviderStatus[],
  liveModelsByProvider?: Record<string, string[]>,
  options?: { disabledProviders?: string[] },
): ModelMetadata[];
export function mergeDiscoveredModels(providerId: ProviderId, liveIds?: string[]): ModelMetadata[];
export function selectModelCandidates(
  availableModels: ModelMetadata[],
  criteria?: ModelSelectionCriteria,
): ModelMetadata[];
export function selectOptimalModel(
  availableModels: ModelMetadata[],
  criteria?: ModelSelectionCriteria,
): ModelMetadata | null;
export function parseRetryAfterMs(headerValue: string | number | null | undefined, maxMs?: number): number | null;
export function isQuotaExhausted(status: number, message?: string): boolean;
export function isRetryableStatus(status: number, message?: string): boolean;
export function computeBackoffMs(
  attempt?: number,
  retryAfterMs?: number | null,
  baseMs?: number,
  maxMs?: number,
  randFn?: () => number,
): number;

export function createRateLimiter(options?: {
  maxRequests?: number;
  windowMs?: number;
  maxKeys?: number;
}): {
  check(key: string, now?: number): { allowed: boolean; remaining: number; retryAfterMs: number };
  reset(): void;
};

export function createBudgetLedger(options?: { dailyLimit?: number; monthlyLimit?: number }): {
  reserve(
    limits?: { dailyLimit?: number; monthlyLimit?: number },
    now?: Date,
  ): { allowed: boolean; reason: 'daily_limit' | 'monthly_limit' | null; reservationId: string | null };
  reconcile(
    reservationId: string | null,
    details?: { tokensUsed?: number; attemptsCount?: number; failedCount?: number; chargeRequest?: boolean },
    now?: Date,
  ): void;
  snapshot(now?: Date): BudgetSnapshot;
  reset(): void;
};

export function createUsageTracker(options?: { dailyLimit?: number; monthlyLimit?: number }): {
  canSpend(
    now?: Date,
    limits?: { dailyLimit?: number; monthlyLimit?: number },
  ): { allowed: boolean; reason: 'daily_limit' | 'monthly_limit' | null };
  record(tokens?: number, now?: Date): void;
  snapshot(now?: Date): BudgetSnapshot;
  reset(): void;
};
