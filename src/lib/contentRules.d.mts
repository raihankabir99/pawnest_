export interface ArticleSectionInput {
  heading?: { en: string; ar?: string };
  body?: { en: string; ar?: string };
  body_en?: string;
}

export interface ArticleInput {
  slug?: string;
  title?: { en: string; ar?: string };
  title_en?: string;
  sections?: ArticleSectionInput[];
  readMinutes?: number;
  read_minutes?: number;
  status?: string;
  publishedAt?: string;
  published_at?: string;
}

export interface FaqInput {
  question?: { en: string; ar?: string };
  question_en?: string;
  answer?: { en: string; ar?: string };
  answer_en?: string;
  status?: string;
  sortOrder?: number;
  sort_order?: number;
  id?: string;
}

export function normaliseStatus(value: unknown, fallback?: string): 'draft' | 'published';
export function isArticleLive(article: ArticleInput | null | undefined, now?: Date): boolean;
export function validateArticle(input: ArticleInput | null | undefined): string[];
export function validateFaq(entry: FaqInput | null | undefined): string[];
export function visibleFaqs<T extends FaqInput>(entries: T[] | null | undefined): T[];
export function moveFaq<T extends FaqInput>(entries: T[] | null | undefined, id: string, direction: 'up' | 'down'): T[];
export function mergeArticles(
  seed: Array<Record<string, unknown>>,
  remote: Array<Record<string, unknown>> | null | undefined,
): Array<Record<string, unknown>>;

export const ARTICLE_STATUSES: string[];
export const FAQ_STATUSES: string[];
