/**
 * Shared uploads for site images (hero slides, blog heroes, store logo).
 *
 * Uses the existing `catalog-images` bucket and Admin session. RLS on the
 * bucket only allows `is_admin()` writes. No bucket, policy or schema changes
 * are needed. Files are never removed here: replacing or clearing a record
 * reference is non-destructive, so shared/legacy images stay safe.
 */
import { supabase, isSupabaseConfigured } from './supabase';
import { uuid } from './ids';
import { imageExtension, validateImageFile } from './catalogRules.mjs';

function errorMessage(error: unknown): string {
  if (!error) return 'Unknown error';
  if (typeof error === 'string') return error;
  const record = error as { message?: string; details?: string; hint?: string };
  return record.message || record.details || record.hint || 'Unknown error';
}

function cleanFolder(folder: string): string {
  const clean = String(folder || '')
    .replace(/\\/g, '/')
    .replace(/[^a-zA-Z0-9/_-]/g, '')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '');
  return clean || 'site';
}

/** Safe object path under the existing bucket. Kept pure for tests. */
export function adminImageObjectPath(folder: string, type: string, id: string = uuid()): string {
  const safeId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '') || uuid();
  return `${cleanFolder(folder)}/${safeId}.${imageExtension(type)}`;
}

/** Validates and uploads one image, then returns its public URL. */
export async function uploadAdminImage(file: File, folder: string): Promise<string> {
  const check = validateImageFile(file);
  if (!check.ok) throw new Error(check.error);
  if (!supabase || !isSupabaseConfigured) throw new Error('Supabase is not configured in this build.');
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in with an Admin account first.');

  const path = adminImageObjectPath(folder, check.type);
  const { error: uploadError } = await supabase.storage.from('catalog-images').upload(path, file, {
    contentType: check.type,
    cacheControl: '3600',
    upsert: false,
  });
  if (uploadError) throw new Error(errorMessage(uploadError));

  const { data } = supabase.storage.from('catalog-images').getPublicUrl(path);
  if (!data?.publicUrl) {
    await supabase.storage.from('catalog-images').remove([path]);
    throw new Error('The uploaded image URL could not be created.');
  }
  return data.publicUrl;
}
