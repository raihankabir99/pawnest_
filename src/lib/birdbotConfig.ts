/**
 * Live bridge between the shared mascot configuration and this device.
 *
 * Storefronts poll the single `mascot_config` row on a calm cadence and react
 * to a new `home_request_at` timestamp. Polling (rather than Realtime) keeps
 * the storefront working with the existing anon policies and no extra channel
 * setup; the local fallback keeps the desk usable when Supabase is absent.
 */
import { applyRemoteMascot, broadcastMascotHome, type MascotSettings } from './botStore';
import { pullMascotConfig, pushMascotConfig, pushMascotHomeRequest } from './cloud';
import { isSupabaseConfigured } from './supabase';

const POLL_MS = 30_000;

/**
 * Start the storefront loop: one immediate pull, then every 30s while visible.
 * Returns a cleanup that stops the timers and listeners.
 */
export function startMascotSync(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  let stopped = false;

  const pull = async (): Promise<void> => {
    if (stopped || !isSupabaseConfigured) return;
    const remote = await pullMascotConfig();
    if (!stopped && remote) applyRemoteMascot(remote.settings, remote.homeRequestAt);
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

/** Publish from the desk (or report exactly why it could not). */
export function publishMascotSettings(
  settings: MascotSettings,
): Promise<{ ok: boolean; error?: string }> {
  return pushMascotConfig(settings);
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
