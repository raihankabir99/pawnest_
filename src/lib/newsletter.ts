import { driver } from './persistence';
import { isSupabaseConfigured, supabase } from './supabase';
import {
  DEFAULT_NEWSLETTER_SETTINGS,
  isValidEmail,
  normalizeEmail,
  shouldShowNewsletterPopup,
  subscribersToCsv,
} from './newsletterRules.mjs';

export { DEFAULT_NEWSLETTER_SETTINGS, isValidEmail, normalizeEmail, shouldShowNewsletterPopup, subscribersToCsv };

export type SubscribeStatus =
  | 'subscribed'
  | 'duplicate'
  | 'reactivated'
  | 'invalid'
  | 'rate_limited'
  | 'rejected'
  | 'offline'
  | 'error';

export interface SubscribeResult {
  ok: boolean;
  status: SubscribeStatus;
}

/**
 * Single opt-in: the database marks the address active at once. A duplicate
 * returns `duplicate`, an unsubscribed address is reactivated with fresh
 * consent, and the list is never readable from here.
 */
export async function subscribeToNewsletter(
  email: string,
  source: string,
  honeypot = '',
): Promise<SubscribeResult> {
  const normalized = normalizeEmail(email);
  if (!isValidEmail(normalized)) return { ok: false, status: 'invalid' };
  if (!isSupabaseConfigured || !supabase) return { ok: false, status: 'offline' };

  try {
    const { data, error } = await supabase.rpc('newsletter_subscribe', {
      p_email: normalized,
      p_source: source.slice(0, 200),
      p_honeypot: honeypot,
    });
    if (error) return { ok: false, status: 'error' };
    const result = (data ?? {}) as { ok?: boolean; status?: SubscribeStatus };
    return {
      ok: Boolean(result.ok),
      status: result.status ?? 'error',
    };
  } catch {
    return { ok: false, status: 'error' };
  }
}

export async function unsubscribeByToken(token: string): Promise<{
  ok: boolean;
  status: 'unsubscribed' | 'not_found' | 'error' | 'offline';
  email?: string;
}> {
  if (!isSupabaseConfigured || !supabase) return { ok: false, status: 'offline' };
  try {
    const { data, error } = await supabase.rpc('newsletter_unsubscribe', { p_token: token });
    if (error) return { ok: false, status: 'error' };
    const result = (data ?? {}) as { ok?: boolean; status?: string; email?: string };
    if (result.status === 'not_found') return { ok: false, status: 'not_found' };
    return { ok: Boolean(result.ok), status: result.ok ? 'unsubscribed' : 'error', email: result.email };
  } catch {
    return { ok: false, status: 'error' };
  }
}

/* ------------------------------------------------------------------ *
 * Popup state (this device only, never an auth flag)
 * ------------------------------------------------------------------ */

const DISMISS_KEY = 'pawnest.newsletter.popup.dismissed.v1';
const SUBSCRIBED_KEY = 'pawnest.newsletter.subscribed.v1';

export interface NewsletterSettings {
  popupEnabled: boolean;
  delaySeconds: number;
  frequencyDays: number;
}

export async function fetchNewsletterSettings(): Promise<NewsletterSettings> {
  if (!isSupabaseConfigured || !supabase) return DEFAULT_NEWSLETTER_SETTINGS;
  try {
    const { data, error } = await supabase
      .from('newsletter_settings')
      .select('popup_enabled, delay_seconds, frequency_days')
      .eq('id', 'global')
      .maybeSingle();
    if (error || !data) return DEFAULT_NEWSLETTER_SETTINGS;
    return {
      popupEnabled: data.popup_enabled !== false,
      delaySeconds: Number(data.delay_seconds) || DEFAULT_NEWSLETTER_SETTINGS.delaySeconds,
      frequencyDays: Number(data.frequency_days) || DEFAULT_NEWSLETTER_SETTINGS.frequencyDays,
    };
  } catch {
    return DEFAULT_NEWSLETTER_SETTINGS;
  }
}

export function markNewsletterSubscribed(): void {
  driver.write(SUBSCRIBED_KEY, true);
  driver.write(DISMISS_KEY, Date.now());
}

export function hasSubscribedHere(): boolean {
  return driver.read<boolean>(SUBSCRIBED_KEY, false) === true;
}

export function dismissNewsletterPopup(): void {
  driver.write(DISMISS_KEY, Date.now());
}

export function readPopupDismissedAt(): number | null {
  const value = driver.read<number>(DISMISS_KEY, 0);
  return typeof value === 'number' && value > 0 ? value : null;
}

/* ------------------------------------------------------------------ *
 * Admin: subscribers, CSV, campaigns and settings
 * ------------------------------------------------------------------ */

export type SubscriberStatus = 'active' | 'unsubscribed';

export interface Subscriber {
  id: string;
  email: string;
  status: SubscriberStatus;
  sourcePage: string | null;
  consentAt: string;
  unsubscribedAt: string | null;
  createdAt: string;
}

function mapSubscriber(row: Record<string, unknown>): Subscriber {
  return {
    id: String(row.id),
    email: String(row.email),
    status: row.status === 'unsubscribed' ? 'unsubscribed' : 'active',
    sourcePage: row.source_page ? String(row.source_page) : null,
    consentAt: String(row.consent_at ?? row.created_at),
    unsubscribedAt: row.unsubscribed_at ? String(row.unsubscribed_at) : null,
    createdAt: String(row.created_at),
  };
}

export async function fetchSubscribers(): Promise<Subscriber[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('newsletter_signups')
    .select('id, email, status, source_page, consent_at, unsubscribed_at, created_at')
    .order('created_at', { ascending: false })
    .limit(2000);
  if (error || !Array.isArray(data)) return [];
  return data.map((row) => mapSubscriber(row as Record<string, unknown>));
}

export async function setSubscriberStatus(id: string, status: SubscriberStatus): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase
    .from('newsletter_signups')
    .update({
      status,
      unsubscribed_at: status === 'unsubscribed' ? new Date().toISOString() : null,
    })
    .eq('id', id);
  return !error;
}

export interface Campaign {
  id: string;
  title: string;
  subject: string;
  body: string;
  kind: 'product' | 'offer' | 'journal' | 'general';
  status: 'draft' | 'sending' | 'sent' | 'failed' | 'partial';
  audienceCount: number;
  sentCount: number;
  failedCount: number;
  error: string | null;
  provider: string | null;
  createdAt: string;
  sentAt: string | null;
}

function mapCampaign(row: Record<string, unknown>): Campaign {
  return {
    id: String(row.id),
    title: String(row.title),
    subject: String(row.subject),
    body: String(row.body),
    kind: (row.kind as Campaign['kind']) ?? 'general',
    status: (row.status as Campaign['status']) ?? 'draft',
    audienceCount: Number(row.audience_count) || 0,
    sentCount: Number(row.sent_count) || 0,
    failedCount: Number(row.failed_count) || 0,
    error: row.error ? String(row.error) : null,
    provider: row.provider ? String(row.provider) : null,
    createdAt: String(row.created_at),
    sentAt: row.sent_at ? String(row.sent_at) : null,
  };
}

export async function fetchCampaigns(): Promise<Campaign[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('newsletter_campaigns')
    .select('id, title, subject, body, kind, status, audience_count, sent_count, failed_count, error, provider, created_at, sent_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error || !Array.isArray(data)) return [];
  return data.map((row) => mapCampaign(row as Record<string, unknown>));
}

export async function createCampaign(input: {
  title: string;
  subject: string;
  body: string;
  kind: Campaign['kind'];
}): Promise<Campaign | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('newsletter_campaigns')
    .insert({
      title: input.title.trim(),
      subject: input.subject.trim(),
      body: input.body.trim(),
      kind: input.kind,
    })
    .select('id, title, subject, body, kind, status, audience_count, sent_count, failed_count, error, provider, created_at, sent_at')
    .maybeSingle();
  if (error || !data) return null;
  return mapCampaign(data as Record<string, unknown>);
}

/**
 * Sends a campaign through the Edge Function. The function refuses to report
 * success when the email provider is not configured, so this UI never claims
 * a send that did not happen.
 */
export async function sendCampaign(campaignId: string): Promise<{ ok: boolean; message: string }> {
  if (!supabase) return { ok: false, message: 'offline' };
  try {
    const { data, error } = await supabase.functions.invoke('newsletter-send', {
      body: { campaignId },
    });
    if (error) {
      let detail = (data as { error?: string } | null)?.error ?? '';
      const context = (error as { context?: { json?: () => Promise<{ error?: string }> } }).context;
      if (!detail && context?.json) {
        try {
          detail = (await context.json())?.error ?? '';
        } catch {
          // The response body was not JSON; keep the generic message.
        }
      }
      return { ok: false, message: detail || error.message || 'send_failed' };
    }
    const result = (data ?? {}) as { ok?: boolean; error?: string; sent?: number };
    if (result.ok) return { ok: true, message: `${result.sent ?? 0}` };
    return { ok: false, message: result.error ?? 'send_failed' };
  } catch {
    return { ok: false, message: 'send_failed' };
  }
}

export async function saveNewsletterSettings(settings: NewsletterSettings): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase
    .from('newsletter_settings')
    .update({
      popup_enabled: settings.popupEnabled,
      delay_seconds: settings.delaySeconds,
      frequency_days: settings.frequencyDays,
      updated_at: new Date().toISOString(),
    })
    .eq('id', 'global');
  return !error;
}

/** Read the token from an unsubscribe link; never from an account session. */
export function newsletterUnsubscribeUrl(token: string, origin: string): string {
  return `${origin.replace(/\/$/, '')}/unsubscribe?token=${encodeURIComponent(token)}`;
}
