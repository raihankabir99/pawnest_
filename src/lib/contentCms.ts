/**
 * Phase 4 content studio store: Care Journal, About/trust copy and FAQ.
 *
 * Local cache first, exactly like the rest of the kiosk: an edit is saved on
 * the device immediately and then mirrored to Supabase when a staff session
 * exists. Reads never block on the network, and every failure keeps the local
 * copy instead of losing the owner's work.
 */
import { useSyncExternalStore } from 'react';
import type { Article } from '../types';
import type { FaqItem, SiteContent } from '../types/system';
import { STORAGE_KEYS, driver } from './persistence';
import { supabase } from './supabase';
import { mergeArticles } from './contentRules.mjs';

const SITE_EVENT = 'pawnest:site-content';
const FAQ_EVENT = 'pawnest:faqs';
const ARTICLES_EVENT = 'pawnest:cms-articles';

type Row = Record<string, unknown>;

const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;
const num = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const bilingual = (en: unknown, ar: unknown) => {
  const base = { en: str(en) };
  const arabic = str(ar);
  return arabic ? { ...base, ar: arabic } : base;
};

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

/* ------------------------------------------------------------------ *
 * About / trust copy
 * ------------------------------------------------------------------ */

export const DEFAULT_SITE_CONTENT: SiteContent = {
  brandName: { en: 'PawNest', ar: 'باو نست' },
  tagline: {
    en: 'A considered boutique for birds, aquarium fish and tortoises in Al Hofuf, Al Ahsa.',
    ar: 'بوتيك مختار للطيور وأسماك الزينة والسلاحف في الهفوف، الأحساء.',
  },
  storyTitle: { en: 'A sanctuary, not a shop', ar: 'ملاذ، لا متجر' },
  storyParagraphs: [],
  standardsTitle: { en: 'Responsible Pet Care', ar: 'رعاية مسؤولة للحيوانات الأليفة' },
  standardsIntro: {
    en: 'We prioritize responsible pet care, clear product information, and helpful guidance to support customers in choosing and caring for their pets.',
    ar: 'نحرص على تقديم معلومات واضحة عن منتجاتنا وإرشادات مفيدة للعناية بالحيوانات الأليفة لمساعدة عملائنا في الاختيار والعناية بها.',
  },
  trustTitle: { en: 'Responsible Pet Care', ar: 'رعاية مسؤولة للحيوانات الأليفة' },
  trustIntro: {
    en: 'We prioritize responsible pet care, clear product information, and helpful guidance to support customers in choosing and caring for their pets.',
    ar: 'نحرص على تقديم معلومات واضحة عن منتجاتنا وإرشادات مفيدة للعناية بالحيوانات الأليفة لمساعدة عملائنا في الاختيار والعناية بها.',
  },
  showroomNote: {
    en: 'Visit the showroom in Al Mazrouyah, Al Hofuf. Visits are booked in advance.',
    ar: 'زُر المعرض في المزروعية، الهفوف. تُحجز الزيارات مسبقًا.',
  },
  updatedAt: null,
};

function mergeSiteContent(raw: Partial<SiteContent> | null | undefined): SiteContent {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SITE_CONTENT };
  const paragraphs = Array.isArray(raw.storyParagraphs)
    ? raw.storyParagraphs
        .filter((item) => item && typeof item.en === 'string' && item.en.trim())
        .map((item) => bilingual(item.en, item.ar))
    : DEFAULT_SITE_CONTENT.storyParagraphs;
  return {
    brandName: raw.brandName?.en
      ? bilingual(raw.brandName.en, raw.brandName.ar)
      : DEFAULT_SITE_CONTENT.brandName,
    tagline: raw.tagline?.en ? bilingual(raw.tagline.en, raw.tagline.ar) : DEFAULT_SITE_CONTENT.tagline,
    storyTitle: raw.storyTitle?.en
      ? bilingual(raw.storyTitle.en, raw.storyTitle.ar)
      : DEFAULT_SITE_CONTENT.storyTitle,
    storyParagraphs: paragraphs,
    standardsTitle: raw.standardsTitle?.en
      ? bilingual(raw.standardsTitle.en, raw.standardsTitle.ar)
      : DEFAULT_SITE_CONTENT.standardsTitle,
    standardsIntro: raw.standardsIntro?.en
      ? bilingual(raw.standardsIntro.en, raw.standardsIntro.ar)
      : DEFAULT_SITE_CONTENT.standardsIntro,
    trustTitle: raw.trustTitle?.en
      ? bilingual(raw.trustTitle.en, raw.trustTitle.ar)
      : DEFAULT_SITE_CONTENT.trustTitle,
    trustIntro: raw.trustIntro?.en
      ? bilingual(raw.trustIntro.en, raw.trustIntro.ar)
      : DEFAULT_SITE_CONTENT.trustIntro,
    showroomNote: raw.showroomNote?.en
      ? bilingual(raw.showroomNote.en, raw.showroomNote.ar)
      : DEFAULT_SITE_CONTENT.showroomNote,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

let siteCache: SiteContent | null = null;

export function readSiteContent(): SiteContent {
  if (!siteCache) {
    siteCache = mergeSiteContent(
      driver.read<Partial<SiteContent> | null>(STORAGE_KEYS.siteContent, null),
    );
  }
  return siteCache;
}

export function subscribeSiteContent(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.siteContent) {
      siteCache = null;
      listener();
    }
  };
  window.addEventListener(SITE_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(SITE_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function useSiteContent(): SiteContent {
  return useSyncExternalStore(subscribeSiteContent, readSiteContent, readSiteContent);
}

export async function saveSiteContent(
  patch: Partial<Omit<SiteContent, 'updatedAt'>>,
): Promise<{ ok: boolean; synced: boolean; error?: string }> {
  const updatedAt = new Date().toISOString();
  siteCache = mergeSiteContent({ ...readSiteContent(), ...patch, updatedAt });
  driver.write(STORAGE_KEYS.siteContent, siteCache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(SITE_EVENT));

  if (!supabase) return { ok: true, synced: false };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) return { ok: true, synced: false, error: 'Saved on this device only — sign in to publish.' };

  const { error } = await supabase.from('site_content').upsert(
    { id: 'global', content_json: siteCache, updated_by: user.id, updated_at: updatedAt },
    { onConflict: 'id' },
  );
  if (error) return { ok: true, synced: false, error: error.message };
  return { ok: true, synced: true };
}

export async function pullSiteContent(): Promise<SiteContent | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('site_content')
      .select('content_json, updated_at')
      .eq('id', 'global')
      .maybeSingle();
    if (error || !data) return null;
    const remote = mergeSiteContent(data.content_json as Partial<SiteContent>);
    const updatedAt = typeof data.updated_at === 'string' ? data.updated_at : remote.updatedAt;
    const local = readSiteContent();
    if (local.updatedAt && updatedAt && local.updatedAt > updatedAt) return local;
    siteCache = { ...remote, updatedAt };
    driver.write(STORAGE_KEYS.siteContent, siteCache);
    if (isBrowser()) window.dispatchEvent(new CustomEvent(SITE_EVENT));
    return siteCache;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ *
 * FAQ
 * ------------------------------------------------------------------ */

let faqCache: FaqItem[] | null = null;

function faqFromRow(row: Row): FaqItem {
  return {
    id: str(row.id) || `faq-${Date.now()}`,
    question: bilingual(row.question_en, row.question_ar),
    answer: bilingual(row.answer_en, row.answer_ar),
    sortOrder: num(row.sort_order, 0),
    status: row.status === 'published' ? 'published' : 'draft',
    updatedAt: str(row.updated_at, new Date().toISOString()),
  };
}

export function readFaqs(): FaqItem[] {
  if (!faqCache) {
    const stored = driver.read<FaqItem[]>(STORAGE_KEYS.faqs, []);
    faqCache = Array.isArray(stored)
      ? stored.slice().sort((a, b) => a.sortOrder - b.sortOrder)
      : [];
  }
  return faqCache;
}

export function subscribeFaqs(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.faqs) {
      faqCache = null;
      listener();
    }
  };
  window.addEventListener(FAQ_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(FAQ_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function useFaqs(): FaqItem[] {
  return useSyncExternalStore(subscribeFaqs, readFaqs, readFaqs);
}

export async function saveFaqs(
  entries: FaqItem[],
): Promise<{ ok: boolean; synced: boolean; error?: string }> {
  faqCache = entries
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((entry, index) => ({ ...entry, sortOrder: index + 1, updatedAt: new Date().toISOString() }));
  driver.write(STORAGE_KEYS.faqs, faqCache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(FAQ_EVENT));

  if (!supabase) return { ok: true, synced: false };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) return { ok: true, synced: false, error: 'Saved on this device only — sign in to publish.' };

  const rows = faqCache.map((entry) => ({
    id: entry.id,
    question_en: entry.question.en,
    question_ar: entry.question.ar ?? null,
    answer_en: entry.answer.en,
    answer_ar: entry.answer.ar ?? null,
    sort_order: entry.sortOrder,
    status: entry.status,
    updated_at: entry.updatedAt,
    updated_by: user.id,
  }));
  const { error } = await supabase.from('faq_entries').upsert(rows, { onConflict: 'id' });
  if (error) return { ok: true, synced: false, error: error.message };
  return { ok: true, synced: true };
}

export async function pullFaqs(): Promise<FaqItem[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('faq_entries')
      .select('*')
      .order('sort_order', { ascending: true })
      .limit(200);
    if (error || !data) return null;
    const remote = (data as Row[]).map(faqFromRow);
    if (remote.length === 0) return readFaqs();
    faqCache = remote;
    driver.write(STORAGE_KEYS.faqs, faqCache);
    if (isBrowser()) window.dispatchEvent(new CustomEvent(FAQ_EVENT));
    return faqCache;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ *
 * Care Journal articles
 * ------------------------------------------------------------------ */

let articlesCache: Article[] | null = null;

function articleFromRow(row: Row): Article {
  const sections = Array.isArray(row.sections_json) ? row.sections_json : [];
  const takeaways = Array.isArray(row.takeaways_json) ? row.takeaways_json : [];
  return {
    id: str(row.id) || str(row.slug),
    slug: str(row.slug),
    title: bilingual(row.title_en, row.title_ar),
    excerpt: bilingual(row.excerpt_en, row.excerpt_ar),
    category: bilingual(row.category_en, row.category_ar),
    readMinutes: num(row.read_minutes, 5),
    publishedAt: str(row.published_at),
    hero: str(row.hero),
    sections: sections
      .filter((section): section is Row => Boolean(section) && typeof section === 'object')
      .map((section) => ({
        heading: bilingual((section.heading as Row | undefined)?.en, (section.heading as Row | undefined)?.ar),
        body: bilingual((section.body as Row | undefined)?.en, (section.body as Row | undefined)?.ar),
      })),
    takeaways: takeaways
      .filter((item): item is Row => Boolean(item) && typeof item === 'object')
      .map((item) => bilingual(item.en, item.ar)),
    relatedBirdIds: Array.isArray(row.related_bird_ids)
      ? row.related_bird_ids.filter((item): item is string => typeof item === 'string')
      : [],
    relatedProductIds: Array.isArray(row.related_product_ids)
      ? row.related_product_ids.filter((item): item is string => typeof item === 'string')
      : [],
    status: row.status === 'published' ? 'published' : 'draft',
    updatedAt: str(row.updated_at) || undefined,
  };
}

export function readCmsArticles(): Article[] {
  if (!articlesCache) {
    const stored = driver.read<Article[]>(STORAGE_KEYS.cmsArticles, []);
    articlesCache = Array.isArray(stored) ? stored : [];
  }
  return articlesCache;
}

export function subscribeCmsArticles(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.cmsArticles) {
      articlesCache = null;
      listener();
    }
  };
  window.addEventListener(ARTICLES_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(ARTICLES_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function useCmsArticles(): Article[] {
  return useSyncExternalStore(subscribeCmsArticles, readCmsArticles, readCmsArticles);
}

/** Published seed + CMS articles, with a CMS edit replacing its seed row. */
export function useJournalArticles(seed: Article[]): Article[] {
  const cms = useCmsArticles();
  return mergeArticles(
    seed as unknown as Array<Record<string, unknown>>,
    cms as unknown as Array<Record<string, unknown>>,
  ) as unknown as Article[];
}

export async function saveCmsArticle(
  article: Article,
): Promise<{ ok: boolean; synced: boolean; error?: string }> {
  const next = { ...article, updatedAt: new Date().toISOString() };
  articlesCache = [next, ...readCmsArticles().filter((item) => item.id !== next.id)];
  driver.write(STORAGE_KEYS.cmsArticles, articlesCache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(ARTICLES_EVENT));

  if (!supabase) return { ok: true, synced: false };
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) return { ok: true, synced: false, error: 'Saved on this device only — sign in to publish.' };

  const { error } = await supabase.from('care_articles').upsert(
    {
      id: next.id,
      slug: next.slug,
      title_en: next.title.en,
      title_ar: next.title.ar ?? null,
      excerpt_en: next.excerpt.en,
      excerpt_ar: next.excerpt.ar ?? null,
      category_en: next.category.en,
      category_ar: next.category.ar ?? null,
      read_minutes: next.readMinutes,
      hero: next.hero,
      sections_json: next.sections,
      takeaways_json: next.takeaways,
      related_bird_ids: next.relatedBirdIds,
      related_product_ids: next.relatedProductIds,
      status: next.status ?? 'draft',
      published_at: next.publishedAt || null,
      updated_at: next.updatedAt,
      updated_by: user.id,
    },
    { onConflict: 'id' },
  );
  if (error) return { ok: true, synced: false, error: error.message };
  return { ok: true, synced: true };
}

export async function deleteCmsArticle(
  id: string,
): Promise<{ ok: boolean; synced: boolean; error?: string }> {
  articlesCache = readCmsArticles().filter((item) => item.id !== id);
  driver.write(STORAGE_KEYS.cmsArticles, articlesCache);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(ARTICLES_EVENT));
  if (!supabase) return { ok: true, synced: false };
  const { error } = await supabase.from('care_articles').delete().eq('id', id);
  if (error) return { ok: true, synced: false, error: error.message };
  return { ok: true, synced: true };
}

export async function pullCmsArticles(): Promise<Article[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('care_articles')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(200);
    if (error || !data) return null;
    articlesCache = (data as Row[]).map(articleFromRow);
    driver.write(STORAGE_KEYS.cmsArticles, articlesCache);
    if (isBrowser()) window.dispatchEvent(new CustomEvent(ARTICLES_EVENT));
    return articlesCache;
  } catch {
    return null;
  }
}
