/**
 * Public-safe global Aseel AI configuration stored in `public.store_settings`
 * (`id = 'global'`, `settings_json.aseelAi`).
 *
 * Strictly NO API keys, tokens, or secrets are allowed in this object.
 * Admin writes require `public.is_admin()` via existing `store_settings` RLS.
 * Provider/model defaults stay empty so no vendor or model is permanently hardcoded.
 */

import { DEPRECATED_MODELS } from './aiRegistry.mjs';

export const ASEEL_SETTINGS_KEY = 'aseelAi';

export const DEFAULT_ASEEL_AI_CONFIG = {
  enabled: true,
  routingMode: 'auto', // 'auto' | 'manual'
  economicalFirst: true,
  allowEscalation: false,
  fallbackEnabled: true,
  providerPriority: [], // empty = neutral order across configured providers
  disabledProviders: [],
  preferredProvider: '',
  preferredModel: '',
  maxReplyChars: 600,
  maxInputChars: 500,
  dailyRequestLimit: 500,
  monthlyRequestLimit: 10000,
  citeSources: true,
  welcomeEn: "Hello, I'm Aseel — PawNest's assistant. Ask about our birds, habitats, prices, delivery, pet care, or a showroom visit.",
  welcomeAr: 'أهلاً، أنا أصيل — مساعد باونست. اسألني عن الطيور أو البيوت أو الأسعار أو التوصيل أو العناية بالحيوانات الأليفة أو زيارة المعرض.',
  languages: ['en', 'ar', 'bn'],
  safeActions: {
    inquiryDraft: true,
    visitSlots: true,
    missLogging: true,
    whatsappHandoff: true,
  },
  updatedAt: null,
};

const SECRET_LIKE = /(api[_-]?key|apikey|access[_-]?token|token=|secret|bearer|authorization|sk-[a-z0-9]|AIza[0-9A-Za-z])/i;
const VALID_PROVIDERS = new Set(['', 'gemini', 'openai', 'anthropic', 'custom']);
const VALID_NON_EMPTY_PROVIDERS = new Set(['gemini', 'openai', 'anthropic', 'custom']);
const VALID_LANGS = new Set(['en', 'ar', 'bn']);

function clampInt(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function cleanText(value, maxLen, fallback) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || SECRET_LIKE.test(trimmed)) return fallback;
  return trimmed.slice(0, maxLen);
}

function cleanProviderList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const id = item.trim().toLowerCase();
    if (VALID_NON_EMPTY_PROVIDERS.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Strips any unknown or secret-bearing fields and validates ranges.
 */
export function sanitiseAseelAiConfig(raw) {
  const base = DEFAULT_ASEEL_AI_CONFIG;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...base,
      providerPriority: [],
      disabledProviders: [],
      languages: [...base.languages],
      safeActions: { ...base.safeActions },
    };
  }

  const preferredProvider =
    typeof raw.preferredProvider === 'string' && VALID_PROVIDERS.has(raw.preferredProvider.trim())
      ? raw.preferredProvider.trim()
      : '';

  const rawModel = typeof raw.preferredModel === 'string' ? raw.preferredModel.trim() : '';
  const preferredModel =
    rawModel &&
    !SECRET_LIKE.test(rawModel) &&
    !DEPRECATED_MODELS.has(rawModel) &&
    /^[A-Za-z0-9._:-]{2,80}$/.test(rawModel)
      ? rawModel
      : '';

  const languages = Array.isArray(raw.languages)
    ? Array.from(new Set(raw.languages.filter((l) => typeof l === 'string' && VALID_LANGS.has(l))))
    : [...base.languages];

  const rawActions = raw.safeActions && typeof raw.safeActions === 'object' ? raw.safeActions : {};
  const safeActions = {
    inquiryDraft: typeof rawActions.inquiryDraft === 'boolean' ? rawActions.inquiryDraft : base.safeActions.inquiryDraft,
    visitSlots: typeof rawActions.visitSlots === 'boolean' ? rawActions.visitSlots : base.safeActions.visitSlots,
    missLogging: typeof rawActions.missLogging === 'boolean' ? rawActions.missLogging : base.safeActions.missLogging,
    whatsappHandoff:
      typeof rawActions.whatsappHandoff === 'boolean' ? rawActions.whatsappHandoff : base.safeActions.whatsappHandoff,
  };

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    routingMode: raw.routingMode === 'manual' ? 'manual' : 'auto',
    economicalFirst: typeof raw.economicalFirst === 'boolean' ? raw.economicalFirst : base.economicalFirst,
    allowEscalation: typeof raw.allowEscalation === 'boolean' ? raw.allowEscalation : base.allowEscalation,
    fallbackEnabled: typeof raw.fallbackEnabled === 'boolean' ? raw.fallbackEnabled : base.fallbackEnabled,
    providerPriority: cleanProviderList(raw.providerPriority),
    disabledProviders: cleanProviderList(raw.disabledProviders),
    preferredProvider,
    preferredModel,
    maxReplyChars: clampInt(raw.maxReplyChars, 200, 2000, base.maxReplyChars),
    maxInputChars: clampInt(raw.maxInputChars, 100, 1000, base.maxInputChars),
    dailyRequestLimit: clampInt(raw.dailyRequestLimit, 10, 50000, base.dailyRequestLimit),
    monthlyRequestLimit: clampInt(raw.monthlyRequestLimit, 100, 500000, base.monthlyRequestLimit),
    citeSources: typeof raw.citeSources === 'boolean' ? raw.citeSources : base.citeSources,
    welcomeEn: cleanText(raw.welcomeEn, 300, base.welcomeEn),
    welcomeAr: cleanText(raw.welcomeAr, 300, base.welcomeAr),
    languages: languages.length > 0 ? languages : [...base.languages],
    safeActions,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

/**
 * Remote global config ALWAYS takes precedence over localStorage cache so a
 * browser cannot override Admin's published global AI policy.
 */
export function resolveGlobalAseelConfig(remoteRaw, localCacheRaw) {
  if (remoteRaw && typeof remoteRaw === 'object' && !Array.isArray(remoteRaw)) {
    return sanitiseAseelAiConfig(remoteRaw);
  }
  return sanitiseAseelAiConfig(localCacheRaw);
}
