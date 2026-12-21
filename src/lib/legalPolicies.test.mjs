import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  LEGAL_ROUTES,
  LEGAL_SLUGS,
  applyRestoreRevision,
  buildDemoLegalPolicies,
  canManageLegalPolicies,
  createRevisionSnapshot,
  detectPlaceholders,
  isPubliclyVisible,
  parseSafeMarkdownBlocks,
  validateForPublish,
} from './legalPolicies.mjs';
import { canOpenTab, visibleAdminTabs } from './roles.mjs';

const ROOT_DIR = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');

test('all 5 legal slugs have dedicated routes and draft-only demo policies with zero public exposure', () => {
  assert.deepEqual(LEGAL_SLUGS, ['privacy', 'terms', 'shipping-delivery', 'returns-refunds', 'complaints']);
  const appSrc = read('src/App.tsx');
  for (const slug of LEGAL_SLUGS) {
    assert.match(appSrc, new RegExp(`path="${LEGAL_ROUTES[slug]}"`));
    assert.match(appSrc, new RegExp(`slug="${slug}"`));
  }

  const demos = buildDemoLegalPolicies();
  assert.equal(demos.length, 5);
  for (const policy of demos) {
    assert.equal(policy.status, 'draft', `${policy.slug} must start in draft`);
    assert.equal(policy.publishedVersion, 0, `${policy.slug} must start at version 0`);
    assert.equal(isPubliclyVisible(policy), false, `${policy.slug} demo draft must NEVER be publicly visible`);
    const check = validateForPublish(policy);
    assert.equal(check.ok, false, `${policy.slug} demo draft must fail publish validation due to placeholders`);
    assert.ok(check.placeholders.length > 0, `${policy.slug} must contain explicit demo placeholders`);
  }
});

test('demo content never invents CR numbers, VAT registration, 7-day returns, or never-shared privacy claims', () => {
  const combined = JSON.stringify(buildDemoLegalPolicies());
  assert.doesNotMatch(combined, /never shared/i);
  assert.doesNotMatch(combined, /لا تُشارك أبدًا/);
  assert.doesNotMatch(combined, /prices include vat/i);
  assert.doesNotMatch(combined, /seven days/i);
  assert.doesNotMatch(combined, /سبعة أيام/);
  assert.doesNotMatch(combined, /same-day delivery guaranteed/i);
});

test('placeholder detection and publish validation catch English, Arabic, and missing fields', () => {
  assert.ok(detectPlaceholders('[CLIENT LEGAL BUSINESS NAME — REQUIRED]').length === 1);
  assert.ok(detectPlaceholders('[CR NUMBER — CLIENT TO PROVIDE]').length === 1);
  assert.ok(detectPlaceholders('[VAT STATUS — CLIENT TO CONFIRM]').length === 1);
  assert.ok(detectPlaceholders('[مطلوب من العميل: رقم السجل التجاري]').length === 1);
  assert.ok(detectPlaceholders('[قيد التأكيد: حالة التسجيل الضريبي]').length === 1);
  assert.deepEqual(detectPlaceholders('Confirmed plain policy text without brackets.'), []);

  const missing = validateForPublish({
    slug: 'privacy',
    title: { en: 'Privacy Policy', ar: '' },
    content: { en: 'Real policy text.', ar: '' },
  });
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.missingFields, ['title_ar', 'content_ar']);

  const valid = {
    id: 'p1',
    slug: 'privacy',
    title: { en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
    content: {
      en: '## Data We Collect\nConfirmed policy text.',
      ar: '## البيانات التي نجمعها\nنص السياسة المؤكد.',
    },
    status: 'published',
    publishedVersion: 1,
    publishedAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    updatedByLabel: 'Owner',
  };
  assert.equal(validateForPublish(valid).ok, true);
  assert.equal(isPubliclyVisible(valid), true);
  // A draft marked published without version >= 1 stays hidden
  assert.equal(isPubliclyVisible({ ...valid, publishedVersion: 0 }), false);
  // Any placeholder injected into a published row immediately blocks public visibility
  assert.equal(
    isPubliclyVisible({ ...valid, content: { ...valid.content, en: '[CLIENT NAME REQUIRED]' } }),
    false,
  );
});

test('revision history and restore preserve immutable prior versions and append a new restored version', () => {
  const base = {
    id: 'policy-privacy',
    slug: 'privacy',
    title: { en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
    content: { en: 'Confirmed v1 content.', ar: 'المحتوى المؤكد الإصدار الأول.' },
    status: 'published',
    publishedVersion: 1,
    publishedAt: '2026-12-21T01:00:00.000Z',
    updatedAt: '2026-12-21T01:00:00.000Z',
    updatedByLabel: 'Owner',
  };
  const rev1 = createRevisionSnapshot(base, [], { action: 'published', actorLabel: 'Owner', now: '2026-12-21T01:00:00.000Z' });
  assert.equal(rev1.version, 1);
  assert.equal(rev1.action, 'published');

  const v2Policy = {
    ...base,
    content: { en: 'Updated v2 content.', ar: 'المحتوى المحدث الإصدار الثاني.' },
    publishedVersion: 2,
  };
  const rev2 = createRevisionSnapshot(v2Policy, [rev1], { action: 'published', actorLabel: 'Owner', now: '2026-12-21T02:00:00.000Z' });
  assert.equal(rev2.version, 2);

  const restored = applyRestoreRevision(v2Policy, rev1, [rev1, rev2], {
    actorLabel: 'Owner',
    now: '2026-12-21T03:00:00.000Z',
  });
  assert.equal(restored.ok, true);
  assert.equal(restored.revision.version, 3);
  assert.equal(restored.revision.action, 'restored');
  assert.equal(restored.policy.publishedVersion, 3);
  assert.equal(restored.policy.content.en, 'Confirmed v1 content.');
  // Prior revisions remain untouched
  assert.equal(rev1.version, 1);
  assert.equal(rev2.version, 2);
});

test('authorization strictly restricts Legal & Policies CMS to owner/admin, never staff or visitors', () => {
  assert.equal(canManageLegalPolicies('admin'), true);
  assert.equal(canManageLegalPolicies('staff'), false);
  assert.equal(canManageLegalPolicies(null), false);
  assert.equal(canManageLegalPolicies('visitor'), false);

  assert.equal(canOpenTab('admin', 'legal'), true);
  assert.equal(canOpenTab('staff', 'legal'), false);
  assert.deepEqual(visibleAdminTabs('staff'), ['desk', 'orders']);
});

test('safe Markdown parser produces structured blocks without raw HTML injection', () => {
  const blocks = parseSafeMarkdownBlocks('## Heading\n\nParagraph text.\n\n- Item A\n- Item B\n\n<script>alert(1)</script>');
  assert.equal(blocks[0].type, 'h2');
  assert.equal(blocks[1].type, 'p');
  assert.equal(blocks[2].type, 'ul');
  assert.deepEqual(blocks[2].items, ['Item A', 'Item B']);
  assert.equal(blocks[3].type, 'p');
  const viewSrc = read('src/components/legal/LegalContentView.tsx');
  assert.doesNotMatch(viewSrc, /dangerouslySetInnerHTML/);
});

test('Footer removes non-clickable policy spans and consumer /admin link while keeping all 5 sections and storeSettings', () => {
  const footer = read('src/components/layout/Footer.tsx');
  assert.doesNotMatch(footer, /to="\/admin"/);
  assert.doesNotMatch(footer, /<span>\{t\('footer\.privacy'\)\}<\/span>/);
  assert.doesNotMatch(footer, /<span>\{t\('footer\.terms'\)\}<\/span>/);
  assert.doesNotMatch(footer, /<span>\{t\('footer\.shipping'\)\}<\/span>/);
  assert.match(footer, /Explore/);
  assert.match(footer, /Customer Support/);
  assert.match(footer, /Legal & Policies/);
  assert.match(footer, /LEGAL_SLUGS\.map/);
  assert.match(footer, /useStoreSettings/);
  assert.match(footer, /settings\.openingHours/);
  assert.match(footer, /NewsletterForm/);
});

test('Local SQL migration enforces strict RLS, owner-only publish/restore RPCs, and draft-only seeds', () => {
  const sql = read('supabase/migrations/20261223090000_legal_policies_cms.sql');
  // Balanced $$ and matched begin/commit
  const dollarCount = (sql.match(/\$\$/g) ?? []).length;
  assert.equal(dollarCount % 2, 0, '$$ delimiters must be balanced');
  assert.match(sql, /^begin;/m);
  assert.match(sql, /^commit;/m);

  // Strict RLS
  assert.match(sql, /alter table public\.legal_policies enable row level security;/);
  assert.match(sql, /alter table public\.legal_policy_revisions enable row level security;/);
  assert.match(sql, /using \(status = 'published' or public\.is_admin\(\)\)/);
  assert.match(sql, /create policy legal_policy_revisions_admin_select[\s\S]*?using \(public\.is_admin\(\)\)/);
  assert.doesNotMatch(sql, /create policy.*legal_policy_revisions.*(update|delete)/i);

  // SECURITY DEFINER functions pin search_path and verify public.is_admin()
  assert.match(sql, /create or replace function public\.legal_policy_publish[\s\S]*?set search_path = public[\s\S]*?if not public\.is_admin\(\)/);
  assert.match(sql, /create or replace function public\.legal_policy_restore[\s\S]*?set search_path = public[\s\S]*?if not public\.is_admin\(\)/);
  assert.match(sql, /revoke execute on function public\.legal_policy_publish.*from public, anon;/);
  assert.match(sql, /revoke execute on function public\.legal_policy_restore.*from public, anon;/);

  // All 5 seeds start in draft with published_version = 0
  assert.doesNotMatch(sql, /values\s*\('privacy'[\s\S]*?'published'/i);
  assert.match(sql, /'draft', 0/);
});

test('Public sitemap does not include unpublished legal routes or invent a real domain', () => {
  const sitemapConfig = read('sitemap.config.ts');
  for (const slug of LEGAL_SLUGS) {
    assert.doesNotMatch(sitemapConfig, new RegExp(`'${LEGAL_ROUTES[slug]}'`));
  }
  const pageSrc = read('src/pages/LegalPolicyPage.tsx');
  assert.match(pageSrc, /noindex:\s*!isPublished/);
});
