/**
 * Aseel's AI & automation control field.
 *
 * This module holds the desk's *non-secret* automation settings: the
 * conversation mode, the endpoint of the project's own AI function, the model
 * name and the reply policy. An API key is deliberately not part of this
 * record — it lives in the backend (for example a Supabase Edge Function
 * secret), so a browser, a kiosk or an exported local record never carries a
 * credential.
 *
 * Guardrails live in code, not in this configuration:
 *  - a medical refusal is never rephrased by a model;
 *  - the stock caveat of a grounded answer is kept verbatim;
 *  - a price quoted by the catalogue must still appear in the phrased reply;
 *  - an unreachable or disabled endpoint silently falls back to the grounded
 *    answer, so the chat never shows an error or an empty bubble.
 */
import { useSyncExternalStore } from 'react';
import { driver } from './persistence';

export const AUTOMATION_STORAGE_KEY = 'pawnest.automation.v1';
const AUTOMATION_EVENT = 'pawnest:automation';

export type ConversationMode = 'grounded' | 'ai-assisted';

/** Actions the storefront may take on its own. All of them stay local-first. */
export interface SafeActions {
  /** Save an unanswered chat as an inquiry draft on the desk. */
  inquiryDraft: boolean;
  /** Check a proposed visit time against the showroom's hours table. */
  visitSlots: boolean;
  /** Log and group questions Aseel could not answer. */
  missLogging: boolean;
  /** Prepare the WhatsApp handoff message for the visitor to send. */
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
    hint: 'Writes the question and the last messages into the desk as a new inquiry — locally only until a member of staff follows up.',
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

/**
 * Actions that stay locked. They all spend money, move stock or message a
 * customer, so they need an authenticated staff action on the backend — never
 * a switch in a browser.
 */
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
];

const ENDPOINT_PATTERN = /^https:\/\/[^\s]+$/;
const LOCAL_ENDPOINT_PATTERN = /^http:\/\/localhost(:\d{2,5})?(\/[^\s]*)?$/;
const SECRET_PATTERN = /(api[_-]?key|apikey|access[_-]?token|token=|secret|bearer|authorization|sk-[a-z0-9])/i;

/**
 * The exact caveat the grounded path adds when an answer touches stock. If a
 * model rewrites an answer, this sentence is appended back verbatim.
 */
const GUARDRAIL_SENTENCES = [
  'Stock is confirmed by a specialist before handover — this page is not a live inventory promise.',
];

function envValue(key: string): string {
  // `import.meta.env` exists in the Vite build and is undefined in a plain
  // node/preview context; both should read as “not configured”.
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  return (env?.[key] ?? '').trim();
}

function defaultConfig(): AutomationConfig {
  const endpoint = envValue('VITE_ASSEEL_AI_ENDPOINT') || '/api/aseel-ai';
  const model = envValue('VITE_ASSEEL_AI_MODEL');
  return {
    mode: 'grounded',
    endpoint: endpoint && validateEndpoint(endpoint) === null ? endpoint.replace(/\/$/, '') : '/api/aseel-ai',
    model: model && !SECRET_PATTERN.test(model) ? model.slice(0, 60) : 'gemini-1.5-flash',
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

/** `null` when the endpoint is usable, otherwise the sentence to show the desk. */
export function validateEndpoint(value: string): string | null {
  const endpoint = value.trim();
  if (!endpoint) return 'Add the https endpoint of your AI function.';
  if (SECRET_PATTERN.test(endpoint)) {
    return 'Remove the key or token from the URL — credentials belong in the server’s secret store, not here.';
  }
  if (!ENDPOINT_PATTERN.test(endpoint) && !LOCAL_ENDPOINT_PATTERN.test(endpoint)) {
    return 'Use an https URL (http://localhost is allowed only for local testing).';
  }
  return null;
}

export function endpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return endpoint;
  }
}

/** Accepts any stored JSON and keeps only known, valid, non-secret values. */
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
    rawModel && !SECRET_PATTERN.test(rawModel) ? rawModel.slice(0, 60) : base.model;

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

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function readAutomation(): AutomationConfig {
  if (cache) return cache;
  if (!isBrowser()) return (cache = defaultConfig());
  return (cache = sanitiseAutomation(driver.read<unknown>(AUTOMATION_STORAGE_KEY, null)));
}

export function updateAutomation(patch: Partial<AutomationConfig>): AutomationConfig {
  const current = readAutomation();
  const next = sanitiseAutomation({
    ...current,
    ...patch,
    actions: { ...current.actions, ...(patch.actions ?? {}) },
  });
  cache = next;
  driver.write(AUTOMATION_STORAGE_KEY, next);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(AUTOMATION_EVENT));
  return next;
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
  return useSyncExternalStore(subscribeAutomation, readAutomation, readAutomation);
}

export interface AutomationStatus {
  mode: ConversationMode;
  /** What the chat will actually do right now. */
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
      label: 'AI-assisted phrasing',
      detail: `Answers are grounded first, then rephrased by ${config.model} at ${endpointHost(
        config.endpoint,
      )}. Prices, the stock caveat and refusals are never rephrased, and an unreachable endpoint shows the grounded answer.`,
    };
  }
  if (config.mode === 'ai-assisted') {
    return {
      mode: config.mode,
      effective: 'grounded',
      ready,
      label: 'AI-assisted — endpoint not set',
      detail:
        'Add the endpoint of your AI function below to switch phrasing on. Until then Aseel answers from the showroom record, catalogue, knowledge base and journal only.',
    };
  }
  return {
    mode: config.mode,
    effective: 'grounded',
    ready,
    label: 'Grounded only',
    detail:
      'Every answer comes from the showroom record, catalogue, knowledge base and journal. No model is called, and the same answer works offline on a kiosk.',
  };
}

/* ------------------------------------------------------------------ *
 * Guarded phrasing request
 * ------------------------------------------------------------------ */

export interface PhrasingRequest {
  question: string;
  /** The grounded answer. The model may rephrase it, never replace it. */
  grounded: string;
  source: string;
  history?: Array<{ role: 'visitor' | 'bot'; text: string }>;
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

/** Every price quoted by the grounded answer must survive the rephrasing. */
function factsIntact(grounded: string, candidate: string): boolean {
  const normalised = candidate.replace(/\s/g, '').toLowerCase();
  return amountsIn(grounded).every((amount) => normalised.includes(amount));
}

/**
 * Asks the configured endpoint to rephrase a grounded answer. Returns `null`
 * for every “cannot do this safely” case, which makes the caller keep the
 * grounded text: disabled, no endpoint, guarded source, bad reply, changed
 * facts, timeout or network error.
 */
export async function requestAiPhrasing(request: PhrasingRequest): Promise<string | null> {
  const config = readAutomation();
  if (config.mode !== 'ai-assisted' || !config.endpoint) return null;
  if (request.source === 'guard' || request.source === 'fallback') return null;
  if (!request.grounded.trim() || !isBrowser()) return null;

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        question: request.question.slice(0, 500),
        grounded: request.grounded.slice(0, 1800),
        source: request.source,
        model: config.model,
        maxChars: config.maxReplyChars,
        policy: { citeSources: config.citeSources, keepGuardrails: true, noNewFacts: true },
        history: (request.history ?? []).slice(-4),
      }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { answer?: unknown; text?: unknown };
    const raw =
      typeof payload.answer === 'string'
        ? payload.answer
        : typeof payload.text === 'string'
          ? payload.text
          : '';
    const candidate = raw.trim();
    if (candidate.length < 20) return null;
    if (!factsIntact(request.grounded, candidate)) return null;
    return keepGuardrails(request.grounded, candidate.slice(0, config.maxReplyChars));
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}
