/**
 * Best-effort storefront analytics.
 *
 * Nothing here requires a vendor: if the page already carries a dataLayer,
 * gtag or Vercel Web Analytics, the event is forwarded to it; otherwise the
 * call is a no-op and the shop behaves exactly as before. A local
 * `pawnest:analytics` DOM event is always dispatched, so an owner can listen
 * for these events from their own tag manager without touching this file.
 */

export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

type AnalyticsWindow = Window & {
  gtag?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
  va?: (...args: unknown[]) => void;
};

const truncate = (value: string, max = 200): string =>
  value.length > max ? `${value.slice(0, max)}…` : value;

export function track(event: string, props: AnalyticsProps = {}): void {
  if (typeof window === 'undefined') return;
  const clean: AnalyticsProps = {};
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue;
    clean[key] = typeof value === 'string' ? truncate(value) : value;
  }
  const payload = { event, ...clean, at: new Date().toISOString() };
  const host = window as AnalyticsWindow;

  try {
    if (Array.isArray(host.dataLayer)) host.dataLayer.push(payload);
  } catch {
    /* a broken dataLayer must never break a visitor's flow */
  }
  try {
    if (typeof host.gtag === 'function') host.gtag('event', event, clean);
  } catch {
    /* ignore */
  }
  try {
    if (typeof host.va === 'function') host.va('event', { name: event, data: clean });
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent('pawnest:analytics', { detail: payload }));
  } catch {
    /* ignore */
  }
}

/**
 * One delegated listener covers every WhatsApp / phone link in the shop —
 * header, product pages, chat handoff and forms alike — so new links are
 * tracked without editing each component.
 */
export function installWhatsAppTracking(): () => void {
  if (typeof document === 'undefined') return () => undefined;

  const onClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest('a[href*="wa.me"], a[href^="tel:"]');
    if (!anchor) return;
    const href = anchor.getAttribute('href') ?? '';
    if (!href) return;
    track(href.startsWith('tel:') ? 'phone_click' : 'whatsapp_click', { href });
  };

  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
