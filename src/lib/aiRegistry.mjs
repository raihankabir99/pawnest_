/**
 * Universal provider-independent AI model registry, smart router, retry/backoff
 * policy, rate limiter, and usage tracker for PawNest Aseel.
 *
 * Strictly zero secrets, zero invented pricing, and zero deprecated models.
 * Pricing fields remain `null` with `pricingVerified: false` unless explicitly
 * verified from official provider pricing metadata.
 */

export const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

/**
 * Verified capability metadata for supported providers.
 * Cost tiers guide economical-first routing without inventing dollar figures.
 */
export const SUPPORTED_MODELS = [
  // Google Gemini (uses x-goog-api-key header, never ?key= query param)
  {
    id: 'gemini-3.5-flash-lite',
    provider: 'gemini',
    name: 'Gemini 3.5 Flash-Lite',
    costTier: 'economical',
    contextWindow: 1048576,
    multilingual: true,
    supportedLanguages: ['en', 'ar', 'bn'],
    reasoning: false,
    toolCalling: true,
    verified: true,
    pricingVerified: false,
    inputPerMillionUsd: null,
    outputPerMillionUsd: null,
  },
  {
    id: 'gemini-helium',
    provider: 'gemini',
    name: 'Gemini Helium',
    costTier: 'economical',
    contextWindow: 1048576,
    multilingual: true,
    supportedLanguages: ['en', 'ar', 'bn'],
    reasoning: true,
    toolCalling: true,
    verified: true,
    pricingVerified: false,
    inputPerMillionUsd: null,
    outputPerMillionUsd: null,
  },
  {
    id: 'gemini-4-neon',
    provider: 'gemini',
    name: 'Gemini 4 Neon',
    costTier: 'standard',
    contextWindow: 1048576,
    multilingual: true,
    supportedLanguages: ['en', 'ar', 'bn'],
    reasoning: true,
    toolCalling: true,
    verified: true,
    pricingVerified: false,
    inputPerMillionUsd: null,
    outputPerMillionUsd: null,
  },
  // OpenAI
  {
    id: 'gpt-4o-mini',
    provider: 'openai',
    name: 'GPT-4o mini',
    costTier: 'economical',
    contextWindow: 128000,
    multilingual: true,
    supportedLanguages: ['en', 'ar', 'bn'],
    reasoning: false,
    toolCalling: true,
    verified: true,
    pricingVerified: false,
    inputPerMillionUsd: null,
    outputPerMillionUsd: null,
  },
  {
    id: 'gpt-4.1-mini',
    provider: 'openai',
    name: 'GPT-4.1 mini',
    costTier: 'economical',
    contextWindow: 128000,
    multilingual: true,
    supportedLanguages: ['en', 'ar', 'bn'],
    reasoning: true,
    toolCalling: true,
    verified: true,
    pricingVerified: false,
    inputPerMillionUsd: null,
    outputPerMillionUsd: null,
  },
  {
    id: 'gpt-4o',
    provider: 'openai',
    name: 'GPT-4o',
    costTier: 'standard',
    contextWindow: 128000,
    multilingual: true,
    supportedLanguages: ['en', 'ar', 'bn'],
    reasoning: true,
    toolCalling: true,
    verified: true,
    pricingVerified: false,
    inputPerMillionUsd: null,
    outputPerMillionUsd: null,
  },
  // Anthropic
  {
    id: 'claude-3-5-haiku-latest',
    provider: 'anthropic',
    name: 'Claude 3.5 Haiku',
    costTier: 'economical',
    contextWindow: 200000,
    multilingual: true,
    supportedLanguages: ['en', 'ar', 'bn'],
    reasoning: false,
    toolCalling: true,
    verified: true,
    pricingVerified: false,
    inputPerMillionUsd: null,
    outputPerMillionUsd: null,
  },
  {
    id: 'claude-3-7-sonnet-latest',
    provider: 'anthropic',
    name: 'Claude 3.7 Sonnet',
    costTier: 'standard',
    contextWindow: 200000,
    multilingual: true,
    supportedLanguages: ['en', 'ar', 'bn'],
    reasoning: true,
    toolCalling: true,
    verified: true,
    pricingVerified: false,
    inputPerMillionUsd: null,
    outputPerMillionUsd: null,
  },
];

export const PROVIDER_IDS = ['gemini', 'openai', 'anthropic', 'custom'];

/**
 * Discovers which AI providers are configured purely from server-side env vars.
 * NEVER returns secret values — only safe status metadata.
 */
export function discoverConfiguredProviders(env = {}) {
  const safe = (key) => (typeof env?.[key] === 'string' ? env[key].trim() : '');
  const geminiConfigured = Boolean(safe('GEMINI_API_KEY') || safe('GOOGLE_API_KEY'));
  const openaiConfigured = Boolean(safe('OPENAI_API_KEY'));
  const anthropicConfigured = Boolean(safe('ANTHROPIC_API_KEY'));
  const customBaseUrl = safe('AI_CUSTOM_BASE_URL');
  const customModel = safe('AI_CUSTOM_MODEL');
  const customConfigured = Boolean(
    customBaseUrl &&
      /^https:\/\//.test(customBaseUrl) &&
      safe('AI_CUSTOM_API_KEY') &&
      customModel &&
      !DEPRECATED_MODELS.has(customModel),
  );

  return [
    {
      id: 'gemini',
      name: 'Google Gemini',
      configured: geminiConfigured,
      envVars: ['GEMINI_API_KEY'],
      modelsEndpointConfigured: geminiConfigured,
    },
    {
      id: 'openai',
      name: 'OpenAI',
      configured: openaiConfigured,
      envVars: ['OPENAI_API_KEY'],
      modelsEndpointConfigured: openaiConfigured,
    },
    {
      id: 'anthropic',
      name: 'Anthropic',
      configured: anthropicConfigured,
      envVars: ['ANTHROPIC_API_KEY'],
      modelsEndpointConfigured: anthropicConfigured,
    },
    {
      id: 'custom',
      name: 'Custom OpenAI-Compatible',
      configured: customConfigured,
      envVars: ['AI_CUSTOM_BASE_URL', 'AI_CUSTOM_API_KEY', 'AI_CUSTOM_MODEL'],
      modelsEndpointConfigured: false,
      ...(customConfigured ? { customModel } : {}),
    },
  ];
}

/**
 * Returns models available for currently configured and non-disabled providers.
 * Filters out deprecated models. Sets `liveConfirmed` strictly true ONLY when
 * live discovery from the provider API explicitly returned that model ID.
 * When live discovery returns a non-empty list for a provider, models absent
 * from that live list are excluded (fail-closed against stale registry entries).
 */
export function getAvailableModels(
  configuredProviders,
  liveModelsByProvider = {},
  options = {},
) {
  const disabled = new Set(
    Array.isArray(options.disabledProviders)
      ? options.disabledProviders.map((id) => String(id).toLowerCase())
      : [],
  );
  const enabled = new Map();
  for (const provider of configuredProviders ?? []) {
    if (provider?.configured && !disabled.has(provider.id)) {
      enabled.set(provider.id, provider);
    }
  }

  const results = [];
  for (const model of SUPPORTED_MODELS) {
    if (DEPRECATED_MODELS.has(model.id)) continue;
    if (!enabled.has(model.provider)) continue;
    const liveIds = liveModelsByProvider?.[model.provider];
    const hasLiveList = Array.isArray(liveIds) && liveIds.length > 0;
    if (hasLiveList && !liveIds.includes(model.id)) {
      continue;
    }
    results.push({
      ...model,
      liveConfirmed: hasLiveList ? true : false,
    });
  }

  const customProvider = enabled.get('custom');
  if (customProvider?.customModel && !DEPRECATED_MODELS.has(customProvider.customModel)) {
    results.push({
      id: customProvider.customModel,
      provider: 'custom',
      name: `Custom (${customProvider.customModel})`,
      costTier: 'economical',
      contextWindow: null,
      multilingual: true,
      supportedLanguages: ['en', 'ar', 'bn'],
      reasoning: false,
      toolCalling: false,
      verified: false,
      liveConfirmed: false,
      pricingVerified: false,
      inputPerMillionUsd: null,
      outputPerMillionUsd: null,
    });
  }

  return results;
}

/**
 * Merges live API-discovered model IDs with our verified registry metadata
 * without inventing pricing or capabilities for unknown models.
 */
export function mergeDiscoveredModels(providerId, liveIds = []) {
  const registryById = new Map(
    SUPPORTED_MODELS.filter((m) => m.provider === providerId).map((m) => [m.id, m]),
  );
  const out = [];
  for (const rawId of liveIds) {
    if (typeof rawId !== 'string') continue;
    const id = rawId.replace(/^models\//, '').trim();
    if (!id || DEPRECATED_MODELS.has(id)) continue;
    if (registryById.has(id)) {
      out.push({ ...registryById.get(id), liveConfirmed: true });
    }
  }
  return out;
}

/**
 * Ordered candidate list for smart economical-first routing and failover.
 * - Filters out deprecated models.
 * - Respects manual preferred model first (if available and allowed).
 * - Prefers models verified for the requested language (`en`, `ar`, `bn`).
 * - Escalates to `standard` tier ONLY when complexity is `complex` AND
 *   `economicalFirst === false` AND `allowEscalation === true`.
 */
export function selectModelCandidates(availableModels, criteria = {}) {
  if (!Array.isArray(availableModels) || availableModels.length === 0) return [];

  const disabled = new Set(
    Array.isArray(criteria.disabledProviders)
      ? criteria.disabledProviders.map((id) => String(id).toLowerCase())
      : [],
  );
  const priorityOrder = Array.isArray(criteria.providerPriority)
    ? criteria.providerPriority.map((id) => String(id).toLowerCase())
    : [];

  const eligible = availableModels.filter(
    (m) => m && !DEPRECATED_MODELS.has(m.id) && !disabled.has(m.provider),
  );
  if (eligible.length === 0) return [];

  const lang = criteria.lang || 'en';
  const economicalFirst = criteria.economicalFirst !== false;
  const allowEscalation = criteria.allowEscalation === true;
  const complexity = criteria.complexity || 'simple';
  const isComplex =
    complexity === 'complex' ||
    (typeof criteria.question === 'string' && criteria.question.length > 260) ||
    /(compare|analyse|analyze|complex|مقارنة|قارن|تحليل|তুলনা)/i.test(criteria.question || '');

  const scored = eligible.map((model, index) => {
    let score = 0;

    // Live-confirmed models rank ahead of unverified entries
    if (model.liveConfirmed === true) score += 35;

    // Language capability
    const supportsLang =
      Array.isArray(model.supportedLanguages)
        ? model.supportedLanguages.includes(lang)
        : Boolean(model.multilingual);
    if (supportsLang) score += 40;
    else if (criteria.requiresMultilingual) score -= 50;

    // Admin-configured provider priority order (neutral when empty)
    const pIdx = priorityOrder.indexOf(model.provider);
    if (pIdx !== -1) {
      score += Math.max(10, 50 - pIdx * 10);
    }

    // Preferred provider / model (manual mode)
    if (criteria.preferredModel && model.id === criteria.preferredModel) {
      if (!criteria.preferredProvider || model.provider === criteria.preferredProvider) {
        score += 200;
      }
    } else if (criteria.preferredProvider && model.provider === criteria.preferredProvider) {
      score += 25;
    }

    // Cost tier & escalation policy
    if (isComplex && !economicalFirst && allowEscalation) {
      if (model.costTier === 'standard') score += 60;
      if (model.reasoning) score += 20;
    } else {
      if (model.costTier === 'economical') score += 60;
      else if (model.costTier === 'standard') score += allowEscalation ? 10 : -10;
    }

    // Prefer verified metadata over unverified custom
    if (model.verified) score += 10;

    return { model, score, index };
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);

  const ordered = scored.map((entry) => entry.model);
  if (criteria.fallbackEnabled === false) {
    return ordered.slice(0, 1);
  }
  return ordered;
}

/** Backwards-compatible single-model selector. */
export function selectOptimalModel(availableModels, criteria = {}) {
  return selectModelCandidates(availableModels, criteria)[0] ?? null;
}

/* ------------------------------------------------------------------ *
 * Retry-After, quota detection & exponential backoff with jitter
 * ------------------------------------------------------------------ */

export function parseRetryAfterMs(headerValue, maxMs = 5000) {
  if (headerValue == null) return null;
  const raw = String(headerValue).trim();
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(maxMs, Math.round(seconds * 1000));
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.min(maxMs, Math.max(0, dateMs - Date.now()));
  }
  return null;
}

export function isQuotaExhausted(status, message = '') {
  const text = String(message || '');
  if (status === 402) return true;
  if (
    /(insufficient[_ ]?quota|quota[_ ]?exceeded|exceeded your current quota|billing|credits?\s*exhausted|hard\s*limit)/i.test(
      text,
    )
  ) {
    return true;
  }
  return false;
}

export function isRetryableStatus(status, message = '') {
  if (isQuotaExhausted(status, message)) return false;
  return status === 429 || status === 408 || status === 502 || status === 503 || status === 504 || status >= 500;
}

export function computeBackoffMs(attempt = 0, retryAfterMs = null, baseMs = 250, maxMs = 4000, randFn = Math.random) {
  if (typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs >= 0) {
    return Math.min(maxMs, retryAfterMs);
  }
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  const jitter = Math.round(randFn() * Math.min(200, exp * 0.35));
  return Math.min(maxMs, exp + jitter);
}

/* ------------------------------------------------------------------ *
 * Bounded in-memory rate limiter & daily/monthly budget tracker
 * ------------------------------------------------------------------ */

export function createRateLimiter({ maxRequests = 20, windowMs = 60_000, maxKeys = 1000 } = {}) {
  const buckets = new Map();

  return {
    check(key, now = Date.now()) {
      const k = String(key || 'anon').slice(0, 128);
      // Bound memory growth in long-lived serverless containers.
      if (buckets.size > maxKeys) {
        const cutoff = now - windowMs;
        for (const [entryKey, timestamps] of buckets.entries()) {
          if (timestamps.length === 0 || timestamps[timestamps.length - 1] < cutoff) {
            buckets.delete(entryKey);
          }
        }
      }
      const cutoff = now - windowMs;
      const existing = (buckets.get(k) ?? []).filter((ts) => ts > cutoff);
      if (existing.length >= maxRequests) {
        const retryAfterMs = Math.max(1000, existing[0] + windowMs - now);
        buckets.set(k, existing);
        return { allowed: false, remaining: 0, retryAfterMs };
      }
      existing.push(now);
      buckets.set(k, existing);
      return { allowed: true, remaining: Math.max(0, maxRequests - existing.length), retryAfterMs: 0 };
    },
    reset() {
      buckets.clear();
    },
  };
}

export function createBudgetLedger({ dailyLimit = 500, monthlyLimit = 10000 } = {}) {
  let dayKey = '';
  let monthKey = '';
  let dailyRequests = 0;
  let monthlyRequests = 0;
  let dailyReserved = 0;
  let monthlyReserved = 0;
  let dailyTokens = 0;
  let monthlyTokens = 0;
  let totalProviderAttempts = 0;
  let failedAttempts = 0;
  let seq = 0;
  const activeReservations = new Map();

  function roll(now = new Date()) {
    const iso = now.toISOString();
    const d = iso.slice(0, 10);
    const m = iso.slice(0, 7);
    if (d !== dayKey) {
      dayKey = d;
      dailyRequests = 0;
      dailyReserved = 0;
      dailyTokens = 0;
    }
    if (m !== monthKey) {
      monthKey = m;
      monthlyRequests = 0;
      monthlyReserved = 0;
      monthlyTokens = 0;
    }
  }

  return {
    /**
     * Atomically checks and reserves one request slot synchronously BEFORE
     * calling any upstream AI provider, preventing concurrent TOCTOU bypasses.
     */
    reserve(limits = {}, now = new Date()) {
      roll(now);
      const effDaily =
        typeof limits.dailyLimit === 'number' && limits.dailyLimit > 0
          ? Math.min(dailyLimit, limits.dailyLimit)
          : dailyLimit;
      const effMonthly =
        typeof limits.monthlyLimit === 'number' && limits.monthlyLimit > 0
          ? Math.min(monthlyLimit, limits.monthlyLimit)
          : monthlyLimit;

      if (dailyRequests + dailyReserved >= effDaily) {
        return { allowed: false, reason: 'daily_limit', reservationId: null };
      }
      if (monthlyRequests + monthlyReserved >= effMonthly) {
        return { allowed: false, reason: 'monthly_limit', reservationId: null };
      }
      seq += 1;
      const reservationId = `res-${dayKey}-${seq}`;
      dailyReserved += 1;
      monthlyReserved += 1;
      activeReservations.set(reservationId, { dayKey, monthKey });
      return { allowed: true, reason: null, reservationId };
    },

    /**
     * Reconciles a reservation after completion or failure.
     * - If `chargeRequest` is true (default when any provider call was attempted),
     *   moves the reserved slot into counted requests so failed/cost-bearing calls
     *   stay accounted for.
     * - Tracks total provider attempts and failed attempts accurately.
     */
    reconcile(reservationId, { tokensUsed = 0, attemptsCount = 0, failedCount = 0, chargeRequest = true } = {}, now = new Date()) {
      roll(now);
      const res = activeReservations.get(reservationId);
      if (res) {
        activeReservations.delete(reservationId);
        if (res.dayKey === dayKey && dailyReserved > 0) dailyReserved -= 1;
        if (res.monthKey === monthKey && monthlyReserved > 0) monthlyReserved -= 1;
      }
      if (chargeRequest) {
        dailyRequests += 1;
        monthlyRequests += 1;
      }
      const safeTokens = Number.isFinite(tokensUsed) && tokensUsed > 0 ? Math.round(tokensUsed) : 0;
      dailyTokens += safeTokens;
      monthlyTokens += safeTokens;
      totalProviderAttempts += Math.max(0, Math.round(attemptsCount || 0));
      failedAttempts += Math.max(0, Math.round(failedCount || 0));
    },

    snapshot(now = new Date()) {
      roll(now);
      return {
        day: dayKey,
        month: monthKey,
        dailyRequests,
        monthlyRequests,
        dailyReserved,
        monthlyReserved,
        dailyTokens,
        monthlyTokens,
        totalProviderAttempts,
        failedAttempts,
        dailyLimit,
        monthlyLimit,
        enforcement: 'instance_atomic',
        costReliable: false,
        estimatedCostUsd: null,
        note: 'Instance-local atomic reservations only; not a distributed hard spending cap. Verify exact billing in your provider dashboard.',
      };
    },

    reset() {
      dayKey = '';
      monthKey = '';
      dailyRequests = 0;
      monthlyRequests = 0;
      dailyReserved = 0;
      monthlyReserved = 0;
      dailyTokens = 0;
      monthlyTokens = 0;
      totalProviderAttempts = 0;
      failedAttempts = 0;
      activeReservations.clear();
    },
  };
}

export function createUsageTracker(options = {}) {
  const ledger = createBudgetLedger(options);
  return {
    canSpend(now = new Date(), limits = {}) {
      const check = ledger.reserve(limits, now);
      if (check.allowed && check.reservationId) {
        ledger.reconcile(check.reservationId, { chargeRequest: false }, now);
        return { allowed: true, reason: null };
      }
      return { allowed: false, reason: check.reason };
    },
    record(tokens = 0, now = new Date()) {
      const check = ledger.reserve({ dailyLimit: Number.MAX_SAFE_INTEGER, monthlyLimit: Number.MAX_SAFE_INTEGER }, now);
      if (check.reservationId) {
        ledger.reconcile(check.reservationId, { tokensUsed: tokens, attemptsCount: 1, chargeRequest: true }, now);
      }
    },
    snapshot(now = new Date()) {
      return ledger.snapshot(now);
    },
    reset() {
      ledger.reset();
    },
  };
}
