/**
 * paw-nest-intake — the storefront's optional intake endpoint.
 *
 * Accepts `POST { type, payload }` for `inquiry`, `order_draft`, `newsletter`,
 * `follow_up`, `stock_sync` and `bot_handoff`, validates the payload, writes it
 * with the service-role key, and (when the owner has configured them) sends an
 * owner notification through Resend and/or the WhatsApp Cloud API.
 *
 * Secrets live only in the function's environment:
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (injected by Supabase)
 *   ALLOWED_ORIGIN        optional, defaults to '*'
 *   OWNER_EMAIL, RESEND_API_KEY, NOTIFY_FROM  optional email notification
 *   WHATSAPP_CLOUD_TOKEN, WHATSAPP_PHONE_ID, OWNER_WHATSAPP  optional WhatsApp
 *   STOCK_WEBHOOK_URL     optional inventory hook for confirmed orders
 *
 * The browser only ever learns `{ ok, id, reference }`.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '*';

const supabase = SUPABASE_URL && SERVICE_ROLE
  ? createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

type Json = Record<string, unknown>;

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

function json(status: number, body: Json): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

const text = (value: unknown, max = 4000): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const digits = (value: unknown): string =>
  text(value, 24).replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');

const isPhone = (value: string): boolean => /^\+?[0-9]{9,15}$/.test(value);
const isEmail = (value: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(value);
const isDate = (value: string): boolean => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value);
const isReference = (value: string): boolean => /^(PN|BL)-[0-9]{2}-[0-9]{4}$/.test(value);

const INQUIRY_TOPICS = new Set(['bird', 'product', 'visit', 'habitat', 'general']);

interface Validation<T> {
  value?: T;
  error?: string;
}

function validateInquiry(payload: Json): Validation<Json> {
  const id = text(payload.id, 36);
  const name = text(payload.name, 120);
  const phone = digits(payload.phone);
  const email = text(payload.email, 200);
  const topic = text(payload.topic, 20) || 'general';
  const preferredDate = text(payload.preferred_date, 10);

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return { error: 'Inquiry id is not valid' };
  }
  if (name.length < 2) return { error: 'Name is required' };
  if (!isPhone(phone)) return { error: 'A valid phone number is required' };
  if (email && !isEmail(email)) return { error: 'Email is not valid' };
  if (!INQUIRY_TOPICS.has(topic)) return { error: 'Unknown inquiry topic' };
  if (preferredDate && !isDate(preferredDate)) return { error: 'Preferred date is not valid' };

  return {
    value: {
      id,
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

function validateOrder(payload: Json): Validation<Json> {
  const reference = text(payload.reference_code, 40).toUpperCase();
  const customerName = text(payload.customer_name, 120);
  const customerPhone = digits(payload.customer_phone);
  const subtotal = Number(payload.subtotal);

  if (!isReference(reference)) return { error: 'Order reference is not valid' };
  if (customerName.length < 2) return { error: 'Customer name is required' };
  if (!isPhone(customerPhone)) return { error: 'A valid customer phone is required' };
  if (!Number.isFinite(subtotal) || subtotal < 0) return { error: 'Subtotal is not valid' };

  const status = text(payload.status, 20) || 'draft';
  return {
    value: {
      reference_code: reference,
      customer_name: customerName,
      customer_phone: customerPhone,
      delivery_zone: text(payload.delivery_zone, 120) || null,
      items_json: payload.items_json ?? [],
      subtotal,
      notes: text(payload.notes, 2000) || null,
      status: ['draft', 'sent_whatsapp', 'confirmed'].includes(status) ? status : 'draft',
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
  const phone = digits(payload.phone);
  const channel = text(payload.channel, 20) || 'whatsapp';
  if (name.length < 2) return { error: 'Name is required' };
  if (!isPhone(phone)) return { error: 'A valid phone number is required' };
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
  if (!sessionKey) return { error: 'Session key is required' };
  if (messages.length === 0) return { error: 'At least one message is required' };
  return {
    value: {
      session_key: sessionKey,
      page_path: text(payload.page_path, 200) || null,
      needs_human: payload.needs_human === true,
      resolved: payload.resolved === true,
      summary: text(payload.summary, 500) || null,
      messages: messages.slice(-60).map((item) => {
        const message = (item ?? {}) as Json;
        return {
          sender: ['user', 'bot', 'system'].includes(text(message.sender, 10))
            ? text(message.sender, 10)
            : 'user',
          text: text(message.text, 4000) || '(empty message)',
          meta_json: message.meta_json ?? {},
        };
      }),
    },
  };
}

/* ------------------------------------------------------------------ *
 * Owner notifications — best effort, never fail the customer's request
 * ------------------------------------------------------------------ */

async function notifyEmail(subject: string, body: string): Promise<void> {
  const key = Deno.env.get('RESEND_API_KEY');
  const owner = Deno.env.get('OWNER_EMAIL');
  const from = Deno.env.get('NOTIFY_FROM');
  if (!key || !owner || !from) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [owner], subject, text: body }),
    });
  } catch {
    /* the record is already stored; a failed email must not undo it */
  }
}

async function notifyWhatsApp(body: string): Promise<void> {
  const token = Deno.env.get('WHATSAPP_CLOUD_TOKEN');
  const phoneId = Deno.env.get('WHATSAPP_PHONE_ID');
  const owner = Deno.env.get('OWNER_WHATSAPP');
  if (!token || !phoneId || !owner) return;
  try {
    await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: owner,
        type: 'text',
        text: { preview_url: false, body: body.slice(0, 900) },
      }),
    });
  } catch {
    /* ignore */
  }
}

function notify(subject: string, body: string): void {
  const task = Promise.all([notifyEmail(subject, body), notifyWhatsApp(`${subject}\n\n${body}`)]);
  // @ts-ignore EdgeRuntime is available in Supabase's Deno runtime.
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime.waitUntil) {
    // @ts-ignore
    EdgeRuntime.waitUntil(task);
  } else {
    void task;
  }
}

/* ------------------------------------------------------------------ *
 * Handler
 * ------------------------------------------------------------------ */

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return json(405, { ok: false, error: 'Method not allowed' });
  }

  let body: Json;
  try {
    body = (await request.json()) as Json;
  } catch {
    return json(400, { ok: false, error: 'Expected a JSON body' });
  }

  const type = text(body.type, 30);
  const payload = (body.payload ?? {}) as Json;
  if (!supabase) return json(503, { ok: false, error: 'Intake service is not configured' });

  if (type === 'inquiry') {
    const checked = validateInquiry(payload);
    if (!checked.value) return json(400, { ok: false, error: checked.error });
    const { data, error } = await supabase
      .from('inquiries')
      .upsert(checked.value, { onConflict: 'id', ignoreDuplicates: true })
      .select('id, reference_code')
      .maybeSingle();
    if (error) return json(500, { ok: false, error: 'Could not store the inquiry' });

    // A lost response can cause the browser to retry. Read back by the stable
    // client UUID, but notify only when this request actually inserted a row.
    let stored = data;
    if (!stored) {
      const { data: existing, error: lookupError } = await supabase
        .from('inquiries')
        .select('id, reference_code')
        .eq('id', checked.value.id)
        .maybeSingle();
      if (lookupError || !existing) {
        return json(500, { ok: false, error: 'Could not confirm the inquiry' });
      }
      stored = existing;
    } else {
      notify(
        'New PawNest inquiry',
        `${checked.value.name} · ${checked.value.phone}\n${checked.value.message}`,
      );
    }
    return json(200, {
      ok: true,
      id: stored.id,
      reference: stored.reference_code,
    });
  }

  if (type === 'order_draft') {
    const checked = validateOrder(payload);
    if (!checked.value) return json(400, { ok: false, error: checked.error });
    const { data, error } = await supabase
      .from('order_drafts')
      .upsert(checked.value, { onConflict: 'reference_code' })
      .select('id')
      .single();
    if (error) return json(500, { ok: false, error: 'Could not store the order draft' });
    notify(
      'New PawNest order draft',
      `${checked.value.reference_code} · ${checked.value.customer_name} · ${checked.value.customer_phone}\nSubtotal: SAR ${checked.value.subtotal}`,
    );
    return json(201, { ok: true, id: data?.id, reference: checked.value.reference_code });
  }

  if (type === 'newsletter') {
    const checked = validateNewsletter(payload);
    if (!checked.value) return json(400, { ok: false, error: checked.error });
    const { error } = await supabase.from('newsletter_signups').insert(checked.value);
    if (error && error.code !== '23505') {
      return json(500, { ok: false, error: 'Could not store the subscription' });
    }
    return json(201, { ok: true });
  }

  if (type === 'follow_up') {
    const checked = validateFollowUp(payload);
    if (!checked.value) return json(400, { ok: false, error: checked.error });
    const { data, error } = await supabase
      .from('follow_up_requests')
      .insert(checked.value)
      .select('id')
      .single();
    if (error) return json(500, { ok: false, error: 'Could not store the follow-up' });
    return json(201, { ok: true, id: data?.id });
  }

  if (type === 'stock_sync') {
    const reference = text(payload.reference_code, 40).toUpperCase();
    if (!isReference(reference)) return json(400, { ok: false, error: 'Order reference is not valid' });
    const webhook = Deno.env.get('STOCK_WEBHOOK_URL');
    if (webhook) {
      try {
        await fetch(webhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reference_code: reference,
            lines: Array.isArray(payload.lines) ? payload.lines : [],
            source: 'pawnest-desk',
          }),
        });
      } catch {
        return json(502, { ok: false, error: 'Stock hook did not accept the sync' });
      }
    }
    notify('PawNest order confirmed', `${reference} was confirmed by the desk.`);
    return json(200, { ok: true, reference });
  }

  if (type === 'bot_handoff') {
    const checked = validateHandoff(payload);
    if (!checked.value) return json(400, { ok: false, error: checked.error });
    const { messages, ...conversation } = checked.value as Json & { messages: Json[] };
    const { data, error } = await supabase
      .from('bot_conversations')
      .upsert(conversation, { onConflict: 'session_key' })
      .select('id')
      .single();
    if (error || !data?.id) {
      return json(500, { ok: false, error: 'Could not store the transcript' });
    }
    const rows = messages.map((message) => ({ ...message, conversation_id: data.id }));
    const { error: messageError } = await supabase.from('bot_messages').insert(rows);
    if (messageError) return json(500, { ok: false, error: 'Could not store the transcript' });
    if (conversation.needs_human === true) {
      notify('Aseel needs a human', `${conversation.summary ?? 'A visitor asked something new.'}`);
    }
    return json(201, { ok: true, id: data.id });
  }

  return json(400, { ok: false, error: 'Unknown submission type' });
});
