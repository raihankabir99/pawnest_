import type { Bilingual } from '../types';

/**
 * Arabic-aware search.
 *
 * Arabic queries arrive with optional diacritics, different hamza carriers and
 * a definite article glued to the word (`الكاسكو` vs `كاسكو`). A raw
 * `String.includes` therefore fails on the most common searches, so every term
 * and every indexed document passes through the same normalisation pipeline.
 */

const DIACRITICS = /[\u0610-\u061A\u064B-\u0652\u0670\u06D6-\u06ED]/g;
const TATWEEL = /\u0640/g;

export function normalizeArabicText(input: string): string {
  return input
    .toLowerCase()
    .replace(DIACRITICS, '')
    .replace(TATWEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Removes a leading Arabic definite article, never touching Latin words. */
export function stripLeadingArticle(word: string): string {
  if (word.length > 3 && word.startsWith('ال')) return word.slice(2);
  return word;
}

export function tokenize(input: string): string[] {
  return normalizeArabicText(input)
    .split(' ')
    .filter(Boolean)
    .map(stripLeadingArticle);
}

export interface SynonymGroup {
  id: string;
  /** Arabic and English terms that should resolve to the same concept. */
  terms: string[];
}

export const SEARCH_SYNONYMS: SynonymGroup[] = [
  {
    id: 'african-grey',
    terms: ['كاسكو', 'ببغاء رمادي', 'ببغاء افريقي', 'افريقي', 'رمادي', 'كونغو', 'غانا', 'african grey', 'grey parrot', 'gray parrot', 'congo'],
  },
  {
    id: 'conure',
    terms: ['دره', 'دري', 'ببغاء شمسي', 'شمس', 'conure', 'sun conure'],
  },
  {
    id: 'cockatoo',
    terms: ['كوكاتو', 'اومبريلا', 'كوكاتو مظلي', 'cockatoo', 'umbrella cockatoo'],
  },
  {
    id: 'macaw',
    terms: ['مكاو', 'ماكاو', 'macaw', 'blue and gold'],
  },
  {
    id: 'amazon',
    terms: ['امازون', 'ببغاء امازوني', 'amazon parrot'],
  },
  {
    id: 'eclectus',
    terms: ['اكلكتوس', 'ايكليكتوس', 'eclectus'],
  },
  {
    id: 'senegal',
    terms: ['سنغالي', 'ببغاء سنغالي', 'senegal parrot'],
  },
  {
    id: 'cockatiel',
    terms: ['كوكاتيل', 'كروان', 'cockatiel'],
  },
  {
    id: 'cages',
    terms: ['قفص', 'اقفاص', 'بيت', 'مسكن', 'بيئه', 'طيارة', 'cage', 'habitat', 'aviary', 'enclosure'],
  },
  {
    id: 'nutrition',
    terms: ['تغذيه', 'غذاء', 'اكل', 'طعام', 'حبيبات', 'مكسرات', 'فيتامين', 'nutrition', 'food', 'pellets', 'diet', 'supplement'],
  },
  {
    id: 'toys',
    terms: ['لعبه', 'العاب', 'تحفيز', 'تسليه', 'toys', 'toy', 'enrichment', 'foraging'],
  },
  {
    id: 'care',
    terms: ['عنايه', 'تنظيف', 'استحمام', 'منقار', 'care', 'grooming', 'bath', 'beak'],
  },
];

const TERM_TO_GROUP = new Map<string, string>();
for (const group of SEARCH_SYNONYMS) {
  for (const term of group.terms) {
    TERM_TO_GROUP.set(normalizeArabicText(term), group.id);
  }
}

export function synonymGroupIds(term: string): string[] {
  const normalized = normalizeArabicText(term);
  if (!normalized) return [];
  const ids = new Set<string>();

  const direct = TERM_TO_GROUP.get(normalized);
  if (direct) ids.add(direct);

  const stripped = normalized.split(' ').map(stripLeadingArticle).join(' ');
  const withoutArticle = TERM_TO_GROUP.get(stripped);
  if (withoutArticle) ids.add(withoutArticle);

  if (normalized.length >= 3) {
    for (const [key, id] of TERM_TO_GROUP) {
      if (key.length < 3) continue;
      if (normalized.includes(key) || key.includes(normalized)) ids.add(id);
    }
  }

  return [...ids];
}

export interface SearchIndex {
  normalized: string;
  tokens: string[];
  groups: string[];
}

export function createSearchIndex(parts: Array<string | undefined | null>): SearchIndex {
  const normalized = normalizeArabicText(parts.filter(Boolean).join(' '));
  const tokens = normalized.split(' ').filter(Boolean).map(stripLeadingArticle);
  const groups = new Set<string>();

  for (const token of tokens) {
    for (const id of synonymGroupIds(token)) groups.add(id);
  }
  for (const id of synonymGroupIds(normalized)) groups.add(id);

  return {
    normalized: `${normalized} ${tokens.join(' ')}`,
    tokens,
    groups: [...groups],
  };
}

/**
 * Returns 0 when nothing matches, so callers can filter and sort in one pass.
 */
export function searchScore(index: SearchIndex, query: string): number {
  const normalized = normalizeArabicText(query);
  if (!normalized) return 0;

  const rawTokens = normalized.split(' ').filter(Boolean);
  const tokens = rawTokens.map(stripLeadingArticle).filter((token) => token.length >= 2);
  if (tokens.length === 0) return 0;

  let score = 0;
  let matched = 0;

  for (const token of tokens) {
    const groups = synonymGroupIds(token);
    if (index.tokens.includes(token)) {
      score += 12;
    } else if (index.normalized.includes(token)) {
      score += 6;
    } else if (groups.some((group) => index.groups.includes(group))) {
      score += 4;
    } else {
      continue;
    }
    matched += 1;
  }

  if (matched === 0) return 0;
  if (matched === tokens.length) score += 3;
  return score;
}

export function matchesSearch(index: SearchIndex, query: string): boolean {
  return searchScore(index, query) > 0;
}

/** Shown under an empty result set — every one of these resolves via synonyms. */
export const suggestedSearches: Bilingual[] = [
  { en: 'African Grey' },
  { en: 'Cage' },
  { en: 'Nutrition' },
  { en: 'Cockatoo' },
  { en: 'Toys' },
  { en: 'Conure' },
];
