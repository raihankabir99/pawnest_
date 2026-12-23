import type { AseelAiConfig } from './aseelConfig.mjs';

export const ALLOWED_PUBLIC_TABLES: ReadonlyArray<string>;
export const FORBIDDEN_TABLES: ReadonlyArray<string>;

export interface PublicStoreInfo {
  storeName?: string;
  whatsapp?: string;
  phone?: string;
  email?: string;
  address?: string;
  openingHours?: string;
  socialLinks?: Record<string, string>;
}

export function sanitizePublicStoreSettings(settingsJson: unknown): {
  storeInfo: PublicStoreInfo | null;
  aseelAi: AseelAiConfig;
};

export function fetchGlobalAseelConfig(
  env?: Record<string, string | undefined>,
  fetchImpl?: typeof fetch,
): Promise<{
  source: 'supabase' | 'default';
  config: AseelAiConfig;
  storeInfo: PublicStoreInfo | null;
}>;

export function retrievePublicPawNestContext(params: {
  question: string;
  lang?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  maxChars?: number;
}): Promise<{
  source: 'supabase' | 'empty' | 'unavailable';
  globalConfig: AseelAiConfig;
  citations: string[];
  contextText: string;
}>;
