/**
 * Owner-only staff administration.
 *
 * Supabase Auth is the only authentication system here. This function adds the
 * one thing the browser cannot do safely: create a staff login and set its role
 * in `app_metadata`, which only the service role may write.
 *
 * Every call is authorised with the caller's own access token. The token must
 * carry `app_metadata.role = 'admin'`; a staff token is refused, so this is not
 * a client-side hide.
 *
 * Deploy:  supabase functions deploy staff-admin
 * Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 *          (injected by the Supabase project).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const ROLES = ['admin', 'staff'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function cleanRole(value: unknown): string | null {
  const role = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return ROLES.includes(role) ? role : null;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  if (!URL || !ANON || !SERVICE_ROLE) {
    return json({ error: 'staff-admin is not configured on this project' }, 500);
  }

  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ error: 'Missing access token' }, 401);

  // Who is calling? Verify the token with the auth server, not the payload.
  const callerClient = createClient(URL, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: caller, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !caller.user) return json({ error: 'Invalid session' }, 401);
  if (caller.user.app_metadata?.role !== 'admin') {
    return json({ error: 'Only the owner can manage staff accounts' }, 403);
  }

  const admin = createClient(URL, SERVICE_ROLE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';

  try {
    if (action === 'list') {
      const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      if (error) return json({ error: error.message }, 400);
      return json({
        staff: data.users.map((user) => ({
          id: user.id,
          email: user.email ?? '',
          role: cleanRole(user.app_metadata?.role),
          active: !user.banned_until,
          createdAt: user.created_at,
          lastSignInAt: user.last_sign_in_at ?? null,
        })),
      });
    }

    if (action === 'create') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const role = cleanRole(body.role);
      if (!email || !email.includes('@')) return json({ error: 'A valid email is required' }, 400);
      if (password.length < 8) return json({ error: 'The password needs 8 characters or more' }, 400);
      if (!role) return json({ error: 'Role must be admin or staff' }, 400);

      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { role },
      });
      if (error) return json({ error: error.message }, 400);
      return json({ user: { id: data.user?.id, email, role } });
    }

    if (action === 'setRole') {
      const userId = typeof body.userId === 'string' ? body.userId : '';
      const role = cleanRole(body.role);
      if (!userId || !role) return json({ error: 'userId and role are required' }, 400);

      const { data: target, error: readError } = await admin.auth.admin.getUserById(userId);
      if (readError || !target.user) return json({ error: 'User not found' }, 404);

      // The shop must never be left without an owner.
      if (target.user.app_metadata?.role === 'admin' && role !== 'admin') {
        const { data: all, error: listError } = await admin.auth.admin.listUsers({
          page: 1,
          perPage: 200,
        });
        if (listError) return json({ error: listError.message }, 400);
        const admins = all.users.filter((user) => user.app_metadata?.role === 'admin');
        if (admins.length <= 1) {
          return json({ error: 'At least one owner account must stay an owner' }, 409);
        }
      }

      const { error } = await admin.auth.admin.updateUserById(userId, {
        app_metadata: { ...(target.user.app_metadata ?? {}), role },
      });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, id: userId, role });
    }

    if (action === 'setActive') {
      const userId = typeof body.userId === 'string' ? body.userId : '';
      const active = body.active === true;
      if (!userId) return json({ error: 'userId is required' }, 400);
      if (userId === caller.user.id && !active) {
        return json({ error: 'You cannot deactivate your own account' }, 409);
      }

      const { data: target, error: readError } = await admin.auth.admin.getUserById(userId);
      if (readError || !target.user) return json({ error: 'User not found' }, 404);

      // Never lock the shop out of its last active owner.
      if (!active && target.user.app_metadata?.role === 'admin') {
        const { data: all, error: listError } = await admin.auth.admin.listUsers({
          page: 1,
          perPage: 200,
        });
        if (listError) return json({ error: listError.message }, 400);
        const activeAdmins = all.users.filter(
          (user) => user.app_metadata?.role === 'admin' && !user.banned_until,
        );
        if (activeAdmins.length <= 1) {
          return json({ error: 'At least one active owner must stay enabled' }, 409);
        }
      }

      const { error } = await admin.auth.admin.updateUserById(userId, {
        // A long ban blocks sign-in without deleting the account or its history.
        ban_duration: active ? 'none' : '876000h',
      });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, id: userId, active });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);
  }
});
