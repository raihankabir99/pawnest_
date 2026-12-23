/**
 * Aseel's AI & automation bridge.
 *
 * - Non-secret endpoint resolution accepting same-origin `/api/...` paths and
 *   strict `https://` URLs (never accepts keys or tokens in URLs).
 * - Global policy/routing/limits are published via Supabase `store_settings`
 *   (`settings_json.aseelAi`) — `localStorage` never overrides global policy.
 * - Provides `requestAseelReply()` for full in-scope AI Q&A (even when no
 *   local KB entry matches), `requestAiPhrasing()` for backwards compatibility,
 *   `fetchAseelStatus()` for Admin provider/model discovery, and
 *   `testAseelConnection()` for safe live verification.
 */
import { useSyncExternalStore } from 'react';
import { driver } from './persistence';
import { supabase } from './supabase';
import { readAseelAiConfig, useAseelAiConfig } from './storeSettings';
import { DEPRECATED_MODELS } from './aiRegistry.mjs';
import type { AseelLang } from './aseelPolicy.mjs';

export const AUTOMATION_STORAGE_KEY = 'pawnest.automation.v1';
const AUTOMATION_EVENT = 'pawnest:automation';

export type ConversationMode = 'grounded' | 'ai-assisted';

export interface SafeActions {
  inquiryDraft: boolean;
  visitSlots: boolean;
  missLogging: boolean;
  whatsappHandoff: boolean;
}

export interface AutomationConfig {
  mode: ConversationMode;
  endpoint: string;
  model: string;
  maxReplyChars: number;
  citeSources: boolean;
  actions: SafeActions;
}

export const SAFE_ACTION_OPTIONS: Array<{
  key: keyof SafeActions;
  label: string;
  hint: string;
}> = [
  {
    key: 'inquiryDraft',
    label: 'Save an unanswered chat as an inquiry draft',
    hint: 'Writes the question and the last messages into the desk as a new inquiry until a member of staff follows up.',
  },
  {
    key: 'visitSlots',
    label: 'Check a proposed visit slot',
    hint: 'Compares the date a visitor asks about with the showroom’s own hours table. Nothing is ever reserved.',
  },
  {
    key: 'missLogging',
    label: 'Log and group unanswered questions',
    hint: 'Groups the same question however it is phrased, so the desk can turn it into a knowledge-base answer.',
  },
  {
    key: 'whatsappHandoff',
    label: 'Prepare the WhatsApp handoff',
    hint: 'Builds the message with the question, recent chat and page. The visitor still presses send on their own phone.',
  },
];

export const GUARDED_ACTIONS: Array<{ label: string; reason: string }> = [
  {
    label: 'Send WhatsApp messages to a customer',
    reason: 'Outbound messaging runs server-side after a staff action, so a visitor can never trigger a message from the shop.',
  },
  {
    label: 'Confirm stock, price or availability',
    reason: 'Aseel may quote the catalogue and say a specialist confirms it — it may never promise a piece is held.',
  },
  {
    label: 'Confirm or change an order',
    reason: 'Order status changes need the signed-in staff session; the storefront only drafts the intent.',
  },
  {
    label: 'Reveal promo codes or private customer data',
    reason: 'Blocked in code on both client and server before any AI provider is contacted.',
  },
];

const ENDPOINT_PATTERN = /^https:\/\/[^\s]+$/;
const LOCAL_ENDPOINT_PATTERN = /^http:\/\/localhost(:\d{2,5})?(\/[^\s]*)?$/;
const RELATIVE_API_PATTERN = /^\/api\/[A-Za-z0-9._/-]+$/;
const SECRET_PATTERN = /(api[_-]?key|apikey|access[_-]?token|token=|secret|bearer|authorization|sk-[a-z0-9]|AIza[0-9A-Za-z])/i;

const GUARDRAIL_SENTENCES = [
  'Stock is confirmed by a specialist before handover — this page is not a live inventory promise.',
];

function envValue(key: string): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  return (env?.[key] ?? '').trim();
}

export function getDefaultEndpoint(): string {
  const configured = envValue('VITE_ASSEEL_AI_ENDPOINT');
  if (configured && validateEndpoint(configured) === null) return configured.replace(/\/$/, '');
  return '/api/aseel-ai';
}

function defaultConfig(): AutomationConfig {
  const rawModel = envValue('VITE_ASSEEL_AI_MODEL');
  const model =
    rawModel && !SECRET_PATTERN.test(rawModel) && !DEPRECATED_MODELS.has(rawModel)
      ? rawModel.slice(0, 60)
      : 'auto';
  return {
    mode: 'ai-assisted',
    endpoint: getDefaultEndpoint(),
    model,
    maxReplyChars: 600,
    citeSources: true,
    actions: {
      inquiryDraft: true,
      visitSlots: true,
      missLogging: true,
      whatsappHandoff: true,
    },
  };
}

/** `null` when the endpoint is usable, otherwise a clear message for the desk. */
export function validateEndpoint(value: string): string | null {
  const endpoint = value.trim();
  if (!endpoint) return 'Add the endpoint path (e.g. /api/aseel-ai) or an https URL.';
  if (SECRET_PATTERN.test(endpoint)) {
    return 'Remove the key or token from the URL — credentials belong in server environment variables, not here.';
  }
  if (
    !RELATIVE_API_PATTERN.test(endpoint) &&
    !ENDPOINT_PATTERN.test(endpoint) &&
    !LOCAL_ENDPOINT_PATTERN.test(endpoint)
  ) {
    return 'Use /api/aseel-ai, an https URL, or http://localhost for local testing.';
  }
  return null;
}

export function endpointHost(endpoint: string): string {
  if (RELATIVE_API_PATTERN.test(endpoint)) return `same-origin (${endpoint})`;
  try {
    return new URL(endpoint).host;
  } catch {
    return endpoint;
  }
}

export function sanitiseAutomation(input: unknown): AutomationConfig {
  const base = defaultConfig();
  if (!input || typeof input !== 'object') return base;
  const raw = input as Record<string, unknown>;

  const mode: ConversationMode =
    raw.mode === 'ai-assisted' || raw.mode === 'grounded' ? raw.mode : base.mode;

  const rawEndpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : '';
  const endpoint =
    rawEndpoint && validateEndpoint(rawEndpoint) === null
      ? rawEndpoint.replace(/\/$/, '')
      : base.endpoint;

  const rawModel = typeof raw.model === 'string' ? raw.model.trim() : '';
  const model =
    rawModel && !SECRET_PATTERN.test(rawModel) && !DEPRECATED_MODELS.has(rawModel)
      ? rawModel.slice(0, 60)
      : base.model;

  const maxReplyChars =
    typeof raw.maxReplyChars === 'number' && Number.isFinite(raw.maxReplyChars)
      ? Math.min(2000, Math.max(200, Math.round(raw.maxReplyChars)))
      : base.maxReplyChars;

  const citeSources =
    typeof raw.citeSources === 'boolean' ? raw.citeSources : base.citeSources;

  const rawActions = (raw.actions ?? {}) as Record<string, unknown>;
  const actions: SafeActions = { ...base.actions };
  for (const key of Object.keys(base.actions) as Array<keyof SafeActions>) {
    if (typeof rawActions[key] === 'boolean') actions[key] = rawActions[key] as boolean;
  }

  return { mode, endpoint, model, maxReplyChars, citeSources, actions };
}

let cache: AutomationConfig | null = null;
let mergedCache: AutomationConfig | null = null;
let lastGlobalRef: unknown = null;
let lastLocalRef: AutomationConfig | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function readAutomation(): AutomationConfig {
  const globalAi = readAseelAiConfig();
  if (!cache) {
    cache = isBrowser()
      ? sanitiseAutomation(driver.read<unknown>(AUTOMATION_STORAGE_KEY, null))
      : defaultConfig();
  }
  if (mergedCache && lastGlobalRef === globalAi && lastLocalRef === cache) {
    return mergedCache;
  }
  lastGlobalRef = globalAi;
  lastLocalRef = cache;
  // Global Supabase `store_settings.settings_json.aseelAi` always overrides local cache.
  mergedCache = {
    ...cache,
    mode: globalAi.enabled ? 'ai-assisted' : 'grounded',
    model: globalAi.routingMode === 'manual' && globalAi.preferredModel ? globalAi.preferredModel : 'auto',
    maxReplyChars: globalAi.maxReplyChars,
    citeSources: globalAi.citeSources,
    actions: { ...globalAi.safeActions },
  };
  return mergedCache;
}

export function updateAutomation(patch: Partial<AutomationConfig>): AutomationConfig {
  const current = readAutomation();
  const next = sanitiseAutomation({
    ...current,
    ...patch,
    actions: { ...current.actions, ...(patch.actions ?? {}) },
  });
  cache = next;
  mergedCache = null;
  driver.write(AUTOMATION_STORAGE_KEY, next);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(AUTOMATION_EVENT));
  return readAutomation();
}

export function subscribeAutomation(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  window.addEventListener(AUTOMATION_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(AUTOMATION_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function useAutomation(): AutomationConfig {
  // Subscribe to global store settings too so Admin publishes refresh live.
  useAseelAiConfig();
  return useSyncExternalStore(subscribeAutomation, readAutomation, readAutomation);
}

export interface AutomationStatus {
  mode: ConversationMode;
  effective: ConversationMode;
  ready: boolean;
  label: string;
  detail: string;
}

export function automationStatus(config: AutomationConfig = readAutomation()): AutomationStatus {
  const ready = Boolean(config.endpoint) && validateEndpoint(config.endpoint) === null;
  if (config.mode === 'ai-assisted' && ready) {
    return {
      mode: config.mode,
      effective: 'ai-assisted',
      ready,
      label: 'AI engine enabled',
      detail: `Aseel routes PawNest & pet-care questions via ${endpointHost(config.endpoint)} (${config.model === 'auto' ? 'smart economical-first routing' : `preferred: ${config.model}`}). Promo codes, private data and off-topic questions are blocked before reaching any AI provider.`,
    };
  }
  if (config.mode === 'ai-assisted') {
    return {
      mode: config.mode,
      effective: 'grounded',
      ready,
      label: 'AI endpoint invalid',
      detail: 'Check the backend endpoint path. Until valid, Aseel answers from local PawNest records only.',
    };
  }
  return {
    mode: config.mode,
    effective: 'grounded',
    ready,
    label: 'Grounded only',
    detail: 'AI replies are disabled globally in store settings. Aseel answers from local catalogue, showroom, knowledge base and journal records.',
  };
}

/* ------------------------------------------------------------------ *
 * Full Aseel AI Backend Requests
 * ------------------------------------------------------------------ */

export interface AseelReplyRequest {
  question: string;
  lang: AseelLang;
  grounded?: string;
  source?: string;
  sessionId?: string;
  history?: Array<{ role: 'visitor' | 'bot'; text: string }>;
}

export interface AseelReplyResponse {
  ok: boolean;
  answer?: string;
  refused?: boolean;
  refusalType?: string;
  provider?: string;
  model?: string;
  failoverUsed?: boolean;
  citations?: string[];
  latencyMs?: number;
  error?: string;
  code?: string;
}

export interface AseelProviderInfo {
  id: string;
  name: string;
  configured: boolean;
  disabled?: boolean;
  envVars: string[];
  modelsDiscovered: number;
}

export interface AseelModelInfo {
  id: string;
  provider: string;
  name: string;
  costTier: 'economical' | 'standard';
  multilingual: boolean;
  supportedLanguages: string[];
  reasoning: boolean;
  verified: boolean;
  liveConfirmed?: boolean;
  pricingVerified: boolean;
  inputPerMillionUsd: number | null;
  outputPerMillionUsd: number | null;
}

export interface AseelStatusResponse {
  ok: boolean;
  enabled?: boolean;
  configSource?: string;
  routingMode?: 'auto' | 'manual';
  economicalFirst?: boolean;
  configuredProvidersCount?: number;
  providers?: AseelProviderInfo[];
  availableModels?: AseelModelInfo[];
  usage?: {
    day: string;
    month: string;
    dailyRequests: number;
    monthlyRequests: number;
    dailyReserved?: number;
    monthlyReserved?: number;
    dailyTokens: number;
    monthlyTokens: number;
    totalProviderAttempts?: number;
    failedAttempts?: number;
    dailyLimit: number;
    monthlyLimit: number;
    enforcement?: string;
    costReliable: boolean;
    estimatedCostUsd: number | null;
    note: string;
  };
  error?: string;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  if (!supabase) return {};
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

function keepGuardrails(grounded: string, candidate: string): string {
  const missing = GUARDRAIL_SENTENCES.filter(
    (sentence) => grounded.includes(sentence) && !candidate.includes(sentence),
  );
  return missing.length === 0 ? candidate : `${candidate}\n\n${missing.join('\n\n')}`;
}

function amountsIn(text: string): string[] {
  return (text.match(/SAR\s?[\d,.]+/gi) ?? []).map((value) => value.replace(/\s/g, '').toLowerCase());
}

function factsIntact(grounded: string, candidate: string): boolean {
  if (!grounded) return true;
  const normalised = candidate.replace(/\s/g, '').toLowerCase();
  return amountsIn(grounded).every((amount) => normalised.includes(amount));
}

/**
 * Full AI conversation request supporting both standalone PawNest Q&A
 * (even with no pre-existing `grounded` answer) and grounded answer polishing.
 */
export async function requestAseelReply(request: AseelReplyRequest): Promise<AseelReplyResponse> {
  const globalAi = readAseelAiConfig();
  const config = readAutomation();
  if (!globalAi.enabled || !config.endpoint || validateEndpoint(config.endpoint) !== null || !isBrowser()) {
    return { ok: false, error: 'AI backend disabled', code: 'ai_disabled' };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 14_000);
  try {
    // SECURITY: Never send client-supplied `grounded`, `source`, or `bot` messages.
    // The server retrieves trusted PawNest context directly and keeps only visitor turns.
    const visitorHistory = (request.history ?? [])
      .filter((m) => m.role === 'visitor')
      .slice(-6)
      .map((m) => ({
        role: 'visitor' as const,
        text: m.text.slice(0, 350),
      }));

    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        action: 'chat',
        question: request.question.slice(0, globalAi.maxInputChars),
        lang: request.lang,
        ...(request.sessionId ? { sessionId: request.sessionId.slice(0, 48) } : {}),
        history: visitorHistory,
      }),
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => ({}))) as AseelReplyResponse;
    if (!response.ok || !payload.ok || typeof payload.answer !== 'string' || !payload.answer.trim()) {
      return {
        ok: false,
        error: typeof payload.error === 'string' ? payload.error : 'Assistant temporarily unavailable',
        code: payload.code || `http_${response.status}`,
      };
    }

    let answer = payload.answer.trim();
    if (request.grounded && !payload.refused) {
      if (!factsIntact(request.grounded, answer)) {
        answer = request.grounded;
      } else {
        answer = keepGuardrails(request.grounded, answer.slice(0, globalAi.maxReplyChars));
      }
    }

    return { ...payload, ok: true, answer };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      error: aborted ? 'Request timed out' : 'Network error',
      code: aborted ? 'timeout' : 'network_error',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

/** Backwards-compatible wrapper for grounded phrasing callers. */
export interface PhrasingRequest {
  question: string;
  grounded: string;
  source: string;
  history?: Array<{ role: 'visitor' | 'bot'; text: string }>;
}

export async function requestAiPhrasing(request: PhrasingRequest): Promise<string | null> {
  if (request.source === 'guard' || !request.grounded.trim()) return null;
  const reply = await requestAseelReply({
    question: request.question,
    lang: /[\u0600-\u06FF]/.test(request.question) ? 'ar' : /[\u0980-\u09FF]/.test(request.question) ? 'bn' : 'en',
    grounded: request.grounded,
    source: request.source,
    history: request.history,
  });
  return reply.ok && reply.answer ? reply.answer : null;
}

/** Fetches Admin-authenticated provider configuration status, discovered models and usage snapshot. */
export async function fetchAseelStatus(discover = false): Promise<AseelStatusResponse> {
  const endpoint = readAutomation().endpoint || '/api/aseel-ai';
  if (validateEndpoint(endpoint) !== null || !isBrowser()) {
    return { ok: false, error: 'Invalid AI endpoint' };
  }
  const url = discover ? `${endpoint}?discover=1` : endpoint;
  const authHeaders = await getAdminAuthHeaders();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...authHeaders },
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as AseelStatusResponse;
    if (!res.ok) {
      return { ok: false, error: json.error || `HTTP ${res.status}` };
    }
    return json;
  } catch {
    return { ok: false, error: 'Unable to reach /api/aseel-ai' };
  } finally {
    window.clearTimeout(timeout);
  }
}

/** Runs an Admin-authenticated server-side connection test using configured providers. */
export async function testAseelConnection(): Promise<AseelReplyResponse> {
  const endpoint = readAutomation().endpoint || '/api/aseel-ai';
  if (validateEndpoint(endpoint) !== null || !isBrowser()) {
    return { ok: false, error: 'Invalid AI endpoint' };
  }
  const authHeaders = await getAdminAuthHeaders();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...authHeaders },
      body: JSON.stringify({ action: 'test' }),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as AseelReplyResponse;
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || `HTTP ${res.status}`, code: json.code };
    }
    return json;
  } catch {
    return { ok: false, error: 'Connection test timed out or failed.' };
  } finally {
    window.clearTimeout(timeout);
  }
}
