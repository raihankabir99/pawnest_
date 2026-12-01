/**
 * Supabase client.
 *
 * The storefront is still fully usable without a backend: when the two public
 * environment variables are absent, `supabase` is `null` and every caller
 * falls back to the local cache + WhatsApp handoff. Only the anon key is ever
 * shipped — the service-role key belongs to the Edge Function.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const SUPABASE_URL = url;

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;

export const isSupabaseConfigured = supabase !== null;
