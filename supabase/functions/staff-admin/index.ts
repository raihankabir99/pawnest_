/**
 * Owner-only staff administration.
 *
 * Supabase Auth is the only authentication system here. This function adds the
 * one thing the browser cannot do safely: create a staff login and set its role
 * in `app_metadata`, which only the service role may write.
 *
 * Every call is authorised with the caller's own access token. The token must
 * carry `app_metadata.role = 'admin'` and the caller must not be banned.
 *
 * Deploy:  supabase functions deploy staff-admin
 * Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 *          (injected by the Supabase project).
 *          ALLOWED_ORIGIN (recommended, comma-separated origins; falls back to
 *          SITE_URL if set). Requests without an allowed Origin do not receive
 *          a wildcard CORS header.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const ROLES = ['admin', 'staff'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const USERS_PER_PAGE = 200;
const MAX_USER_PAGES = 50;

function parseAllowedOrigins(): string[] {
  const raw = [
    Deno.env.get('ALLOWED_ORIGIN') ?? '',
    Deno.env.get('SITE_URL') ?? '',
  ]
    .join(',')
    .split(',')
    .map((value) => value.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return Array.from(new Set(raw));
}

const ALLOWED_ORIGINS = parseAllowedOrigins();

function corsHeadersFor(request: Request): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  const origin = (request.headers.get('Origin') ?? '').trim().replace(/\/$/, '');
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function isOriginAllowed(request: Request): boolean {
  const origin = (request.headers.get('Origin') ?? '').trim().replace(/\/$/, '');
  if (!origin) return true; // Non-browser / server-to-server call.
  if (ALLOWED_ORIGINS.length === 0) return false;
  return ALLOWED_ORIGINS.includes(origin);
}

function json(request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(request), 'Content-Type': 'application/json' },
  });
}

function cleanRole(value: unknown): string | null {
  const role = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return ROLES.includes(role) ? role : null;
}

function isUserBanned(bannedUntil: string | null | undefined): boolean {
  if (!bannedUntil) return false;
  const parsed = Date.parse(bannedUntil);
  return Number.isFinite(parsed) && parsed > Date.now();
}

interface AuthUserSummary {
  id: string;
  email?: string;
  app_metadata?: Record<string, unknown>;
  banned_until?: string | null;
  created_at?: string;
  last_sign_in_at?: string | null;
}

async function listAllUsers(
  admin: ReturnType<typeof createClient>,
): Promise<{ users: AuthUserSummary[] | null; error: string | null }> {
  const collected: AuthUserSummary[] = [];
  for (let page = 1; page <= MAX_USER_PAGES; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: USERS_PER_PAGE,
    });
    if (error) {
      console.error('[staff-admin] listUsers failed', { page, code: error.code });
      return { users: null, error: 'Could not read staff accounts' };
    }
    const batch = Array.isArray(data?.users) ? (data.users as AuthUserSummary[]) : [];
    collected.push(...batch);
    if (batch.length < USERS_PER_PAGE) {
      return { users: collected, error: null };
    }
  }
  return { users: null, error: 'Staff directory exceeded the safe pagination limit' };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    if (!isOriginAllowed(request)) {
      return new Response('Forbidden', { status: 403, headers: { Vary: 'Origin' } });
    }
    return new Response('ok', { headers: corsHeadersFor(request) });
  }
  if (request.method !== 'POST') return json(request, { error: 'Method not allowed' }, 405);
  if (!isOriginAllowed(request)) {
    return json(request, { error: 'Origin not allowed' }, 403);
  }

  if (!URL || !ANON || !SERVICE_ROLE) {
    return json(request, { error: 'staff-admin is not configured on this project' }, 500);
  }

  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return json(request, { error: 'Missing access token' }, 401);

  // Verify the token with the auth server, not by decoding the payload.
  const callerClient = createClient(URL, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: caller, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !caller.user) return json(request, { error: 'Invalid session' }, 401);
  if (isUserBanned(caller.user.banned_until)) {
    return json(request, { error: 'This account is disabled' }, 403);
  }
  if (caller.user.app_metadata?.role !== 'admin') {
    return json(request, { error: 'Only the owner can manage staff accounts' }, 403);
  }

  const admin = createClient(URL, SERVICE_ROLE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json(request, { error: 'Invalid JSON body' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json(request, { error: 'Invalid JSON body' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';

  try {
    if (action === 'list') {
      const { users, error } = await listAllUsers(admin);
      if (error || !users) return json(request, { error: error ?? 'Could not list accounts' }, 500);
      return json(request, {
        staff: users.map((user) => ({
          id: user.id,
          email: user.email ?? '',
          role: cleanRole(user.app_metadata?.role),
          active: !isUserBanned(user.banned_until),
          createdAt: user.created_at ?? null,
          lastSignInAt: user.last_sign_in_at ?? null,
        })),
      });
    }

    if (action === 'create') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const role = cleanRole(body.role);
      if (!email || email.length > 200 || !EMAIL_RE.test(email)) {
        return json(request, { error: 'A valid email is required' }, 400);
      }
      if (password.length < 12) {
        return json(request, { error: 'The password needs 12 characters or more' }, 400);
      }
      if (!role) return json(request, { error: 'Role must be admin or staff' }, 400);

      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { role },
      });
      if (error) {
        console.error('[staff-admin] createUser failed', { code: error.code });
        const status = error.code === 'email_exists' ? 409 : 400;
        return json(request, { error: status === 409 ? 'An account with this email already exists' : 'Could not create the account' }, status);
      }
      return json(request, { user: { id: data.user?.id, email, role } });
    }

    if (action === 'setRole') {
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const role = cleanRole(body.role);
      if (!UUID_RE.test(userId) || !role) {
        return json(request, { error: 'A valid userId and role are required' }, 400);
      }

      const { data: target, error: readError } = await admin.auth.admin.getUserById(userId);
      if (readError || !target.user) return json(request, { error: 'User not found' }, 404);

      // The shop must never be left without an active admin account.
      if (target.user.app_metadata?.role === 'admin' && role !== 'admin') {
        const { users, error: listError } = await listAllUsers(admin);
        if (listError || !users) {
          return json(request, { error: listError ?? 'Could not verify active owners' }, 500);
        }
        const activeAdmins = users.filter(
          (user) => user.app_metadata?.role === 'admin' && !isUserBanned(user.banned_until),
        );
        const targetIsActive = !isUserBanned(target.user.banned_until);
        if (targetIsActive && activeAdmins.length <= 1) {
          return json(request, { error: 'At least one active owner must stay enabled' }, 409);
        }
      }

      const { error } = await admin.auth.admin.updateUserById(userId, {
        app_metadata: { ...(target.user.app_metadata ?? {}), role },
      });
      if (error) {
        console.error('[staff-admin] setRole failed', { code: error.code });
        return json(request, { error: 'Could not update the role' }, 400);
      }
      return json(request, { ok: true, id: userId, role });
    }

    if (action === 'setActive') {
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!UUID_RE.test(userId)) {
        return json(request, { error: 'A valid userId is required' }, 400);
      }
      if (typeof body.active !== 'boolean') {
        return json(request, { error: 'active must be a boolean' }, 400);
      }
      const active = body.active;
      if (userId === caller.user.id && !active) {
        return json(request, { error: 'You cannot deactivate your own account' }, 409);
      }

      const { data: target, error: readError } = await admin.auth.admin.getUserById(userId);
      if (readError || !target.user) return json(request, { error: 'User not found' }, 404);

      // Never lock the shop out of its last active admin account.
      if (!active && target.user.app_metadata?.role === 'admin') {
        const { users, error: listError } = await listAllUsers(admin);
        if (listError || !users) {
          return json(request, { error: listError ?? 'Could not verify active owners' }, 500);
        }
        const activeAdmins = users.filter(
          (user) => user.app_metadata?.role === 'admin' && !isUserBanned(user.banned_until),
        );
        if (activeAdmins.length <= 1) {
          return json(request, { error: 'At least one active owner must stay enabled' }, 409);
        }
      }

      const { error } = await admin.auth.admin.updateUserById(userId, {
        // A long ban blocks sign-in without deleting the account or its history.
        ban_duration: active ? 'none' : '876000h',
      });
      if (error) {
        console.error('[staff-admin] setActive failed', { code: error.code });
        return json(request, { error: 'Could not update account status' }, 400);
      }
      return json(request, { ok: true, id: userId, active });
    }

    return json(request, { error: 'Unknown action' }, 400);
  } catch (error) {
    console.error('[staff-admin] unexpected error', error);
    return json(request, { error: 'Unexpected server error' }, 500);
  }
});
