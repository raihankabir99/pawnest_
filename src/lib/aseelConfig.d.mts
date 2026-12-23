import type { AseelLang } from './aseelPolicy.mjs';

export interface AseelSafeActions {
  inquiryDraft: boolean;
  visitSlots: boolean;
  missLogging: boolean;
  whatsappHandoff: boolean;
}

export interface AseelAiConfig {
  enabled: boolean;
  routingMode: 'auto' | 'manual';
  economicalFirst: boolean;
  allowEscalation: boolean;
  fallbackEnabled: boolean;
  providerPriority: string[];
  disabledProviders: string[];
  preferredProvider: string;
  preferredModel: string;
  maxReplyChars: number;
  maxInputChars: number;
  dailyRequestLimit: number;
  monthlyRequestLimit: number;
  citeSources: boolean;
  welcomeEn: string;
  welcomeAr: string;
  languages: AseelLang[];
  safeActions: AseelSafeActions;
  updatedAt: string | null;
}

export const ASEEL_SETTINGS_KEY: 'aseelAi';
export const DEFAULT_ASEEL_AI_CONFIG: AseelAiConfig;
export function sanitiseAseelAiConfig(raw: unknown): AseelAiConfig;
export function resolveGlobalAseelConfig(remoteRaw: unknown, localCacheRaw: unknown): AseelAiConfig;
