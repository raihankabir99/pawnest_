/**
 * DO NOT DEPLOY — LEGACY DORMANT ENDPOINT.
 *
 * paw-nest-intake is kept in the repository only for historical reference.
 * Active storefront flows use direct database RPCs (order_draft_submit,
 * submit_inquiry, newsletter_subscribe, flag_bot_handoff).
 *
 * Hardening applied locally so this source file cannot silently expose
 * unauthenticated order writes, stock webhooks, or forged bot/system messages
 * if accidentally inspected or deployed:
 *   - `order_draft` returns 410 Gone (use `order_draft_submit` RPC).
 *   - `stock_sync` returns 410 Gone (staff confirm orders via desk RPC).
 *   - `bot_handoff` forces sender = 'user' on unauthenticated submissions.
 *   - Canonical Saudi phone validation (+9665XXXXXXXX).
 *   - No wildcard CORS fallback; requires explicit ALLOWED_ORIGIN allowlist.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGIN') ?? '')
  .split(',')
  .map((value) => value.trim().replace(/\/$/, ''))
  .filter(Boolean);

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Json = Record<string, unknown>;

function corsHeadersFor(request: Request): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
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
  if (!origin) return true;
  if (ALLOWED_ORIGINS.length === 0) return false;
  return ALLOWED_ORIGINS.includes(origin);
}

function json(request: Request, status: number, body: Json): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeadersFor(request) });
}

const text = (value: unknown, max = 4000): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

function normalizeSaudiPhone(value: unknown): string {
  const raw = text(value, 32).replace(/[\s().-]/g, '');
  if (!raw || /[^\d+]/.test(raw)) return '';
  if (raw.includes('+') && !raw.startsWith('+')) return '';
  if ((raw.match(/\+/g) ?? []).length > 1) return '';
  const digits = raw.replace(/\+/g, '');
  if (/^05\d{8}$/.test(digits)) return `+966${digits.slice(1)}`;
  if (/^9665\d{8}$/.test(digits)) return `+${digits}`;
  return '';
}

const isSaudiPhone = (value: string): boolean => /^\+9665\d{8}$/.test(value);
const isEmail = (value: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(value);
const isDate = (value: string): boolean => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value);
const isSessionKey = (value: string): boolean => /^[A-Za-z0-9:_-]{8,120}$/.test(value);

const INQUIRY_TOPICS = new Set(['bird', 'product', 'visit', 'habitat', 'general']);

interface Validation<T> {
  value?: T;
  error?: string;
}

function validateInquiry(payload: Json): Validation<Json> {
  const name = text(payload.name, 120);
  const phone = normalizeSaudiPhone(payload.phone);
  const email = text(payload.email, 200);
  const topic = text(payload.topic, 20) || 'general';
  const preferredDate = text(payload.preferred_date, 10);

  if (name.length < 2) return { error: 'Name is required' };
  if (!isSaudiPhone(phone)) return { error: 'A valid Saudi mobile number is required' };
  if (email && !isEmail(email)) return { error: 'Email is not valid' };
  if (!INQUIRY_TOPICS.has(topic)) return { error: 'Unknown inquiry topic' };
  if (preferredDate && !isDate(preferredDate)) return { error: 'Preferred date is not valid' };

  return {
    value: {
      name,
      phone,
      email: email || null,
      city: text(payload.city, 80) || null,
      topic,
      item_ref: text(payload.item_ref, 120) || null,
      preferred_date: preferredDate || null,
      message: text(payload.message, 4000),
      status: 'new',
      source_page: text(payload.source_page, 200) || null,
    },
  };
}

function validateNewsletter(payload: Json): Validation<Json> {
  const email = text(payload.email, 200).toLowerCase();
  if (!isEmail(email)) return { error: 'Email is not valid' };
  return {
    value: { email, source_page: text(payload.source_page, 200) || null },
  };
}

function validateFollowUp(payload: Json): Validation<Json> {
  const name = text(payload.name, 120);
  const phone = normalizeSaudiPhone(payload.phone);
  const channel = text(payload.channel, 20) || 'whatsapp';
  if (name.length < 2) return { error: 'Name is required' };
  if (!isSaudiPhone(phone)) return { error: 'A valid Saudi mobile number is required' };
  if (payload.consent !== true) return { error: 'Consent is required' };
  return {
    value: {
      name,
      phone,
      channel: channel === 'call' ? 'call' : 'whatsapp',
      consent: true,
      reference_code: text(payload.reference_code, 40) || null,
    },
  };
}

function validateHandoff(payload: Json): Validation<Json> {
  const sessionKey = text(payload.session_key, 120);
  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  if (!isSessionKey(sessionKey)) return { error: 'Session key is not valid' };
  if (messages.length === 0) return { error: 'At least one message is required' };
  return {
    value: {
      session_key: sessionKey,
      page_path: text(payload.page_path, 200) || null,
      needs_human: payload.needs_human === true,
      resolved: false,
      summary: text(payload.summary, 500) || null,
      messages: messages.slice(-60).map((item) => {
        const message = (item ?? {}) as Json;
        return {
          // Unauthenticated handoffs may only submit visitor messages.
          sender: 'user',
          text: text(message.text, 4000) || '(empty message)',
          meta_json: {},
        };
      }),
    },
  };
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') {
    if (!isOriginAllowed(request)) {
      return new Response('Forbidden', { status: 403, headers: { Vary: 'Origin' } });
    }
    return new Response('ok', { headers: corsHeadersFor(request) });
  }
  if (request.method !== 'POST') {
    return json(request, 405, { ok: false, error: 'Method not allowed' });
  }
  if (!isOriginAllowed(request)) {
    return json(request, 403, { ok: false, error: 'Origin not allowed' });
  }
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    return json(request, 500, { ok: false, error: 'Function is not configured' });
  }

  let body: Json;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json(request, 400, { ok: false, error: 'Expected a JSON object body' });
    }
    body = parsed as Json;
  } catch {
    return json(request, 400, { ok: false, error: 'Expected a JSON body' });
  }

  const type = text(body.type, 30);
  const payload = (body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
    ? body.payload
    : {}) as Json;

  if (type === 'order_draft') {
    return json(request, 410, {
      ok: false,
      error: 'Deprecated endpoint. Use order_draft_submit RPC.',
    });
  }

  if (type === 'stock_sync') {
    return json(request, 410, {
      ok: false,
      error: 'Deprecated endpoint. Stock is managed by desk RPCs.',
    });
  }

  if (type === 'inquiry') {
    const checked = validateInquiry(payload);
    if (!checked.value) return json(request, 400, { ok: false, error: checked.error });
    const { data, error } = await supabase
      .from('inquiries')
      .insert(checked.value)
      .select('id')
      .single();
    if (error) return json(request, 500, { ok: false, error: 'Could not store the inquiry' });
    return json(request, 201, { ok: true, id: data?.id });
  }

  if (type === 'newsletter') {
    const checked = validateNewsletter(payload);
    if (!checked.value) return json(request, 400, { ok: false, error: checked.error });
    const { error } = await supabase.from('newsletter_signups').insert(checked.value);
    if (error && error.code !== '23505') {
      return json(request, 500, { ok: false, error: 'Could not store the subscription' });
    }
    return json(request, 201, { ok: true });
  }

  if (type === 'follow_up') {
    const checked = validateFollowUp(payload);
    if (!checked.value) return json(request, 400, { ok: false, error: checked.error });
    const { data, error } = await supabase
      .from('follow_up_requests')
      .insert(checked.value)
      .select('id')
      .single();
    if (error) return json(request, 500, { ok: false, error: 'Could not store the follow-up' });
    return json(request, 201, { ok: true, id: data?.id });
  }

  if (type === 'bot_handoff') {
    const checked = validateHandoff(payload);
    if (!checked.value) return json(request, 400, { ok: false, error: checked.error });
    const { messages, ...conversation } = checked.value as Json & { messages: Json[] };
    const { data, error } = await supabase
      .from('bot_conversations')
      .upsert(conversation, { onConflict: 'session_key' })
      .select('id')
      .single();
    if (error || !data?.id) {
      return json(request, 500, { ok: false, error: 'Could not store the transcript' });
    }
    const rows = messages.map((message) => ({ ...message, conversation_id: data.id }));
    const { error: messageError } = await supabase.from('bot_messages').insert(rows);
    if (messageError) return json(request, 500, { ok: false, error: 'Could not store the transcript' });
    return json(request, 201, { ok: true, id: data.id });
  }

  return json(request, 400, { ok: false, error: 'Unknown submission type' });
});
