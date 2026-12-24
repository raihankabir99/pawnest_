import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeBackoffMs,
  createRateLimiter,
  createUsageTracker,
  discoverConfiguredProviders,
  getAvailableModels,
  isQuotaExhausted,
  isRetryableStatus,
  parseRetryAfterMs,
  selectModelCandidates,
} from './aiRegistry.mjs';
import { resolveGlobalAseelConfig, sanitiseAseelAiConfig } from './aseelConfig.mjs';
import {
  ALLOWED_PUBLIC_TABLES,
  FORBIDDEN_TABLES,
  retrievePublicPawNestContext,
  sanitizePublicStoreSettings,
} from './aseelRetrieval.mjs';
import { executeWithFailover } from './aseelProviders.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');

test('discoverConfiguredProviders detects server env vars without leaking secrets', () => {
  const providers = discoverConfiguredProviders({
    GEMINI_API_KEY: 'super-secret-gemini-value',
    OPENAI_API_KEY: '',
    ANTHROPIC_API_KEY: 'super-secret-anthropic-value',
  });
  const json = JSON.stringify(providers);
  assert.equal(json.includes('super-secret'), false);
  assert.equal(providers.find((p) => p.id === 'gemini')?.configured, true);
  assert.equal(providers.find((p) => p.id === 'openai')?.configured, false);
  assert.equal(providers.find((p) => p.id === 'anthropic')?.configured, true);
  assert.equal(providers.find((p) => p.id === 'custom')?.configured, false);
});

test('selectModelCandidates orders economical multilingual models first and honors fallbackEnabled=false', () => {
  const providers = discoverConfiguredProviders({
    GEMINI_API_KEY: 'g-key',
    OPENAI_API_KEY: 'o-key',
  });
  const available = getAvailableModels(providers);
  const candidates = selectModelCandidates(available, {
    lang: 'ar',
    complexity: 'simple',
    economicalFirst: true,
    fallbackEnabled: true,
  });
  assert.ok(candidates.length >= 2);
  assert.equal(candidates[0].costTier, 'economical');

  const single = selectModelCandidates(available, {
    lang: 'bn',
    fallbackEnabled: false,
  });
  assert.equal(single.length, 1);
});

test('Retry-After, quota exhaustion, and backoff behave safely', () => {
  assert.equal(parseRetryAfterMs('2'), 2000);
  assert.equal(parseRetryAfterMs('99'), 5000);
  assert.equal(isQuotaExhausted(429, 'You exceeded your current quota, check billing'), true);
  assert.equal(isQuotaExhausted(402, ''), true);
  assert.equal(isRetryableStatus(429, 'Rate limit exceeded'), true);
  assert.equal(isRetryableStatus(429, 'insufficient_quota'), false);
  assert.equal(isRetryableStatus(404, 'Not found'), false);
  assert.equal(computeBackoffMs(0, 1500), 1500);
  assert.equal(computeBackoffMs(1, null, 200, 4000, () => 0.5), 470);
});

test('rate limiter and usage tracker enforce bounded caps', () => {
  const limiter = createRateLimiter({ maxRequests: 2, windowMs: 1000 });
  assert.equal(limiter.check('ip1', 100).allowed, true);
  assert.equal(limiter.check('ip1', 200).allowed, true);
  assert.equal(limiter.check('ip1', 300).allowed, false);
  assert.equal(limiter.check('ip1', 1300).allowed, true);

  const tracker = createUsageTracker({ dailyLimit: 2, monthlyLimit: 5 });
  assert.equal(tracker.canSpend(new Date('2026-12-23T10:00:00Z')).allowed, true);
  tracker.record(100, new Date('2026-12-23T10:00:00Z'));
  tracker.record(150, new Date('2026-12-23T10:05:00Z'));
  const blocked = tracker.canSpend(new Date('2026-12-23T10:10:00Z'));
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'daily_limit');
  const snap = tracker.snapshot(new Date('2026-12-23T10:10:00Z'));
  assert.equal(snap.dailyTokens, 250);
  assert.equal(snap.costReliable, false);
  assert.equal(snap.estimatedCostUsd, null);
});

test('executeWithFailover skips retries on quota exhaustion and fails over cleanly with header auth', async () => {
  const calls = [];
  const sleeps = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} });
    if (String(url).includes('generativelanguage.googleapis.com')) {
      return new Response('{"error":"insufficient_quota"}', { status: 429 });
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'PawNest delivers across Al Ahsa and Khobar.' } }],
        usage: { total_tokens: 42 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const providers = discoverConfiguredProviders({
    GEMINI_API_KEY: 'test-gemini-key',
    OPENAI_API_KEY: 'test-openai-key',
  });
  const candidates = selectModelCandidates(getAvailableModels(providers), {
    preferredProvider: 'gemini',
    economicalFirst: true,
    fallbackEnabled: true,
  });

  const res = await executeWithFailover({
    candidates,
    systemPrompt: 'PawNest only',
    messages: [{ role: 'visitor', text: 'Do you deliver to Khobar?' }],
    env: { GEMINI_API_KEY: 'test-gemini-key', OPENAI_API_KEY: 'test-openai-key' },
    fetchImpl: fakeFetch,
    sleepImpl: async (ms) => { sleeps.push(ms); },
    maxRetriesPerModel: 2,
  });

  assert.equal(res.ok, true);
  assert.equal(res.provider, 'openai');
  assert.equal(res.failoverUsed, true);
  assert.equal(res.tokensUsed, 42);
  // Gemini API key must NEVER appear in the URL query string.
  const geminiCall = calls.find((c) => c.url.includes('generativelanguage.googleapis.com'));
  assert.ok(geminiCall);
  assert.equal(geminiCall.url.includes('test-gemini-key'), false);
  assert.equal(geminiCall.headers['x-goog-api-key'], 'test-gemini-key');
  // Quota exhaustion must NOT sleep/retry repeatedly on Gemini.
  assert.equal(sleeps.length, 0);
});

test('aseelConfig strips deprecated models/secrets and remote global config wins over localStorage', () => {
  const sanitized = sanitiseAseelAiConfig({
    enabled: false,
    preferredModel: 'gemini-1.5-flash',
    welcomeEn: 'sk-secretapikeyvalue12345678',
    maxReplyChars: 99999,
  });
  assert.equal(sanitized.enabled, false);
  assert.equal(sanitized.preferredModel, '');
  assert.ok(!sanitized.welcomeEn.includes('sk-'));
  assert.equal(sanitized.maxReplyChars, 2000);

  const resolved = resolveGlobalAseelConfig(
    { enabled: false, routingMode: 'manual', preferredModel: 'gpt-4o-mini' },
    { enabled: true, routingMode: 'auto' },
  );
  assert.equal(resolved.enabled, false);
  assert.equal(resolved.routingMode, 'manual');
  assert.equal(resolved.preferredModel, 'gpt-4o-mini');
});

test('retrievePublicPawNestContext queries only allowlisted tables and strips private/promo fields', async () => {
  const requestedTables = [];
  const fakeFetch = async (url) => {
    const match = String(url).match(/\/rest\/v1\/([a-z_]+)\?/);
    const table = match?.[1] ?? 'unknown';
    requestedTables.push(table);
    assert.equal(ALLOWED_PUBLIC_TABLES.includes(table), true, `Unexpected table: ${table}`);
    assert.equal(FORBIDDEN_TABLES.includes(table), false, `Forbidden table queried: ${table}`);

    if (table === 'store_settings') {
      return new Response(
        JSON.stringify([
          {
            settings_json: {
              storeName: 'PawNest',
              address: 'Al Hofuf',
              secretInternalNote: 'TOP SECRET',
              promoBackup: 'HIDDEN20',
              aseelAi: { enabled: true, maxReplyChars: 550 },
            },
          },
        ]),
        { status: 200 },
      );
    }
    if (table === 'products') {
      return new Response(
        JSON.stringify([
          {
            id: 'cage-1',
            sku: 'PN-C1',
            name_en: 'Oasis Aviary Cage',
            regular_price: 490,
            short_description_en: 'Powder-coated steel habitat',
            featured: true,
            inventory_tracking_mode: 'product',
          },
        ]),
        { status: 200 },
      );
    }
    return new Response('[]', { status: 200 });
  };

  const ctx = await retrievePublicPawNestContext({
    question: 'Oasis Aviary Cage price',
    lang: 'en',
    env: {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anon-public-key-1234567890',
    },
    fetchImpl: fakeFetch,
  });

  assert.equal(ctx.source, 'supabase');
  assert.equal(ctx.globalConfig.maxReplyChars, 550);
  assert.ok(ctx.contextText.includes('Oasis Aviary Cage'));
  assert.ok(ctx.contextText.includes('SAR 490.00'));
  assert.equal(ctx.contextText.includes('TOP SECRET'), false);
  assert.equal(ctx.contextText.includes('HIDDEN20'), false);

  const sanitized = sanitizePublicStoreSettings({ storeName: 'PawNest', promoCodes: ['SECRET'] });
  assert.equal(JSON.stringify(sanitized).includes('SECRET'), false);
});

test('security and integration invariants across api/, vercel.json, ChatBot, and Automation', () => {
  const apiSrc = fs.readFileSync(path.join(ROOT, 'api/aseel-ai.ts'), 'utf8');
  const handlerSrc = fs.readFileSync(path.join(ROOT, 'src/lib/aseelApiHandler.mjs'), 'utf8');
  const vercelSrc = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
  const chatSrc = fs.readFileSync(path.join(ROOT, 'src/components/bot/ChatBot.tsx'), 'utf8');
  const autoSrc = fs.readFileSync(path.join(ROOT, 'src/lib/automation.ts'), 'utf8');
  const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');

  assert.doesNotMatch(apiSrc, /@vercel\/node/);
  assert.match(apiSrc, /handleAseelRequest/);
  assert.doesNotMatch(handlerSrc, /gemini-1\.5-flash/);
  assert.doesNotMatch(handlerSrc, /\?key=/);
  assert.doesNotMatch(handlerSrc, /error\?\.message/);
  assert.match(handlerSrc, /classifyDomain/);
  assert.match(handlerSrc, /retrievePublicPawNestContext/);
  assert.match(handlerSrc, /executeWithFailover/);
  assert.match(handlerSrc, /verifyAdminRequest/);
  assert.match(handlerSrc, /budgetLedger\.reserve/);

  // vercel.json must exclude /api/ from SPA rewrite
  assert.match(vercelSrc, /\(\?!api\/\)/);

  // ChatBot must call requestAseelReply even without grounded match, with retry & duplicate guard
  assert.match(chatSrc, /requestAseelReply/);
  assert.match(chatSrc, /inFlightRef/);
  assert.match(chatSrc, /errorState/);

  // automation.ts must support relative /api/ paths
  assert.match(autoSrc, /RELATIVE_API_PATTERN/);
  assert.doesNotMatch(autoSrc, /gemini-1\.5-flash/);

  // No VITE_ prefixed AI API keys
  assert.doesNotMatch(envExample, /VITE_(GEMINI|OPENAI|ANTHROPIC)_API_KEY/);
});
