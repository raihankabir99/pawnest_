/**
 * Pure content rules for the Phase 4 studio.
 *
 * These helpers decide publication state, validation and FAQ ordering. They
 * hold no storage and touch no network, so the same rules run in the admin UI,
 * in the storefront render and in the tests under `node --test`.
 */

export const ARTICLE_STATUSES = ['draft', 'published'];
export const FAQ_STATUSES = ['draft', 'published'];

const text = (value) => (typeof value === 'string' ? value.trim() : '');

export function normaliseStatus(value, fallback = 'draft') {
  return ARTICLE_STATUSES.includes(value) ? value : fallback;
}

/**
 * A published article is visible; a draft is not. A published row without a
 * valid date is treated as a draft, so a half-saved article never goes live.
 */
export function isArticleLive(article, now = new Date()) {
  if (!article || normaliseStatus(article.status) !== 'published') return false;
  const publishedAt = text(article.publishedAt ?? article.published_at);
  if (!publishedAt) return false;
  const at = Date.parse(publishedAt);
  return Number.isFinite(at) ? at <= now.getTime() : false;
}

export function validateArticle(input) {
  const errors = [];
  if (!input || typeof input !== 'object') return ['Article is missing'];
  if (text(input.title?.en ?? input.title_en).length < 3) {
    errors.push('English title needs at least 3 characters');
  }
  if (text(input.slug).length < 3) errors.push('Slug needs at least 3 characters');
  else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text(input.slug))) {
    errors.push('Slug can use lowercase letters, numbers and single hyphens only');
  }
  if (!Array.isArray(input.sections) || input.sections.length === 0) {
    errors.push('An article needs at least one section');
  } else if (input.sections.some((section) => !text(section?.body?.en ?? section?.body_en))) {
    errors.push('Every section needs English body text');
  }
  const minutes = Number(input.readMinutes ?? input.read_minutes);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 120) {
    errors.push('Read time must be between 1 and 120 minutes');
  }
  if (normaliseStatus(input.status) === 'published' && !text(input.publishedAt ?? input.published_at)) {
    errors.push('A published article needs a publish date');
  }
  return errors;
}

export function validateFaq(entry) {
  const errors = [];
  if (!entry || typeof entry !== 'object') return ['FAQ is missing'];
  if (text(entry.question?.en ?? entry.question_en).length < 5) {
    errors.push('English question needs at least 5 characters');
  }
  if (text(entry.answer?.en ?? entry.answer_en).length < 10) {
    errors.push('English answer needs at least 10 characters');
  }
  return errors;
}

/** Visible, published FAQs in display order. */
export function visibleFaqs(entries) {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((entry) => normaliseStatus(entry?.status) === 'published')
    .slice()
    .sort((a, b) => (Number(a.sortOrder ?? a.sort_order) || 0) - (Number(b.sortOrder ?? b.sort_order) || 0));
}

/**
 * Moves one FAQ up or down and renumbers the whole list from 1, so the order
 * stays dense and two rows never share a position.
 */
export function moveFaq(entries, id, direction) {
  if (!Array.isArray(entries)) return [];
  const list = entries
    .slice()
    .sort((a, b) => (Number(a.sortOrder ?? a.sort_order) || 0) - (Number(b.sortOrder ?? b.sort_order) || 0));
  const index = list.findIndex((entry) => entry.id === id);
  if (index < 0) return list;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= list.length) return list;
  const [moved] = list.splice(index, 1);
  list.splice(target, 0, moved);
  return list.map((entry, position) => ({ ...entry, sortOrder: position + 1 }));
}

/**
 * Remote published content wins over the shipped seed; local drafts are kept
 * for the owner's desk. The seed article is hidden when the remote row exists,
 * so a published edit never appears twice on /journal.
 */
export function mergeArticles(seed, remote) {
  const remoteList = Array.isArray(remote) ? remote : [];
  const bySlug = new Map(remoteList.map((article) => [article.slug, article]));
  const merged = seed
    .filter((article) => !bySlug.has(article.slug))
    .map((article) => ({ ...article, status: article.status ?? 'published' }));
  for (const article of remoteList) merged.push(article);
  return merged.sort((a, b) => String(b.publishedAt ?? '').localeCompare(String(a.publishedAt ?? '')));
}
