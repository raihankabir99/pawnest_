/**
 * Live bridge between the shared mascot configuration / public knowledge base
 * and this device.
 *
 * Storefronts poll the single `mascot_config` row on a calm cadence and react
 * to a new `home_request_at` timestamp. Polling (rather than Realtime) keeps
 * the storefront working with the existing anon policies and no extra channel
 * setup; the local fallback keeps the desk usable when Supabase is absent.
 */
import {
  applyPublicKnowledge,
  applyRemoteMascot,
  broadcastMascotHome,
  markMascotPublished,
  type MascotSettings,
} from './botStore';
import {
  pullMascotConfig,
  pullPublicKnowledge,
  pushMascotConfig,
  pushMascotHomeRequest,
} from './cloud';
import { isSupabaseConfigured } from './supabase';

const POLL_MS = 30_000;

/**
 * Pull active published knowledge-base entries for public storefront visitors.
 * Never touches inactive entries and preserves local seed fallback when offline.
 */
export async function syncPublicKnowledge(): Promise<void> {
  if (typeof window === 'undefined' || !isSupabaseConfigured) return;
  if (window.location.pathname.startsWith('/admin')) return;
  const entries = await pullPublicKnowledge();
  applyPublicKnowledge(entries);
}

/**
 * Start the storefront loop: one immediate pull, then every 30s while visible.
 * Returns a cleanup that stops the timers and listeners.
 */
export function startMascotSync(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  let stopped = false;

  const pull = async (): Promise<void> => {
    if (stopped || !isSupabaseConfigured) return;
    const [remote] = await Promise.all([
      pullMascotConfig(),
      window.location.pathname.startsWith('/admin')
        ? Promise.resolve()
        : pullPublicKnowledge().then((entries) => {
            if (!stopped) applyPublicKnowledge(entries);
          }),
    ]);
    if (!stopped && remote) {
      applyRemoteMascot(remote.settings, remote.homeRequestAt, remote.updatedAt);
    }
  };

  void pull();
  const interval = window.setInterval(() => {
    if (!document.hidden) void pull();
  }, POLL_MS);
  const onVisible = (): void => {
    if (!document.hidden) void pull();
  };
  window.addEventListener('focus', onVisible);
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    stopped = true;
    window.clearInterval(interval);
    window.removeEventListener('focus', onVisible);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Publish from the desk and reconcile local overrides on success. */
export async function publishMascotSettings(
  settings: MascotSettings,
): Promise<{ ok: boolean; error?: string }> {
  const result = await pushMascotConfig(settings);
  if (result.ok) {
    markMascotPublished(settings, result.updatedAt);
  }
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

/**
 * Tell every open bird to go home. The local broadcast always happens, so the
 * button works even on a device-only desk; the shared write is attempted too
 * and its error is surfaced by the admin panel.
 */
export async function requestBirdsHome(): Promise<{ ok: boolean; error?: string; local?: boolean }> {
  broadcastMascotHome();
  if (!isSupabaseConfigured) return { ok: true, local: true };
  return pushMascotHomeRequest();
}
