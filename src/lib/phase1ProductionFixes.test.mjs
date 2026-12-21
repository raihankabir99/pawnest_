import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  GUEST_TOKEN_MIN_LENGTH,
  isValidGuestToken,
  generateGuestAccessToken,
  ensureGuestAccessToken,
  followUpIdentityKey,
} from './orderIdentity.mjs';
import { normalisePhone, isValidSaudiPhone, buildOrderMessage } from './orderWorkflow.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* 1. Guest access token generation & validation ------------------------- */

test('P1-01: guest access token uses CSPRNG hex and validates strictly', () => {
  const tokenA = generateGuestAccessToken();
  const tokenB = generateGuestAccessToken();
  assert.notEqual(tokenA, tokenB);
  assert.equal(tokenA.length, 64);
  assert.ok(tokenA.length >= GUEST_TOKEN_MIN_LENGTH);
  assert.match(tokenA, /^[0-9a-f]{64}$/);
  assert.equal(isValidGuestToken(tokenA), true);
  assert.equal(isValidGuestToken(''), false);
  assert.equal(isValidGuestToken('short'), false);
  assert.equal(isValidGuestToken('z'.repeat(64)), false);

  const created = ensureGuestAccessToken({});
  assert.equal(created.created, true);
  assert.equal(isValidGuestToken(created.token), true);
  assert.equal(created.record.guestAccessToken, created.token);

  const reused = ensureGuestAccessToken({ guestAccessToken: tokenA });
  assert.equal(reused.created, false);
  assert.equal(reused.token, tokenA);
  assert.equal(reused.record.guestAccessToken, tokenA);
});

test('P1-01 source: guest RPCs require hashed p_guest_token and strip private fields', () => {
  const sql = read('supabase/migrations/20261221090000_batch1b_reliability.sql');
  const submissions = read('src/lib/submissions.ts');
  const orders = read('src/lib/orders.ts');
  const readback = read('src/lib/orderReadback.mjs');

  assert.match(sql, /add column if not exists guest_token_hash text/);
  assert.match(sql, /create or replace function public\.hash_guest_token/);
  assert.match(sql, /create or replace function public\.constant_time_equals/);
  assert.match(sql, /create or replace function public\.guest_order_projection/);
  // Private/internal columns omitted from guest projection
  const projStart = sql.indexOf('create or replace function public.guest_order_projection');
  const projEnd = sql.indexOf('$$;', projStart);
  const projBody = sql.slice(projStart, projEnd);
  // Explicit allowlist projection must never expose private/internal columns
  assert.doesNotMatch(projBody, /guest_token_hash/);
  assert.doesNotMatch(projBody, /paid_by/);
  assert.doesNotMatch(projBody, /confirmed_by/);
  assert.doesNotMatch(projBody, /status_history/);
  assert.doesNotMatch(projBody, /payment_history/);
  assert.match(projBody, /'reference_code'/);
  assert.match(projBody, /'version'/);

  // Legacy unauthenticated overloads dropped
  assert.match(sql, /drop function if exists public\.order_draft_submit\(uuid, jsonb\)/);
  assert.match(sql, /drop function if exists public\.order_draft_reconcile\(uuid, text\)/);
  assert.match(sql, /drop function if exists public\.update_order_details\(text, text, jsonb\)/);
  assert.match(sql, /drop function if exists public\.staff_order_apply\(uuid, text, text, integer, uuid\)/);

  // Client generates, persists, and sends token
  assert.match(orders, /generateGuestAccessToken\(\)/);
  assert.match(orders, /ensureGuestAccessToken\(/);
  assert.match(readback, /guestAccessToken/);
  assert.match(submissions, /p_guest_token: guestToken/);
  assert.match(submissions, /invalid_token/);
});

/* 2. Canonical Saudi phone normalization -------------------------------- */

test('P1-02: Saudi mobile normalization rejects malformed and double-prefixed inputs', () => {
  const validInputs = [
    '0501234567',
    '050 123 4567',
    '050-123-4567',
    '966501234567',
    '+966501234567',
    '+966 50 123 4567',
  ];
  for (const input of validInputs) {
    const normalized = normalisePhone(input);
    assert.equal(normalized, '+966501234567', `Expected canonical for ${input}`);
    assert.equal(isValidSaudiPhone(normalized), true);
  }

  const invalidInputs = [
    '',
    '050123456',        // too short
    '05012345678',      // too long
    '0401234567',       // landline / non-mobile
    '966966501234567',  // double country code
    '+9660501234567',   // leading 0 after country code
    '050+1234567',      // stray internal plus
    '+966+501234567',   // multiple plus signs
    '050abc4567',       // letters
    '501234567',        // missing 0 or 966 prefix
    '+12025550123',     // non-Saudi number
  ];
  for (const input of invalidInputs) {
    assert.equal(isValidSaudiPhone(input), false, `Should reject ${input}`);
  }

  assert.equal(followUpIdentityKey({ reference: 'PN-26-0001', phone: '0501234567' }), 'PN-26-0001|966501234567');
  assert.equal(followUpIdentityKey({ reference: 'PN-26-0001', phone: '+966501234567' }), 'PN-26-0001|966501234567');
  assert.equal(followUpIdentityKey({ reference: 'PN-26-0001', phone: '966501234567' }), 'PN-26-0001|966501234567');
});

test('P1-02 source: visitForm, whatsapp, promoCodes, and SQL reuse canonical Saudi phone', () => {
  assert.match(read('src/lib/visitForm.mjs'), /isValidSaudiPhone/);
  assert.match(read('src/lib/whatsapp.ts'), /normalisePhone/);
  assert.match(read('src/lib/promoCodes.ts'), /normalisePhone/);
  assert.match(read('src/lib/orders.ts'), /normalisePhone/);
  const sql = read('supabase/migrations/20261221090000_batch1b_reliability.sql');
  assert.match(sql, /create or replace function public\.normalize_saudi_phone/);
  assert.match(sql, /pg_advisory_xact_lock/);
});

/* 3. Mandatory optimistic version & offline payment audit ---------------- */

test('P1-03 source: staff_order_apply forbids NULL/missing p_expected_version', () => {
  const cloud = read('src/lib/cloud.ts');
  const sql = read('supabase/migrations/20261221090000_batch1b_reliability.sql');

  // Client never sends null for p_expected_version
  assert.doesNotMatch(cloud, /p_expected_version:\s*[^\n]*\?\?\s*null/);
  assert.match(cloud, /version_required/);
  assert.match(cloud, /order\.version < 1/);

  // Server rejects null or < 1 expected version
  assert.match(sql, /p_expected_version is null or p_expected_version < 1/);
  assert.match(sql, /'code', 'version_required'/);
});

test('P1-04 source: offline-only payment audit events and immutable order_events', () => {
  const cloud = read('src/lib/cloud.ts');
  const sql = read('supabase/migrations/20261221090000_batch1b_reliability.sql');

  assert.match(cloud, /p_payment_method/);
  assert.match(cloud, /p_payment_source/);
  assert.match(sql, /order_events_immutable/);
  assert.match(sql, /before update or delete on public\.order_events/);
  assert.match(sql, /'cash', 'pos_in_person', 'whatsapp_confirmed', 'other_offline'/);
  assert.match(sql, /'whatsapp', 'in_person', 'desk'/);
  // Strictly no online payment gateway/QR/STC Pay keywords in the RPC
  assert.doesNotMatch(sql, /stcpay|stc_pay|stripe|moyasar|tap_payment|qr_payment|payment_link/i);
});

/* 4. Edge Function hardening -------------------------------------------- */

test('P1-05 source: staff-admin paginates all users, validates boolean/UUID/ban, hides raw errors', () => {
  const fn = read('supabase/functions/staff-admin/index.ts');
  const ui = read('src/components/admin/StaffAccounts.tsx');

  assert.match(fn, /async function listAllUsers/);
  assert.match(fn, /typeof body\.active !== 'boolean'/);
  assert.match(fn, /UUID_RE\.test\(userId\)/);
  assert.match(fn, /isUserBanned\(caller\.user\.banned_until\)/);
  assert.match(fn, /password\.length < 12/);
  assert.match(ui, /minLength=\{12\}/);
  assert.doesNotMatch(fn, /'Access-Control-Allow-Origin': '\*'/);
  assert.doesNotMatch(fn, /error\.message/);
});

test('P1-05 source: newsletter-send uses atomic claim, pagination, dedup, HTML-escaped links', () => {
  const fn = read('supabase/functions/newsletter-send/index.ts');

  assert.match(fn, /\.in\('status', \['draft', 'failed', 'partial'\]\)/);
  assert.match(fn, /async function fetchAllActiveSubscribers/);
  assert.match(fn, /async function fetchAlreadySentEmails/);
  assert.match(fn, /async function persistDeliveries/);
  assert.match(fn, /escapeHtml\(unsubscribeUrl\)/);
  assert.match(fn, /isUserBanned\(caller\.user\.banned_until\)/);
  assert.match(fn, /UUID_RE\.test\(campaignId\)/);
  assert.doesNotMatch(fn, /\.limit\(1000\)/);
  assert.doesNotMatch(fn, /'Access-Control-Allow-Origin': '\*'/);
});

test('P1-05 source: paw-nest-intake deprecates legacy write/webhook paths', () => {
  const fn = read('supabase/functions/paw-nest-intake/index.ts');

  assert.match(fn, /DO NOT DEPLOY/);
  assert.match(fn, /410/);
  assert.match(fn, /sender: 'user'/);
  assert.match(fn, /normalizeSaudiPhone/);
  assert.doesNotMatch(fn, /STOCK_WEBHOOK_URL/);
  assert.doesNotMatch(fn, /\?\? '\*'/);
});

/* 5. Phase 2 SQL hardening migration ------------------------------------ */

test('P2-01 source: security_grants_hardening migration is safe and complete', () => {
  const sql = read('supabase/migrations/20261222090000_security_grants_hardening.sql');

  assert.match(sql, /revoke truncate, trigger, references on table public\.%I from public, anon, authenticated/);
  assert.match(sql, /drop policy if exists order_drafts_public_insert on public\.order_drafts/);
  assert.match(sql, /revoke all on table public\.order_drafts from public, anon/);
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\('delivery_zones_active_guard'\)\)/);
  assert.match(sql, /invalid_fulfilment/);
  assert.match(sql, /newsletter_deliveries_campaign_status_email_idx/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /truncate table/i);
  // Ensure newsletter_settings public read is intentionally left untouched
  assert.doesNotMatch(sql, /revoke all on table public\.newsletter_settings/i);
});

/* 6. Hero & About trust statement (no invented client count) ------------ */

test('HERO-01: exact Al Hofuf & Al Ahsa trust statement replaces 1,900 claim in EN & AR', () => {
  const hero = read('src/components/home/Hero.tsx');
  const en = read('src/i18n/translations.ts');
  const ar = read('src/i18n/ar.ts');
  const content = read('src/data/content.ts');
  const contentAr = read('src/i18n/contentAr.ts');

  assert.match(en, /statClients:\s*\{\s*en:\s*'Proudly Serving Clients Across Al Hofuf & Al Ahsa'\s*\}/);
  assert.match(ar, /'hero\.statClients':\s*'نفخر بخدمة عملائنا في الهفوف والأحساء'/);
  assert.match(content, /Proudly Serving Clients Across Al Hofuf & Al Ahsa/);
  assert.match(contentAr, /'Proudly Serving Clients Across Al Hofuf & Al Ahsa':\s*'نفخر بخدمة عملائنا في الهفوف والأحساء'/);
  assert.doesNotMatch(hero, /1,900/);
  assert.doesNotMatch(content, /1,900/);
  assert.doesNotMatch(en, /clients in KSA/i);
  assert.doesNotMatch(ar, /عميل في المملكة/);
  assert.doesNotMatch(contentAr, /عميل في أنحاء المملكة/);
});

/* 7. WhatsApp message parity (canonical phone + free delivery threshold) - */

test('WA-01: WhatsApp order message normalizes Saudi phone and displays free delivery explicitly', () => {
  const message = buildOrderMessage(
    {
      reference: 'PN-26-0042',
      customer: { name: 'Noura', phone: '050 123 4567' },
      fulfilment: 'delivery',
      delivery: { city: 'Al Hofuf', area: 'Al Mazrouyah', address: 'Synthetic address' },
      lines: [{ name: 'Habitat', quantity: 1, unitPrice: 600 }],
      subtotal: 600,
      discount: 50,
      promoCode: 'AHSA50',
      deliveryFee: 0,
      total: 550,
    },
    'en',
  );
  assert.match(message, /\+966501234567/);
  assert.match(message, /Delivery fee: Free/);
  assert.match(message, /Discount \(AHSA50\): -50 SAR/);
  assert.match(message, /Total: 550 SAR/);
});

/* 8. SQL security invariants across all migrations ----------------------- */

test('DB-01: all SECURITY DEFINER functions set search_path and update_order_details validates inputs', () => {
  const dir = path.join(ROOT, 'supabase/migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  let count = 0;
  for (const file of files) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const re = /create\s+(?:or\s+replace\s+)?function\s+public\.([a-z0-9_]+)\s*\(([^)]*)\)([\s\S]*?)as\s+\$\$/gi;
    let m;
    while ((m = re.exec(sql)) !== null) {
      if (/security\s+definer/i.test(m[3])) {
        count += 1;
        assert.match(m[3], /set\s+search_path\s*=/i, `${file}: ${m[1]} missing search_path`);
      }
    }
  }
  assert.ok(count >= 70, `Expected >= 70 SECURITY DEFINER functions, got ${count}`);

  const batch1b = read('supabase/migrations/20261221090000_batch1b_reliability.sql');
  assert.match(batch1b, /if v_fulfilment not in \('delivery', 'pickup'\) then/);
  assert.ok(batch1b.includes("v_pickup_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'"));
  for (const file of files) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const dollarMatches = (sql.match(/\$\$/g) || []).length;
    assert.equal(dollarMatches % 2, 0, `${file}: unbalanced $$ delimiters (${dollarMatches})`);
    if (/^\s*commit;\s*$/im.test(sql)) {
      assert.equal(sql.trim().endsWith('commit;'), true, `${file}: trailing SQL after commit;`);
    }
  }
});
