/**
 * Owner-only newsletter campaign sender.
 *
 * The browser cannot hold an email provider key, so this function does the
 * send with the service role. It refuses to run, and refuses to report a send,
 * when the provider is not configured.
 *
 * Deploy:  supabase functions deploy newsletter-send
 * Secrets: RESEND_API_KEY, NEWSLETTER_FROM, SITE_URL
 *          (SUPABASE_URL / SERVICE_ROLE_KEY / ANON_KEY are injected).
 *
 * Every active subscriber gets the campaign plus a token unsubscribe link and
 * a one-click unsubscribe header. Unsubscribed addresses are never selected.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = Deno.env.get('NEWSLETTER_FROM') ?? '';
const SITE_URL = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '');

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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
      <a href="${unsubscribeUrl}" style="color:#1f3d33">Unsubscribe</a>
    </p>
  </div>
</body></html>`;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!URL || !ANON || !SERVICE_ROLE) {
    return json({ error: 'newsletter-send is not configured on this project' }, 500);
  }

  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return json({ error: 'Missing access token' }, 401);

  const callerClient = createClient(URL, ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: caller, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !caller.user) return json({ error: 'Invalid session' }, 401);
  if (caller.user.app_metadata?.role !== 'admin') {
    return json({ error: 'Only the owner can send campaigns' }, 403);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }
  const campaignId = typeof body.campaignId === 'string' ? body.campaignId.trim() : '';
  if (!campaignId) return json({ error: 'campaignId is required' }, 400);

  const admin = createClient(URL, SERVICE_ROLE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: campaign, error: campaignError } = await admin
    .from('newsletter_campaigns')
    .select('id, title, subject, body, status')
    .eq('id', campaignId)
    .maybeSingle();
  if (campaignError) return json({ error: 'Could not read the campaign' }, 500);
  if (!campaign) return json({ error: 'Campaign not found' }, 404);
  if (campaign.status === 'sent' || campaign.status === 'sending') {
    return json({ error: 'This campaign was already sent' }, 409);
  }

  if (!RESEND_KEY || !FROM || !SITE_URL) {
    await admin
      .from('newsletter_campaigns')
      .update({ status: 'failed', error: 'provider_not_configured' })
      .eq('id', campaignId);
    return json({ ok: false, error: 'provider_not_configured' }, 503);
  }

  const { data: subscribers, error: subscriberError } = await admin
    .from('newsletter_signups')
    .select('email, unsubscribe_token')
    .eq('status', 'active')
    .order('created_at', { ascending: true })
    .limit(1000);
  if (subscriberError) return json({ error: 'Could not read the audience' }, 500);

  const audience = Array.isArray(subscribers) ? subscribers : [];
  if (audience.length === 0) {
    await admin
      .from('newsletter_campaigns')
      .update({ status: 'failed', error: 'no_audience', audience_count: 0 })
      .eq('id', campaignId);
    return json({ ok: false, error: 'no_audience' }, 400);
  }

  await admin
    .from('newsletter_campaigns')
    .update({ status: 'sending', audience_count: audience.length, provider: 'resend' })
    .eq('id', campaignId);

  const subject = String(campaign.subject);
  const textBody = String(campaign.body);
  let sent = 0;
  let failed = 0;
  const deliveries: Array<Record<string, unknown>> = [];

  // Small batches keep the provider happy without long serial waits.
  for (let index = 0; index < audience.length; index += 20) {
    const chunk = audience.slice(index, index + 20);
    await Promise.all(
      chunk.map(async (subscriber) => {
        const email = String(subscriber.email);
        const unsubscribeUrl = `${SITE_URL}/unsubscribe?token=${encodeURIComponent(String(subscriber.unsubscribe_token))}`;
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
            const detail = (await response.text()).slice(0, 500);
            failed += 1;
            deliveries.push({ campaign_id: campaignId, email, status: 'failed', error: detail });
          }
        } catch (error) {
          failed += 1;
          deliveries.push({
            campaign_id: campaignId,
            email,
            status: 'failed',
            error: error instanceof Error ? error.message.slice(0, 500) : 'network_error',
          });
        }
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 600));
  }

  if (deliveries.length > 0) {
    await admin.from('newsletter_deliveries').insert(deliveries);
  }

  const status = sent === audience.length ? 'sent' : sent > 0 ? 'partial' : 'failed';
  await admin
    .from('newsletter_campaigns')
    .update({
      status,
      sent_count: sent,
      failed_count: failed,
      sent_at: new Date().toISOString(),
      error: sent === 0 ? 'all_deliveries_failed' : null,
    })
    .eq('id', campaignId);

  return json({ ok: sent > 0, sent, failed, status });
});
