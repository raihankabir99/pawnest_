/**
 * Provider-independent AI adapter & failover orchestration layer for Aseel.
 *
 * - Never embeds API keys in URL query strings (uses x-goog-api-key header for Gemini).
 * - Applies AbortController timeouts to every upstream call.
 * - Parses HTTP Retry-After headers and detects quota exhaustion (no wasted retries).
 * - Uses bounded exponential backoff with jitter for transient 429/5xx errors.
 * - Never logs API keys, authorization headers, or raw upstream error payloads.
 */

import {
  computeBackoffMs,
  isQuotaExhausted,
  isRetryableStatus,
  mergeDiscoveredModels,
  parseRetryAfterMs,
} from './aiRegistry.mjs';

class ProviderHttpError extends Error {
  constructor(status, message, retryAfterMs = null, quotaExhausted = false) {
    super(message);
    this.name = 'ProviderHttpError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.quotaExhausted = quotaExhausted;
  }
}

function getProviderKey(providerId, env = {}) {
  const safe = (k) => (typeof env?.[k] === 'string' ? env[k].trim() : '');
  switch (providerId) {
    case 'gemini':
      return safe('GEMINI_API_KEY') || safe('GOOGLE_API_KEY');
    case 'openai':
      return safe('OPENAI_API_KEY');
    case 'anthropic':
      return safe('ANTHROPIC_API_KEY');
    case 'custom':
      return safe('AI_CUSTOM_API_KEY');
    default:
      return '';
  }
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readSafeError(response) {
  const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
  let snippet = '';
  try {
    const raw = await response.text();
    snippet = raw.slice(0, 260);
  } catch {
    snippet = '';
  }
  const quota = isQuotaExhausted(response.status, snippet);
  return new ProviderHttpError(response.status, `Upstream HTTP ${response.status}`, retryAfterMs, quota);
}

/**
 * Discovers live model IDs from official provider endpoints when configured.
 * Fails gracefully to empty array on timeout/network/permission issues.
 */
export async function discoverLiveModels(env = {}, fetchImpl = globalThis.fetch, timeoutMs = 3500) {
  const out = {};
  const jobs = [];

  const geminiKey = getProviderKey('gemini', env);
  if (geminiKey) {
    jobs.push(
      (async () => {
        try {
          const res = await fetchWithTimeout(
            fetchImpl,
            'https://generativelanguage.googleapis.com/v1beta/models',
            { headers: { 'x-goog-api-key': geminiKey, Accept: 'application/json' } },
            timeoutMs,
          );
          if (!res.ok) return;
          const json = await res.json();
          const ids = Array.isArray(json?.models)
            ? json.models.map((m) => String(m?.name || '').replace(/^models\//, '')).filter(Boolean)
            : [];
          const matched = mergeDiscoveredModels('gemini', ids);
          if (matched.length > 0) out.gemini = matched.map((m) => m.id);
        } catch {
          // Ignore discovery error; registry fallback still applies safely.
        }
      })(),
    );
  }

  const openaiKey = getProviderKey('openai', env);
  if (openaiKey) {
    jobs.push(
      (async () => {
        try {
          const res = await fetchWithTimeout(
            fetchImpl,
            'https://api.openai.com/v1/models',
            { headers: { Authorization: `Bearer ${openaiKey}`, Accept: 'application/json' } },
            timeoutMs,
          );
          if (!res.ok) return;
          const json = await res.json();
          const ids = Array.isArray(json?.data) ? json.data.map((m) => String(m?.id || '')).filter(Boolean) : [];
          const matched = mergeDiscoveredModels('openai', ids);
          if (matched.length > 0) out.openai = matched.map((m) => m.id);
        } catch {
          // Ignore discovery error.
        }
      })(),
    );
  }

  await Promise.all(jobs);
  return out;
}

/**
 * Calls a single provider/model once with normalized input/output.
 */
export async function invokeProviderModel({
  model,
  systemPrompt,
  messages,
  maxTokens = 360,
  env = {},
  fetchImpl = globalThis.fetch,
  timeoutMs = 8000,
}) {
  const apiKey = getProviderKey(model.provider, env);
  if (!apiKey) {
    throw new ProviderHttpError(401, `Provider ${model.provider} not configured`, null, false);
  }

  if (model.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.id)}:generateContent`;
    const contents = messages.map((m) => ({
      role: m.role === 'bot' ? 'model' : 'user',
      parts: [{ text: String(m.text || '') }],
    }));
    const res = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            maxOutputTokens: Math.max(64, Math.min(1024, Math.round(maxTokens))),
            temperature: 0.25,
          },
        }),
      },
      timeoutMs,
    );
    if (!res.ok) throw await readSafeError(res);
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts
      ?.map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .join('')
      .trim();
    const totalTokens = Number(json?.usageMetadata?.totalTokenCount || 0);
    return { text: text || '', tokensUsed: Number.isFinite(totalTokens) ? totalTokens : 0 };
  }

  if (model.provider === 'openai' || model.provider === 'custom') {
    const baseUrl =
      model.provider === 'custom'
        ? String(env.AI_CUSTOM_BASE_URL || '').trim().replace(/\/$/, '')
        : 'https://api.openai.com/v1';
    if (!/^https:\/\//.test(baseUrl)) {
      throw new ProviderHttpError(400, 'Invalid provider endpoint URL', null, false);
    }
    const apiMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.map((m) => ({
        role: m.role === 'bot' ? 'assistant' : 'user',
        content: String(m.text || ''),
      })),
    ];
    const res = await fetchWithTimeout(
      fetchImpl,
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: model.id,
          messages: apiMessages,
          max_tokens: Math.max(64, Math.min(1024, Math.round(maxTokens))),
          temperature: 0.25,
        }),
      },
      timeoutMs,
    );
    if (!res.ok) throw await readSafeError(res);
    const json = await res.json();
    const text = String(json?.choices?.[0]?.message?.content || '').trim();
    const totalTokens = Number(json?.usage?.total_tokens || 0);
    return { text, tokensUsed: Number.isFinite(totalTokens) ? totalTokens : 0 };
  }

  if (model.provider === 'anthropic') {
    const apiMessages = messages.map((m) => ({
      role: m.role === 'bot' ? 'assistant' : 'user',
      content: String(m.text || ''),
    }));
    const res = await fetchWithTimeout(
      fetchImpl,
      'https://api.anthropic.com/v1/messages',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: model.id,
          system: systemPrompt,
          messages: apiMessages,
          max_tokens: Math.max(64, Math.min(1024, Math.round(maxTokens))),
          temperature: 0.25,
        }),
      },
      timeoutMs,
    );
    if (!res.ok) throw await readSafeError(res);
    const json = await res.json();
    const text = Array.isArray(json?.content)
      ? json.content
          .map((c) => (c?.type === 'text' && typeof c.text === 'string' ? c.text : ''))
          .join('')
          .trim()
      : '';
    const totalTokens = Number(json?.usage?.input_tokens || 0) + Number(json?.usage?.output_tokens || 0);
    return { text, tokensUsed: Number.isFinite(totalTokens) ? totalTokens : 0 };
  }

  throw new ProviderHttpError(400, 'Unsupported provider', null, false);
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes ordered candidates with bounded retry (respecting Retry-After and
 * skipping retries on quota exhaustion) and clean cross-provider failover.
 */
export async function executeWithFailover({
  candidates,
  systemPrompt,
  messages,
  maxTokens = 360,
  env = {},
  fetchImpl = globalThis.fetch,
  sleepImpl = defaultSleep,
  maxRetriesPerModel = 1,
  timeoutMs = 8000,
}) {
  const attempts = [];
  let failoverUsed = false;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (i > 0) failoverUsed = true;

    for (let attempt = 0; attempt <= maxRetriesPerModel; attempt++) {
      try {
        const result = await invokeProviderModel({
          model: candidate,
          systemPrompt,
          messages,
          maxTokens,
          env,
          fetchImpl,
          timeoutMs,
        });
        if (result.text && result.text.length >= 2) {
          attempts.push({ provider: candidate.provider, model: candidate.id, status: 200, outcome: 'ok' });
          return {
            ok: true,
            text: result.text,
            tokensUsed: result.tokensUsed,
            provider: candidate.provider,
            model: candidate.id,
            failoverUsed,
            attempts,
          };
        }
        attempts.push({ provider: candidate.provider, model: candidate.id, status: 200, outcome: 'empty' });
        break; // Don't retry an empty reply repeatedly on the same model.
      } catch (error) {
        const status = Number(error?.status || 0);
        const quota = Boolean(error?.quotaExhausted);
        const retryable = !quota && isRetryableStatus(status, '');
        const outcome =
          error?.name === 'AbortError'
            ? 'timeout'
            : quota
              ? 'quota_exhausted'
              : status === 429
                ? 'rate_limited'
                : status === 404
                  ? 'invalid_model'
                  : 'error';
        attempts.push({ provider: candidate.provider, model: candidate.id, status, outcome });

        if (quota || !retryable || attempt >= maxRetriesPerModel) {
          break; // Immediately fail over to the next candidate model/provider.
        }
        const waitMs = computeBackoffMs(attempt, error?.retryAfterMs ?? null);
        await sleepImpl(waitMs);
      }
    }
  }

  return {
    ok: false,
    text: '',
    tokensUsed: 0,
    provider: 'none',
    model: 'none',
    failoverUsed,
    attempts,
  };
}
