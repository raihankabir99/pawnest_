/**
 * Secure server-side allowlist retrieval for PawNest Aseel.
 *
 * Uses Supabase REST API with the public anon key ONLY (honoring RLS; never
 * requires or uses a service-role key). Queries strictly allowlisted public
 * tables and explicit column lists. Never queries promo codes, discounts,
 * campaigns, inquiries, orders, transcripts, staff accounts, or audit logs.
 */

import { ASEEL_SETTINGS_KEY, sanitiseAseelAiConfig } from './aseelConfig.mjs';

export const ALLOWED_PUBLIC_TABLES = Object.freeze([
  'store_settings',
  'categories',
  'products',
  'product_variants',
  'delivery_zones',
  'faq_entries',
  'care_articles',
  'legal_policies',
  'kb_entries',
]);

export const FORBIDDEN_TABLES = Object.freeze([
  'promo_codes',
  'promotions',
  'product_discounts',
  'inquiries',
  'order_drafts',
  'bot_conversations',
  'bot_messages',
  'bot_misses',
  'activity_log',
  'legal_policy_revisions',
  'newsletter_signups',
  'newsletter_subscriptions',
  'inventory',
  'inventory_movements',
]);

const STORE_PUBLIC_FIELDS = [
  'storeName',
  'whatsapp',
  'phone',
  'email',
  'address',
  'openingHours',
  'socialLinks',
];

function stripPromptNoise(value, maxLen = 400) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function queryTokens(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 2);
}

function scoreMatch(haystack, tokens) {
  if (!tokens.length) return 0;
  const lower = String(haystack || '').toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (lower.includes(token)) score += token.length >= 4 ? 2 : 1;
  }
  return score;
}

function isSafeSupabaseConfig(url, anonKey) {
  if (!url || !anonKey) return false;
  if (!/^https:\/\/[a-z0-9.-]+\.supabase\.co\/?$/i.test(url) && !/^http:\/\/localhost(:\d+)?\/?$/i.test(url)) {
    // Still allow custom HTTPS Supabase domains while rejecting unsafe schemes.
    if (!/^https:\/\/[^\s]+$/i.test(url)) return false;
  }
  return anonKey.length >= 16;
}

async function fetchPublicTable(baseUrl, anonKey, table, queryString, fetchImpl, timeoutMs = 3500) {
  if (!ALLOWED_PUBLIC_TABLES.includes(table) || FORBIDDEN_TABLES.includes(table)) {
    throw new Error(`Blocked table access: ${table}`);
  }
  const url = `${baseUrl.replace(/\/$/, '')}/rest/v1/${table}?${queryString}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pure filter that strips any non-public or promo/secret fields from a
 * retrieved `store_settings` JSON blob.
 */
export function sanitizePublicStoreSettings(settingsJson) {
  if (!settingsJson || typeof settingsJson !== 'object' || Array.isArray(settingsJson)) {
    return { storeInfo: null, aseelAi: sanitiseAseelAiConfig(null) };
  }
  const storeInfo = {};
  for (const field of STORE_PUBLIC_FIELDS) {
    const value = settingsJson[field];
    if (typeof value === 'string' && value.trim()) {
      storeInfo[field] = stripPromptNoise(value, 260);
    } else if (field === 'socialLinks' && value && typeof value === 'object' && !Array.isArray(value)) {
      const links = {};
      for (const [k, v] of Object.entries(value)) {
        if (typeof v === 'string' && /^https:\/\//.test(v.trim())) {
          links[k] = v.trim().slice(0, 200);
        }
      }
      if (Object.keys(links).length > 0) storeInfo.socialLinks = links;
    }
  }
  return {
    storeInfo: Object.keys(storeInfo).length > 0 ? storeInfo : null,
    aseelAi: sanitiseAseelAiConfig(settingsJson[ASEEL_SETTINGS_KEY]),
  };
}

/**
 * Retrieves ONLY the global public-safe `aseelAi` config from `store_settings`.
 */
export async function fetchGlobalAseelConfig(env = {}, fetchImpl = globalThis.fetch) {
  const baseUrl = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const anonKey = String(env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!isSafeSupabaseConfig(baseUrl, anonKey) || typeof fetchImpl !== 'function') {
    return { source: 'default', config: sanitiseAseelAiConfig(null), storeInfo: null };
  }
  const rows = await fetchPublicTable(
    baseUrl,
    anonKey,
    'store_settings',
    'select=settings_json,updated_at&id=eq.global&limit=1',
    fetchImpl,
  );
  const first = rows[0];
  if (!first?.settings_json) {
    return { source: 'default', config: sanitiseAseelAiConfig(null), storeInfo: null };
  }
  const sanitized = sanitizePublicStoreSettings(first.settings_json);
  return {
    source: 'supabase',
    config: sanitized.aseelAi,
    storeInfo: sanitized.storeInfo,
  };
}

/**
 * Retrieves relevant, strictly public PawNest facts to ground an AI answer.
 * Never caches live price/availability rows across requests.
 */
export async function retrievePublicPawNestContext({
  question,
  lang = 'en',
  env = {},
  fetchImpl = globalThis.fetch,
  maxChars = 4200,
}) {
  const baseUrl = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const anonKey = String(env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const tokens = queryTokens(question);

  if (!isSafeSupabaseConfig(baseUrl, anonKey) || typeof fetchImpl !== 'function') {
    return {
      source: 'unavailable',
      globalConfig: sanitiseAseelAiConfig(null),
      citations: [],
      contextText: '',
    };
  }

  // Parallel allowlisted queries with explicit safe columns only.
  const [settingsRows, categories, products, variants, zones, faqs, articles, policies, kb] =
    await Promise.all([
      fetchPublicTable(
        baseUrl,
        anonKey,
        'store_settings',
        'select=settings_json,updated_at&id=eq.global&limit=1',
        fetchImpl,
      ),
      fetchPublicTable(
        baseUrl,
        anonKey,
        'categories',
        'select=id,slug,name_en,name_ar,sort_order&visible=eq.true&archived_at=is.null&order=sort_order.asc&limit=40',
        fetchImpl,
      ),
      fetchPublicTable(
        baseUrl,
        anonKey,
        'products',
        'select=id,slug,sku,name_en,name_ar,short_description_en,short_description_ar,description_en,description_ar,brand,product_type,regular_price,featured,inventory_tracking_mode,specs_json&status=eq.active&archived_at=is.null&limit=60',
        fetchImpl,
      ),
      fetchPublicTable(
        baseUrl,
        anonKey,
        'product_variants',
        'select=id,product_id,sku,name_en,name_ar,option_values,price,price_adjustment,active&active=eq.true&limit=120',
        fetchImpl,
      ),
      fetchPublicTable(
        baseUrl,
        anonKey,
        'delivery_zones',
        'select=id,name_en,name_ar,fee,free_over,eta_en,eta_ar,active,sort_order&active=eq.true&order=sort_order.asc&limit=20',
        fetchImpl,
      ),
      fetchPublicTable(
        baseUrl,
        anonKey,
        'faq_entries',
        'select=id,question_en,question_ar,answer_en,answer_ar,sort_order&status=eq.published&order=sort_order.asc&limit=30',
        fetchImpl,
      ),
      fetchPublicTable(
        baseUrl,
        anonKey,
        'care_articles',
        'select=id,slug,title_en,title_ar,excerpt_en,excerpt_ar,category_en,category_ar&status=eq.published&limit=20',
        fetchImpl,
      ),
      fetchPublicTable(
        baseUrl,
        anonKey,
        'legal_policies',
        'select=slug,title_en,title_ar,content_en,content_ar&status=eq.published&limit=10',
        fetchImpl,
      ),
      fetchPublicTable(
        baseUrl,
        anonKey,
        'kb_entries',
        'select=id,category,question,answer,keywords_json&active=eq.true&limit=40',
        fetchImpl,
      ),
    ]);

  const { storeInfo, aseelAi } = sanitizePublicStoreSettings(settingsRows[0]?.settings_json);
  const parts = [];
  const citations = [];

  if (storeInfo) {
    const lines = ['[Store Info]'];
    if (storeInfo.storeName) lines.push(`Name: ${storeInfo.storeName}`);
    if (storeInfo.address) lines.push(`Address: ${storeInfo.address}`);
    if (storeInfo.openingHours) lines.push(`Hours: ${storeInfo.openingHours}`);
    if (storeInfo.whatsapp) lines.push(`WhatsApp: ${storeInfo.whatsapp}`);
    if (storeInfo.phone) lines.push(`Phone: ${storeInfo.phone}`);
    if (storeInfo.email) lines.push(`Email: ${storeInfo.email}`);
    parts.push(lines.join('\n'));
    citations.push('Store info');
  }

  if (categories.length > 0) {
    const catNames = categories
      .slice(0, 20)
      .map((c) => stripPromptNoise(lang === 'ar' && c.name_ar ? c.name_ar : c.name_en, 80))
      .filter(Boolean);
    if (catNames.length > 0) {
      parts.push(`[Categories]\n${catNames.join(', ')}`);
      citations.push('Categories');
    }
  }

  if (products.length > 0) {
    const variantsByProduct = new Map();
    for (const variant of variants) {
      if (!variant?.product_id || variant.active !== true) continue;
      if (!variantsByProduct.has(variant.product_id)) variantsByProduct.set(variant.product_id, []);
      variantsByProduct.get(variant.product_id).push(variant);
    }

    const rankedProducts = products
      .filter((p) => p && typeof p.name_en === 'string')
      .map((p) => ({
        p,
        score:
          scoreMatch(
            `${p.name_en} ${p.name_ar || ''} ${p.sku || ''} ${p.brand || ''} ${p.product_type || ''} ${p.short_description_en || ''} ${p.short_description_ar || ''}`,
            tokens,
          ) + (p.featured ? 0.5 : 0),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);

    const productLines = ['[Published Products — confirm live stock via WhatsApp]'];
    for (const { p } of rankedProducts) {
      const name = stripPromptNoise(lang === 'ar' && p.name_ar ? p.name_ar : p.name_en, 120);
      const desc = stripPromptNoise(
        lang === 'ar' && p.short_description_ar
          ? p.short_description_ar
          : p.short_description_en || (lang === 'ar' ? p.description_ar : p.description_en) || '',
        160,
      );
      const price = Number.isFinite(Number(p.regular_price)) ? `SAR ${Number(p.regular_price).toFixed(2)}` : 'Price on request';
      let line = `- ${name} (SKU: ${stripPromptNoise(p.sku, 40)}, ${price})`;
      if (desc) line += `: ${desc}`;
      if (p.inventory_tracking_mode === 'variant') {
        const pVars = (variantsByProduct.get(p.id) || []).slice(0, 4);
        if (pVars.length > 0) {
          const vLabels = pVars.map((v) => {
            const vName = stripPromptNoise(lang === 'ar' && v.name_ar ? v.name_ar : v.name_en || v.sku, 60);
            const vPrice =
              v.price != null && Number.isFinite(Number(v.price))
                ? `SAR ${Number(v.price).toFixed(2)}`
                : Number.isFinite(Number(p.regular_price)) && Number.isFinite(Number(v.price_adjustment))
                  ? `SAR ${(Number(p.regular_price) + Number(v.price_adjustment)).toFixed(2)}`
                  : '';
            return vPrice ? `${vName} (${vPrice})` : vName;
          });
          line += ` | Variants: ${vLabels.join(', ')}`;
        }
      }
      productLines.push(line);
    }
    if (productLines.length > 1) {
      parts.push(productLines.join('\n'));
      citations.push('Published catalogue');
    }
  }

  if (zones.length > 0) {
    const zoneLines = ['[Active Delivery Zones]'];
    for (const z of zones.slice(0, 10)) {
      const name = stripPromptNoise(lang === 'ar' && z.name_ar ? z.name_ar : z.name_en || z.id, 100);
      const eta = stripPromptNoise(lang === 'ar' && z.eta_ar ? z.eta_ar : z.eta_en || '', 80);
      const fee = z.fee != null && Number.isFinite(Number(z.fee)) ? `SAR ${Number(z.fee)}` : 'confirmed on WhatsApp';
      const freeOver =
        z.free_over != null && Number.isFinite(Number(z.free_over)) ? `, free over SAR ${Number(z.free_over)}` : '';
      zoneLines.push(`- ${name}: ${fee}${freeOver}${eta ? ` (${eta})` : ''}`);
    }
    parts.push(zoneLines.join('\n'));
    citations.push('Delivery zones');
  }

  if (kb.length > 0) {
    const rankedKb = kb
      .map((entry) => ({
        entry,
        score: scoreMatch(
          `${entry.question || ''} ${entry.answer || ''} ${Array.isArray(entry.keywords_json) ? entry.keywords_json.join(' ') : ''}`,
          tokens,
        ),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    if (rankedKb.length > 0) {
      const kbLines = ['[Knowledge Base]'];
      for (const { entry } of rankedKb) {
        kbLines.push(`Q: ${stripPromptNoise(entry.question, 160)} | A: ${stripPromptNoise(entry.answer, 320)}`);
      }
      parts.push(kbLines.join('\n'));
      citations.push('Knowledge base');
    }
  }

  if (faqs.length > 0) {
    const rankedFaqs = faqs
      .map((f) => ({
        f,
        score: scoreMatch(`${f.question_en || ''} ${f.question_ar || ''} ${f.answer_en || ''} ${f.answer_ar || ''}`, tokens),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    if (rankedFaqs.length > 0) {
      const faqLines = ['[FAQs]'];
      for (const { f } of rankedFaqs) {
        const q = stripPromptNoise(lang === 'ar' && f.question_ar ? f.question_ar : f.question_en, 160);
        const a = stripPromptNoise(lang === 'ar' && f.answer_ar ? f.answer_ar : f.answer_en, 280);
        faqLines.push(`Q: ${q} | A: ${a}`);
      }
      parts.push(faqLines.join('\n'));
      citations.push('FAQs');
    }
  }

  if (articles.length > 0) {
    const rankedArticles = articles
      .map((a) => ({
        a,
        score: scoreMatch(`${a.title_en || ''} ${a.title_ar || ''} ${a.excerpt_en || ''} ${a.excerpt_ar || ''}`, tokens),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    if (rankedArticles.length > 0) {
      const artLines = ['[Care Guides]'];
      for (const { a } of rankedArticles) {
        const title = stripPromptNoise(lang === 'ar' && a.title_ar ? a.title_ar : a.title_en, 120);
        const excerpt = stripPromptNoise(lang === 'ar' && a.excerpt_ar ? a.excerpt_ar : a.excerpt_en, 220);
        artLines.push(`- ${title}: ${excerpt}`);
      }
      parts.push(artLines.join('\n'));
      citations.push('Care guides');
    }
  }

  if (policies.length > 0) {
    const rankedPolicies = policies
      .map((p) => ({
        p,
        score: scoreMatch(`${p.slug || ''} ${p.title_en || ''} ${p.title_ar || ''} ${p.content_en || ''}`, tokens),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
    if (rankedPolicies.length > 0) {
      const polLines = ['[Published Store Policies]'];
      for (const { p } of rankedPolicies) {
        const title = stripPromptNoise(lang === 'ar' && p.title_ar ? p.title_ar : p.title_en, 100);
        const content = stripPromptNoise(lang === 'ar' && p.content_ar ? p.content_ar : p.content_en, 320);
        polLines.push(`- ${title}: ${content}`);
      }
      parts.push(polLines.join('\n'));
      citations.push('Policies');
    }
  }

  const combined = parts.join('\n\n').slice(0, maxChars);
  return {
    source: combined ? 'supabase' : 'empty',
    globalConfig: aseelAi,
    citations,
    contextText: combined,
  };
}
