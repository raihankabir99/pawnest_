import type { createBudgetLedger, createRateLimiter } from './aiRegistry.mjs';

export interface ApiRequest {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(payload: unknown): ApiResponse | void;
  setHeader(name: string, value: string): void;
  end?(): void;
}

export interface AseelHandlerDeps {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  ipRateLimiter?: ReturnType<typeof createRateLimiter>;
  sessionRateLimiter?: ReturnType<typeof createRateLimiter>;
  globalRateLimiter?: ReturnType<typeof createRateLimiter>;
  budgetLedger?: ReturnType<typeof createBudgetLedger>;
}

export function getTrustedClientIp(req: ApiRequest): string;
export function verifyAdminRequest(
  req: ApiRequest,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }>;
export function handleAseelRequest(
  req: ApiRequest,
  res: ApiResponse,
  deps?: AseelHandlerDeps,
): Promise<void>;
