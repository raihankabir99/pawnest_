// Local handler-level tests for the three Edge Function source files.
// NOT the Supabase Edge Runtime: only auth/validation branches that run before
// PostgREST or provider network calls are exercised. Requires Deno via npx.
const root = new URL('../../', import.meta.url);
const fileUrl = (relative) => new URL(relative, root).href;

Deno.env.set('SUPABASE_URL', 'http://mock.local');
Deno.env.set('SUPABASE_ANON_KEY', 'anon-test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-test');
Deno.env.set('RESEND_API_KEY', '');
Deno.env.set('NEWSLETTER_FROM', '');
Deno.env.set('SITE_URL', '');

const users = {
  'staff-token': {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'staff@pawnest.test',
    app_metadata: { role: 'staff' },
    user_metadata: {},
    created_at: new Date().toISOString(),
  },
  'admin-token': {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'owner@pawnest.test',
    app_metadata: { role: 'admin' },
    user_metadata: {},
    created_at: new Date().toISOString(),
  },
  'user-token': {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'user@pawnest.test',
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  },
};

let fetchLog = [];
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  fetchLog.push(url);
  if (url.startsWith('http://mock.local/auth/v1/user')) {
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    const token = (headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    const user = users[token];
    if (!user) {
      return new Response(JSON.stringify({ msg: 'Invalid JWT' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }
    // GoTrue /auth/v1/user returns the user object at the top level.
    return new Response(JSON.stringify(user), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }
  return new Response(JSON.stringify({ error: 'unmocked test endpoint' }), {
    status: 500,
    headers: { 'content-type': 'application/json' },
  });
};

let handler = null;
Deno.serve = (fn) => {
  handler = fn;
  return { finished: Promise.resolve(), shutdown() {}, ref() {}, unref() {} };
};

let failures = 0;
function log(line) {
  console.log(line);
}
function check(name, condition, detail = '') {
  if (!condition) {
    failures += 1;
    log(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
  } else {
    log(`PASS ${name}${detail ? `: ${detail}` : ''}`);
  }
}

async function call(method, body, token) {
  const headers = { ...(body !== undefined ? { 'content-type': 'application/json' } : {}) };
  if (token) headers.authorization = `Bearer ${token}`;
  const request = new Request('http://local.test/function', {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return handler(request);
}

async function loadFunction(relative) {
  handler = null;
  await import(`${fileUrl(relative)}?test=${Date.now()}`);
  if (typeof handler !== 'function') throw new Error(`No handler captured for ${relative}`);
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// ---------------- staff-admin ----------------
await loadFunction('supabase/functions/staff-admin/index.ts');
log('--- staff-admin handler tests (mock auth server) ---');
{
  const r = await call('GET');
  check('staff-admin GET returns 405', r.status === 405, `status=${r.status}`);
  const missing = await call('POST', { action: 'list' });
  check('staff-admin missing token returns 401', missing.status === 401, `status=${missing.status} body=${JSON.stringify(await readJson(missing))}`);
  const staff = await call('POST', { action: 'list' }, 'staff-token');
  check('staff-admin staff token returns 403', staff.status === 403, `status=${staff.status} body=${JSON.stringify(await readJson(staff))}`);
  const badJson = await call('POST', '{not-json', 'admin-token');
  check('staff-admin admin invalid JSON returns 400', badJson.status === 400, `status=${badJson.status}`);
  const unknown = await call('POST', { action: 'unknown' }, 'admin-token');
  check('staff-admin admin unknown action returns 400', unknown.status === 400, `status=${unknown.status} body=${JSON.stringify(await readJson(unknown))}`);
  const badEmail = await call('POST', { action: 'create', email: 'bad', password: 'long-enough-pass', role: 'staff' }, 'admin-token');
  check('staff-admin create invalid email returns 400', badEmail.status === 400, `status=${badEmail.status}`);
  const badPassword = await call('POST', { action: 'create', email: 'new@pawnest.test', password: 'short', role: 'staff' }, 'admin-token');
  check('staff-admin create short password returns 400', badPassword.status === 400, `status=${badPassword.status}`);
  const badRole = await call('POST', { action: 'create', email: 'new@pawnest.test', password: 'long-enough-pass', role: 'owner' }, 'admin-token');
  check('staff-admin create role outside admin/staff returns 400', badRole.status === 400, `status=${badRole.status}`);
  const missingRole = await call('POST', { action: 'setRole', userId: 'x', role: 'owner' }, 'admin-token');
  check('staff-admin setRole invalid role returns 400', missingRole.status === 400, `status=${missingRole.status}`);
  const missingUser = await call('POST', { action: 'setActive', active: false }, 'admin-token');
  check('staff-admin setActive missing userId returns 400', missingUser.status === 400, `status=${missingUser.status}`);
}

// ---------------- newsletter-send ----------------
await loadFunction('supabase/functions/newsletter-send/index.ts');
log('--- newsletter-send handler tests (mock auth server) ---');
{
  const r = await call('GET');
  check('newsletter-send GET returns 405', r.status === 405, `status=${r.status}`);
  const missing = await call('POST', { campaignId: 'x' });
  check('newsletter-send missing token returns 401', missing.status === 401, `status=${missing.status}`);
  const staff = await call('POST', { campaignId: 'x' }, 'staff-token');
  check('newsletter-send staff token returns 403', staff.status === 403, `status=${staff.status}`);
  const badJson = await call('POST', '{bad', 'admin-token');
  check('newsletter-send admin invalid JSON returns 400', badJson.status === 400, `status=${badJson.status}`);
  const noId = await call('POST', {}, 'admin-token');
  check('newsletter-send admin missing campaignId returns 400', noId.status === 400, `status=${noId.status} body=${JSON.stringify(await readJson(noId))}`);
}

// ---------------- paw-nest-intake ----------------
await loadFunction('supabase/functions/paw-nest-intake/index.ts');
log('--- paw-nest-intake handler tests (validation before database; function is dormant) ---');
{
  fetchLog = [];
  const r = await call('GET');
  check('paw-nest-intake GET returns 405', r.status === 405, `status=${r.status}`);
  const badJson = await call('POST', '{bad');
  check('paw-nest-intake malformed JSON returns 400', badJson.status === 400, `status=${badJson.status}`);
  const unknown = await call('POST', { type: 'unknown', payload: {} });
  check('paw-nest-intake unknown type returns 400', unknown.status === 400, `status=${unknown.status}`);
  const inquiry = await call('POST', { type: 'inquiry', payload: { name: 'A', phone: '+966551234567' } });
  check('paw-nest-intake inquiry short name returns 400', inquiry.status === 400, `status=${inquiry.status}`);
  const order = await call('POST', { type: 'order_draft', payload: { reference_code: 'BAD', customer_name: 'Guest', customer_phone: '+966551234567', subtotal: 10 } });
  check('paw-nest-intake order bad reference returns 400', order.status === 400, `status=${order.status}`);
  const follow = await call('POST', { type: 'follow_up', payload: { name: 'Guest', phone: '+966551234567', consent: false } });
  check('paw-nest-intake follow-up without consent returns 400', follow.status === 400, `status=${follow.status}`);
  const stock = await call('POST', { type: 'stock_sync', payload: { reference_code: 'BAD' } });
  check('paw-nest-intake stock_sync bad reference returns 400', stock.status === 400, `status=${stock.status}`);
  const newsletter = await call('POST', { type: 'newsletter', payload: { email: 'not-an-email' } });
  check('paw-nest-intake newsletter bad email returns 400', newsletter.status === 400, `status=${newsletter.status}`);
  const handoff = await call('POST', { type: 'bot_handoff', payload: { messages: [] } });
  check('paw-nest-intake bot_handoff missing session returns 400', handoff.status === 400, `status=${handoff.status}`);
  check('paw-nest-intake validation failures make no database/network call', fetchLog.length === 0, `fetch_calls=${JSON.stringify(fetchLog)}`);
}

log(`TOTAL_FAILURES=${failures}`);
if (failures > 0) Deno.exit(1);
