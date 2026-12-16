import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isArticleLive,
  mergeArticles,
  moveFaq,
  normaliseStatus,
  validateArticle,
  validateFaq,
  visibleFaqs,
} from './contentRules.mjs';

const article = {
  id: 'a1',
  slug: 'a-good-slug',
  title: { en: 'A good article' },
  readMinutes: 5,
  publishedAt: '2026-09-02',
  sections: [{ heading: { en: 'Start' }, body: { en: 'Body text here' } }],
};

test('only draft and published are accepted article states', () => {
  assert.equal(normaliseStatus('published'), 'published');
  assert.equal(normaliseStatus('draft'), 'draft');
  assert.equal(normaliseStatus('live'), 'draft');
  assert.equal(normaliseStatus(undefined), 'draft');
});

test('a draft is never live, and a published article needs a date', () => {
  assert.equal(isArticleLive({ ...article, status: 'published' }), true);
  assert.equal(isArticleLive({ ...article, status: 'draft' }), false);
  assert.equal(isArticleLive({ ...article, status: 'published', publishedAt: '' }), false);
  assert.equal(
    isArticleLive({ ...article, status: 'published', publishedAt: '2999-01-01' }, new Date('2026-01-01')),
    false,
  );
  assert.equal(isArticleLive(null), false);
});

test('article validation names every problem', () => {
  assert.deepEqual(validateArticle({ ...article, status: 'published' }), []);
  const errors = validateArticle({
    slug: 'Bad Slug!',
    title: { en: '' },
    readMinutes: 0,
    sections: [],
    status: 'published',
  });
  assert.ok(errors.some((error) => error.includes('title')));
  assert.ok(errors.some((error) => error.includes('Slug')));
  assert.ok(errors.some((error) => error.includes('section')));
  assert.ok(errors.some((error) => error.includes('Read time')));
  assert.ok(errors.some((error) => error.includes('publish date')));
});

test('bilingual FAQ validation needs English question and answer', () => {
  assert.deepEqual(
    validateFaq({ question: { en: 'Is delivery free?' }, answer: { en: 'Over 500 SAR it is.' } }),
    [],
  );
  assert.equal(validateFaq({ question: { en: '' }, answer: { en: '' } }).length, 2);
});

test('FAQ reordering is dense, stable and refuses to run off the list', () => {
  const list = [
    { id: 'b', sortOrder: 2 },
    { id: 'a', sortOrder: 1 },
    { id: 'c', sortOrder: 3 },
  ];
  const moved = moveFaq(list, 'c', 'up');
  assert.deepEqual(
    moved.map((entry) => entry.id),
    ['a', 'c', 'b'],
  );
  assert.deepEqual(
    moved.map((entry) => entry.sortOrder),
    [1, 2, 3],
  );
  assert.deepEqual(moveFaq(moved, 'a', 'up').map((entry) => entry.id), ['a', 'c', 'b']);
  assert.deepEqual(moveFaq(moved, 'missing', 'up').map((entry) => entry.id), ['a', 'c', 'b']);

  const visible = visibleFaqs([
    { id: 'x', sortOrder: 2, status: 'published' },
    { id: 'y', sortOrder: 1, status: 'published' },
    { id: 'z', sortOrder: 0, status: 'draft' },
  ]);
  assert.deepEqual(visible.map((entry) => entry.id), ['y', 'x']);
});

test('a published remote edit replaces the seed article, never duplicates it', () => {
  const seed = [
    { id: 'a1', slug: 'same', publishedAt: '2026-01-01', title: { en: 'Seed' } },
    { id: 'a2', slug: 'seed-only', publishedAt: '2026-01-02', title: { en: 'Seed only' } },
  ];
  const remote = [{ id: 'r1', slug: 'same', publishedAt: '2026-10-01', title: { en: 'Remote' } }];
  const merged = mergeArticles(seed, remote);
  assert.equal(merged.filter((item) => item.slug === 'same').length, 1);
  assert.equal(merged.find((item) => item.slug === 'same').title.en, 'Remote');
  assert.ok(merged.some((item) => item.slug === 'seed-only'));
  assert.equal(merged[0].slug, 'same');
});
