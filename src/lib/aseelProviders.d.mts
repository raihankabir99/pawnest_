import type { ModelMetadata } from './aiRegistry.mjs';

export interface ProviderMessage {
  role: 'visitor' | 'bot';
  text: string;
}

export interface FailoverAttempt {
  provider: string;
  model: string;
  status: number;
  outcome: string;
}

export function discoverLiveModels(
  env?: Record<string, string | undefined>,
  fetchImpl?: typeof fetch,
  timeoutMs?: number,
): Promise<Record<string, string[]>>;

export function invokeProviderModel(params: {
  model: ModelMetadata;
  systemPrompt: string;
  messages: ProviderMessage[];
  maxTokens?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<{ text: string; tokensUsed: number }>;

export function executeWithFailover(params: {
  candidates: ModelMetadata[];
  systemPrompt: string;
  messages: ProviderMessage[];
  maxTokens?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  maxRetriesPerModel?: number;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  text: string;
  tokensUsed: number;
  provider: string;
  model: string;
  failoverUsed: boolean;
  attempts: FailoverAttempt[];
}>;
