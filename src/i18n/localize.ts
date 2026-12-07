import type { Bilingual, Lang } from '../types';
import { contentAr } from './contentAr';
import { contentArArticles } from './contentArArticles';

/**
 * Resolves a bilingual record for the active language.
 *
 * Seeded catalogue copy is authored in English; its Arabic lives in the
 * translation catalogue keyed by the English string (`contentAr.ts`), so the
 * data modules, the CMS overlay and every Supabase read stay untouched. A
 * record can also carry an explicit `ar` field, which always wins — that is how
 * an editor overrides the catalogue for one piece of copy.
 */
const catalogue: Record<string, string> = { ...contentAr, ...contentArArticles };

export function pickText(value: Bilingual | string, lang: Lang): string {
  if (lang !== 'ar') return typeof value === 'string' ? value : value.en;
  if (typeof value === 'string') return catalogue[value] ?? value;
  return value.ar ?? catalogue[value.en] ?? value.en;
}

/** True when Arabic copy exists for a record — used to mark untranslated content. */
export function hasArabic(value: Bilingual): boolean {
  return Boolean(value.ar ?? catalogue[value.en]);
}

export default pickText;
