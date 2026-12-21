/**
 * Owner-only newsletter campaign sender.
 *
 * The browser cannot hold an email provider key, so this function does the
 * send with the service role. It refuses to run, and refuses to report a send,
 * when the provider is not configured.
 *
 * Deploy:  supabase functions deploy newsletter-send
 * Secrets: RESEND_API_KEY, NEWSLETTER_FROM, SITE_URL
 *          ALLOWED_ORIGIN (recommended, comma-separated origins; falls back to
 *          SITE_URL if set).
 *          (SUPABASE_URL / SERVICE_ROLE_KEY / ANON_KEY are injected).
 *
 * Every active subscriber gets the campaign plus a token unsubscribe link and
 * a one-click unsubscribe header. Unsubscribed addresses are never selected.
 * Campaign claims are atomic, subscribers are paginated, and recipients who
 * already received this campaign are skipped on retry.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const URL_ENV = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = (Deno.env.get('NEWSLETTER_FROM') ?? '').replace(/[\r\n]/g, '').trim();
const RAW_SITE_URL = (Deno.env.get('SITE_URL') ?? '').trim().replace(/\/$/, '');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUBSCRIBER_PAGE_SIZE = 500;
const MAX_SUBSCRIBER_PAGES = 40; // Safety ceiling: 20,000 recipients per campaign run.
const SEND_BATCH_SIZE = 20;
const BATCH_DELAY_MS = 600;
const DELIVERY_INSERT_CHUNK = 200;

function parseValidSiteUrl(raw: string): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return '';
    return raw.replace(/\/$/, '');
  } catch {
    return '';
  }
}

const SITE_URL = parseValidSiteUrl(RAW_SITE_URL);

function parseAllowedOrigins(): string[] {
  const raw = [Deno.env.get('ALLOWED_ORIGIN') ?? '', SITE_URL]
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
  if (!origin) return true;
  if (ALLOWED_ORIGINS.length === 0) return false;
  return ALLOWED_ORIGINS.includes(origin);
}

function json(request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(request), 'Content-Type': 'application/json' },
  });
}

function isUserBanned(bannedUntil: string | null | undefined): boolean {
  if (!bannedUntil) return false;
  const parsed = Date.parse(bannedUntil);
  return Number.isFinite(parsed) && parsed > Date.now();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function bodyText(body: string, unsubscribeUrl: string): string {
  return [
    body.trim(),
    '',
    '—',
    'PawNest · Al Hofuf, Al Ahsa, Saudi Arabia',
    'You received this email because you subscribed to PawNest updates.',
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join('\n');
}

function bodyHtml(body: string, unsubscribeUrl: string): string {
  const safeHref = escapeHtml(unsubscribeUrl);
  const paragraphs = escapeHtml(body)
    .split(/\n{2,}/)
    .map((part) => `<p style="margin:0 0 14px;line-height:1.6">${part.replace(/\n/g, '<br/>')}</p>`)
    .join('');
  return `<!doctype html><html><body style="margin:0;background:#f7f3ec;padding:24px;font-family:Georgia,serif;color:#1f3d33">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px">
    ${paragraphs}
    <hr style="border:none;border-top:1px solid #e6dfd3;margin:22px 0" />
    <p style="font-size:12px;color:#7a7468;line-height:1.6;margin:0">
      PawNest · Al Hofuf, Al Ahsa, Saudi Arabia<br/>
      You received this email because you subscribed to PawNest updates.<br/>
      <a href="${safeHref}" style="color:#1f3d33">Unsubscribe</a>
    </p>
  </div>
</body></html>`;
}

interface SubscriberRow {
  email: string;
  unsubscribe_token: string;
}

async function fetchAllActiveSubscribers(
  admin: ReturnType<typeof createClient>,
): Promise<{ rows: SubscriberRow[] | null; error: string | null }> {
  const collected: SubscriberRow[] = [];
  for (let page = 0; page < MAX_SUBSCRIBER_PAGES; page += 1) {
    const from = page * SUBSCRIBER_PAGE_SIZE;
    const to = from + SUBSCRIBER_PAGE_SIZE - 1;
    const { data, error } = await admin
      .from('newsletter_signups')
      .select('email, unsubscribe_token')
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .range(from, to);
    if (error) {
      console.error('[newsletter-send] subscriber query failed', { page, code: error.code });
      return { rows: null, error: 'Could not read the audience' };
    }
    const batch = Array.isArray(data) ? (data as SubscriberRow[]) : [];
    collected.push(...batch);
    if (batch.length < SUBSCRIBER_PAGE_SIZE) {
      return { rows: collected, error: null };
    }
  }
  return { rows: null, error: 'audience_limit_exceeded' };
}

async function fetchAlreadySentEmails(
  admin: ReturnType<typeof createClient>,
  campaignId: string,
): Promise<{ emails: Set<string> | null; error: string | null }> {
  const sentEmails = new Set<string>();
  for (let page = 0; page < MAX_SUBSCRIBER_PAGES; page += 1) {
    const from = page * SUBSCRIBER_PAGE_SIZE;
    const to = from + SUBSCRIBER_PAGE_SIZE - 1;
    const { data, error } = await admin
      .from('newsletter_deliveries')
      .select('email')
      .eq('campaign_id', campaignId)
      .eq('status', 'sent')
      .range(from, to);
    if (error) {
      console.error('[newsletter-send] delivery history query failed', { page, code: error.code });
      return { emails: null, error: 'Could not read prior deliveries' };
    }
    const batch = Array.isArray(data) ? (data as Array<{ email?: string }>) : [];
    for (const row of batch) {
      if (typeof row.email === 'string' && row.email.trim()) {
        sentEmails.add(row.email.trim().toLowerCase());
      }
    }
    if (batch.length < SUBSCRIBER_PAGE_SIZE) {
      return { emails: sentEmails, error: null };
    }
  }
  return { emails: null, error: 'delivery_history_limit_exceeded' };
}

async function persistDeliveries(
  admin: ReturnType<typeof createClient>,
  deliveries: Array<Record<string, unknown>>,
): Promise<boolean> {
  for (let index = 0; index < deliveries.length; index += DELIVERY_INSERT_CHUNK) {
    const chunk = deliveries.slice(index, index + DELIVERY_INSERT_CHUNK);
    const { error } = await admin.from('newsletter_deliveries').insert(chunk);
    if (error) {
      console.error('[newsletter-send] delivery insert failed', { code: error.code });
      return false;
    }
  }
  return true;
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
  if (!URL_ENV || !ANON || !SERVICE_ROLE) {
    return json(request, { error: 'newsletter-send is not configured on this project' }, 500);
  }

  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return json(request, { error: 'Missing access token' }, 401);

  const callerClient = createClient(URL_ENV, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: caller, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !caller.user) return json(request, { error: 'Invalid session' }, 401);
  if (isUserBanned(caller.user.banned_until)) {
    return json(request, { error: 'This account is disabled' }, 403);
  }
  if (caller.user.app_metadata?.role !== 'admin') {
    return json(request, { error: 'Only the owner can send campaigns' }, 403);
  }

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
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId.trim() : '';
  if (!UUID_RE.test(campaignId)) {
    return json(request, { error: 'A valid campaignId is required' }, 400);
  }

  const admin = createClient(URL_ENV, SERVICE_ROLE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Fail safely before claiming a campaign when provider configuration is missing.
  if (!RESEND_KEY || !FROM || !SITE_URL) {
    await admin
      .from('newsletter_campaigns')
      .update({ status: 'failed', error: 'provider_not_configured' })
      .eq('id', campaignId)
      .in('status', ['draft', 'failed', 'partial']);
    return json(request, { ok: false, error: 'provider_not_configured' }, 503);
  }

  // Atomic conditional claim: prevents two concurrent calls from both sending.
  const { data: claimed, error: claimError } = await admin
    .from('newsletter_campaigns')
    .update({ status: 'sending', provider: 'resend', error: null })
    .eq('id', campaignId)
    .in('status', ['draft', 'failed', 'partial'])
    .select('id, title, subject, body, status')
    .maybeSingle();

  if (claimError) {
    console.error('[newsletter-send] claim failed', { code: claimError.code });
    return json(request, { error: 'Could not claim the campaign' }, 500);
  }
  if (!claimed) {
    const { data: existing, error: readError } = await admin
      .from('newsletter_campaigns')
      .select('id, status')
      .eq('id', campaignId)
      .maybeSingle();
    if (readError) return json(request, { error: 'Could not read the campaign' }, 500);
    if (!existing) return json(request, { error: 'Campaign not found' }, 404);
    return json(request, { error: 'This campaign was already sent or is currently sending' }, 409);
  }

  const { rows: subscribers, error: subscriberError } = await fetchAllActiveSubscribers(admin);
  if (subscriberError || !subscribers) {
    await admin
      .from('newsletter_campaigns')
      .update({ status: 'failed', error: subscriberError ?? 'audience_read_failed' })
      .eq('id', campaignId);
    return json(request, { ok: false, error: subscriberError ?? 'Could not read the audience' }, 500);
  }

  if (subscribers.length === 0) {
    await admin
      .from('newsletter_campaigns')
      .update({ status: 'failed', error: 'no_audience', audience_count: 0 })
      .eq('id', campaignId);
    return json(request, { ok: false, error: 'no_audience' }, 400);
  }

  // Skip recipients who already received a confirmed send for this campaign.
  const { emails: alreadySent, error: sentReadError } = await fetchAlreadySentEmails(admin, campaignId);
  if (sentReadError || !alreadySent) {
    await admin
      .from('newsletter_campaigns')
      .update({ status: 'failed', error: sentReadError ?? 'delivery_history_read_failed' })
      .eq('id', campaignId);
    return json(request, { ok: false, error: 'Could not verify prior deliveries' }, 500);
  }

  const seenInRun = new Set<string>();
  const pendingAudience: SubscriberRow[] = [];
  for (const subscriber of subscribers) {
    const email = typeof subscriber.email === 'string' ? subscriber.email.trim().toLowerCase() : '';
    const unsubscribeToken = typeof subscriber.unsubscribe_token === 'string' ? subscriber.unsubscribe_token.trim() : '';
    if (!email || !unsubscribeToken) continue;
    if (alreadySent.has(email) || seenInRun.has(email)) continue;
    seenInRun.add(email);
    pendingAudience.push({ email, unsubscribe_token: unsubscribeToken });
  }

  if (pendingAudience.length === 0) {
    const totalSent = alreadySent.size;
    const { error: finalErr } = await admin
      .from('newsletter_campaigns')
      .update({
        status: 'sent',
        audience_count: subscribers.length,
        sent_count: totalSent,
        failed_count: 0,
        sent_at: new Date().toISOString(),
        error: null,
      })
      .eq('id', campaignId);
    if (finalErr) {
      console.error('[newsletter-send] final status update failed', { code: finalErr.code });
      return json(request, { ok: false, error: 'Could not finalize campaign status' }, 500);
    }
    return json(request, { ok: true, sent: 0, skipped: totalSent, failed: 0, status: 'sent' });
  }

  await admin
    .from('newsletter_campaigns')
    .update({ audience_count: subscribers.length })
    .eq('id', campaignId);

  const subject = cleanHeaderValue(String(claimed.subject ?? ''));
  const textBody = String(claimed.body ?? '');
  let sent = 0;
  let failed = 0;
  const deliveries: Array<Record<string, unknown>> = [];

  for (let index = 0; index < pendingAudience.length; index += SEND_BATCH_SIZE) {
    const chunk = pendingAudience.slice(index, index + SEND_BATCH_SIZE);
    await Promise.all(
      chunk.map(async (subscriber) => {
        const email = subscriber.email;
        const unsubscribeUrl = `${SITE_URL}/unsubscribe?token=${encodeURIComponent(subscriber.unsubscribe_token)}`;
        try {
          const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${RESEND_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: FROM,
              to: [email],
              subject,
              text: bodyText(textBody, unsubscribeUrl),
              html: bodyHtml(textBody, unsubscribeUrl),
              headers: {
                'List-Unsubscribe': `<${unsubscribeUrl}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
              },
            }),
          });
          if (response.ok) {
            sent += 1;
            deliveries.push({ campaign_id: campaignId, email, status: 'sent' });
          } else {
            failed += 1;
            deliveries.push({
              campaign_id: campaignId,
              email,
              status: 'failed',
              error: `provider_http_${response.status}`,
            });
          }
        } catch {
          failed += 1;
          deliveries.push({
            campaign_id: campaignId,
            email,
            status: 'failed',
            error: 'network_error',
          });
        }
      }),
    );
    if (index + SEND_BATCH_SIZE < pendingAudience.length) {
      await new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
    }
  }

  const deliveriesSaved = deliveries.length === 0 ? true : await persistDeliveries(admin, deliveries);
  const totalSent = alreadySent.size + sent;
  const status = failed === 0 ? 'sent' : totalSent > 0 ? 'partial' : 'failed';
  const finalError = !deliveriesSaved
    ? 'delivery_log_write_failed'
    : totalSent === 0
      ? 'all_deliveries_failed'
      : null;

  const { error: updateError } = await admin
    .from('newsletter_campaigns')
    .update({
      status: deliveriesSaved ? status : 'partial',
      sent_count: totalSent,
      failed_count: failed,
      sent_at: new Date().toISOString(),
      error: finalError,
    })
    .eq('id', campaignId);

  if (updateError) {
    console.error('[newsletter-send] campaign finalize failed', { code: updateError.code });
    return json(request, { ok: false, sent, failed, status: 'partial', error: 'campaign_finalize_failed' }, 500);
  }

  return json(
    request,
    {
      ok: sent > 0 && deliveriesSaved,
      sent,
      skipped: alreadySent.size,
      failed,
      status: deliveriesSaved ? status : 'partial',
      ...(deliveriesSaved ? {} : { error: 'delivery_log_write_failed' }),
    },
    deliveriesSaved ? 200 : 500,
  );
});
