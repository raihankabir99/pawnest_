export type AseelLang = 'en' | 'ar' | 'bn';

export type DomainCategory =
  | 'promo'
  | 'privacy'
  | 'out_of_scope'
  | 'greeting'
  | 'store'
  | 'pet_care'
  | 'medical';

export interface DomainClassification {
  allowed: boolean;
  category: DomainCategory;
  reason: string;
  lang: AseelLang;
  medical?: boolean;
  refusal?: string;
}

export interface PolicyHistoryItem {
  role: 'visitor' | 'bot';
  text: string;
}

export const SUPPORTED_LANGUAGES: AseelLang[];
export const OUT_OF_SCOPE_REFUSALS: Record<AseelLang, string>;
export const PROMO_REFUSALS: Record<AseelLang, string>;
export const MEDICAL_REFERRALS: Record<AseelLang, string>;
export const PRIVACY_REFUSALS: Record<AseelLang, string>;

export function detectLanguage(text: string, fallback?: AseelLang): AseelLang;
export function getOutOfScopeRefusal(lang: AseelLang): string;
export function getPromoRefusal(lang: AseelLang): string;
export function getPrivacyRefusal(lang: AseelLang): string;
export function getMedicalReferral(lang: AseelLang): string;
export function detectPromoOrCampaignQuery(text: string): boolean;
export function detectPrivateDataOrInjectionQuery(text: string): boolean;
export function detectMedicalQuery(text: string): boolean;
export function classifyDomain(
  text: string,
  history?: PolicyHistoryItem[],
  preferredLang?: AseelLang,
): DomainClassification;
export function detectComplexity(
  text: string,
  history?: PolicyHistoryItem[],
): 'simple' | 'moderate' | 'complex';
export function sanitizeAiOutput(
  rawText: string,
  options?: {
    maxChars?: number;
    lang?: AseelLang;
    grounded?: string;
    requireMedicalReferral?: boolean;
  },
): string;
export function buildAseelSystemPrompt(options?: {
  lang?: AseelLang;
  citeSources?: boolean;
  maxChars?: number;
  medical?: boolean;
}): string;
