/**
 * Phase 4 studio: Care Journal CMS, About & trust CMS, and FAQ management.
 *
 * Every save validates first, then writes to the local cache and to Supabase
 * when a staff session exists. A draft can never appear on the storefront: the
 * public reader asks `isArticleLive` (published + a real date) and the database
 * policy only exposes `status = 'published'`.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  FilePlus2,
  HelpCircle,
  Loader2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { articles as seedArticles } from '../../data/articles';
import { STOREFRONT_FAQS } from '../ui/FaqAccordion';
import type { Article } from '../../types';
import type { FaqItem, SiteContent } from '../../types/system';
import { isArticleLive, moveFaq, validateArticle, validateFaq } from '../../lib/contentRules.mjs';
import {
  deleteCmsArticle,
  saveCmsArticle,
  saveFaqs,
  saveSiteContent,
  useCmsArticles,
  useFaqs,
  useSiteContent,
} from '../../lib/contentCms';
import { recordActivity } from '../../lib/activityLog';
import { formatDate } from '../../lib/format';
import { EmptyState, Panel, Pill, Segmented } from './ui';
import AdminImageUpload from './AdminImageUpload';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';

type Tab = 'articles' | 'about' | 'faq';

const blankArticle = (): Article => ({
  id: `cms-${Date.now()}`,
  slug: '',
  title: { en: '', ar: '' },
  excerpt: { en: '', ar: '' },
  category: { en: 'Care', ar: '' },
  readMinutes: 5,
  publishedAt: new Date().toISOString().slice(0, 10),
  hero: '/images/care-kit.jpg',
  sections: [{ heading: { en: '', ar: '' }, body: { en: '', ar: '' } }],
  takeaways: [],
  relatedBirdIds: [],
  relatedProductIds: [],
  status: 'draft',
});

function seedFaqItems(): FaqItem[] {
  return STOREFRONT_FAQS.map((faq, index) => ({
    id: faq.id,
    question: { en: faq.question.en, ar: faq.question.ar },
    answer: { en: faq.answer.en, ar: faq.answer.ar },
    sortOrder: index + 1,
    status: 'published',
    updatedAt: new Date().toISOString(),
  }));
}

export default function ContentStudio() {
  const { L } = useLocale();
  const [tab, setTab] = useState<Tab>('articles');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const report = (result: { synced: boolean; error?: string }, local: string) => {
    setError('');
    if (result.synced) setNotice(`${local} — published to Supabase.`);
    else setNotice(`${local} — ${result.error ?? 'saved on this device only.'}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-white px-5 py-4">
        <div>
          <h2 className="text-[14px] font-bold text-ink">
            {L({ en: 'Content studio', ar: 'استوديو المحتوى' })}
          </h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-stone">
            {L({
              en: 'Care Journal, About & trust copy and bilingual FAQs. Drafts never appear on the storefront.',
              ar: 'مجلة العناية ونصوص من نحن والثقة والأسئلة بلغتين. المسودات لا تظهر في المتجر.',
            })}
          </p>
        </div>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { id: 'articles', label: 'Care Journal' },
            { id: 'about', label: 'About & trust' },
            { id: 'faq', label: 'FAQ' },
          ]}
        />
      </div>

      {notice && (
        <p role="status" className="rounded-xl border border-emerald/25 bg-emerald-mist px-4 py-2.5 text-[11.5px] text-emerald">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-terracotta/30 bg-terracotta/5 px-4 py-2.5 text-[11.5px] text-terracotta">
          {error}
        </p>
      )}

      <div className={tab === 'articles' ? '' : 'hidden'}>
        <ArticleStudio onReport={report} />
      </div>
      <div className={tab === 'about' ? '' : 'hidden'}>
        <AboutStudio onReport={report} onError={setError} />
      </div>
      <div className={tab === 'faq' ? '' : 'hidden'}>
        <FaqStudio onReport={report} onError={setError} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Care Journal
 * ------------------------------------------------------------------ */

function ArticleStudio({
  onReport,
}: {
  onReport: (result: { synced: boolean; error?: string }, local: string) => void;
}) {
  const { L } = useLocale();
  const cms = useCmsArticles();
  const [editing, setEditing] = useState<Article | null>(null);
  const [baseline, setBaseline] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const savingRef = useRef(false);
  const dirty = editing !== null && baseline !== JSON.stringify(editing);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const rows = useMemo(() => {
    const cmsSlugs = new Set(cms.map((article) => article.slug));
    return [
      ...cms.map((article) => ({ article, source: 'cms' as const })),
      ...seedArticles
        .filter((article) => !cmsSlugs.has(article.slug))
        .map((article) => ({ article, source: 'seed' as const })),
    ];
  }, [cms]);

  const openArticle = (next: Article) => {
    if (dirty) {
      setDialog({
        title: { en: 'Discard unsaved changes?', ar: 'تجاهل التغييرات غير المحفوظة؟' },
        body: {
          en: 'The current article has changes that were not saved.',
          ar: 'يحتوي المقال الحالي على تغييرات لم تُحفظ.',
        },
        confirm: { en: 'Discard changes', ar: 'تجاهل التغييرات' },
        danger: true,
        onConfirm: () => {
          setEditing(next);
          setBaseline(JSON.stringify(next));
          setErrors([]);
        },
      });
      return;
    }
    setEditing(next);
    setBaseline(JSON.stringify(next));
    setErrors([]);
  };

  const openSeedCopy = (article: Article) => {
    openArticle({ ...article, id: `cms-${article.slug}`, status: 'draft' });
  };

  const closeEditor = () => {
    if (saving || imageUploading) return;
    if (!dirty) {
      setEditing(null);
      setBaseline('');
      setErrors([]);
      return;
    }
    setDialog({
      title: { en: 'Discard unsaved changes?', ar: 'تجاهل التغييرات غير المحفوظة؟' },
      body: {
        en: 'Cancel will close the editor without saving your changes.',
        ar: 'سيؤدي الإلغاء إلى إغلاق المحرّر دون حفظ تغييراتك.',
      },
      confirm: { en: 'Discard changes', ar: 'تجاهل التغييرات' },
      danger: true,
      onConfirm: () => {
        setEditing(null);
        setBaseline('');
        setErrors([]);
      },
    });
  };

  const save = async (draft: Article, status: 'draft' | 'published') => {
    if (savingRef.current || imageUploading) return;
    const next: Article = {
      ...draft,
      status,
      publishedAt: draft.publishedAt || new Date().toISOString().slice(0, 10),
    };
    const found = validateArticle(next);
    setErrors(found);
    if (found.length > 0) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await saveCmsArticle(next);
      setEditing(next);
      setBaseline(JSON.stringify(next));
      onReport(result, status === 'published' ? `${next.title.en} published` : `${next.title.en} saved as draft`);
      void recordActivity({
        action: status === 'published' ? 'article.publish' : 'article.save',
        targetType: 'article',
        targetId: next.slug,
        detail: next.title.en,
      });
    } catch (cause) {
      setErrors([cause instanceof Error ? cause.message : 'The article could not be saved.']);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const remove = async (article: Article) => {
    if (deletingId) return;
    setDeletingId(article.id);
    try {
      const result = await deleteCmsArticle(article.id);
      onReport(result, 'Article deleted');
      if (editing?.id === article.id) {
        setEditing(null);
        setBaseline('');
        setErrors([]);
      }
      void recordActivity({ action: 'article.delete', targetType: 'article', targetId: article.slug });
    } finally {
      setDeletingId(null);
    }
  };

  const requestDelete = (article: Article) => {
    setDialog({
      title: { en: `Delete “${article.title.en}”?`, ar: `حذف «${article.title.en}»؟` },
      body: {
        en: 'The article will be removed from the CMS. The storefront will fall back to the shipped copy if one exists.',
        ar: 'سيُحذف المقال من إدارة المحتوى. سيعود المتجر إلى النسخة الأصلية إن وُجدت.',
      },
      confirm: { en: 'Delete article', ar: 'حذف المقال' },
      danger: true,
      onConfirm: () => void remove(article),
    });
  };

  const requestUnpublish = (article: Article) => {
    setDialog({
      title: { en: `Unpublish “${article.title.en}”?`, ar: `إلغاء نشر «${article.title.en}»؟` },
      body: {
        en: 'The article stays saved as a draft and is hidden from /journal until published again.',
        ar: 'يبقى المقال محفوظًا كمسودة ويُخفى من /journal حتى يُنشر مرة أخرى.',
      },
      confirm: { en: 'Unpublish', ar: 'إلغاء النشر' },
      onConfirm: () => void save(article, 'draft'),
    });
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_1.15fr]">
      <Panel
        title={L({ en: 'Journal articles', ar: 'مقالات المجلة' })}
        description={L({
          en: 'Published means visible on /journal. A draft is saved but hidden.',
          ar: 'المنشور يظهر في /journal. المسودة محفوظة لكن مخفية.',
        })}
        action={
          <button
            type="button"
            onClick={() => openArticle(blankArticle())}
            className="btn-primary px-3 py-1.5 text-[10.5px]"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            New article
          </button>
        }
      >
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={BookOpen} title="No articles" body="Create the first Care Journal article." />
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {rows.map(({ article, source }) => {
              const live = isArticleLive(article);
              return (
                <li key={`${source}-${article.id}`} className="flex flex-wrap items-start justify-between gap-2 p-4">
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-bold text-ink">{article.title.en}</p>
                    <p className="mt-0.5 text-[10.5px] text-stone">
                      {article.slug || 'no slug'} · {article.readMinutes} min
                      {source === 'seed' ? ' · shipped' : ` · ${formatDate(article.updatedAt ?? article.publishedAt)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Pill tone={live ? 'emerald' : article.status === 'draft' ? 'gold' : 'stone'}>
                      {live ? 'published' : article.status === 'draft' ? 'draft' : 'seed'}
                    </Pill>
                    <button
                      type="button"
                      onClick={() => (source === 'seed' ? openSeedCopy(article) : openArticle(article))}
                      className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-stone hover:border-emerald hover:text-emerald"
                    >
                      {source === 'seed' ? 'Edit a copy' : 'Edit'}
                    </button>
                    {source === 'cms' && (
                      <button
                        type="button"
                        disabled={deletingId === article.id}
                        onClick={() => requestDelete(article)}
                        aria-label={`Delete ${article.title.en}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline text-stone hover:border-terracotta hover:text-terracotta disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel
        title={L({ en: 'Article editor', ar: 'محرّر المقال' })}
        description={L({
          en: 'English is required; Arabic is used when present.',
          ar: 'الإنجليزية مطلوبة، والعربية تُستخدم عند وجودها.',
        })}
      >
        {!editing ? (
          <div className="p-5">
            <EmptyState icon={BookOpen} title="Nothing open" body="Pick an article, or start a new one." />
          </div>
        ) : (
          <div className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={editing.status === 'published' ? 'emerald' : 'gold'}>
                {editing.status === 'published'
                  ? L({ en: 'Published', ar: 'منشور' })
                  : L({ en: 'Draft', ar: 'مسودة' })}
              </Pill>
              {dirty && (
                <span className="text-[10px] font-medium text-gold-ink">
                  {L({ en: 'Unsaved changes', ar: 'تغييرات غير محفوظة' })}
                </span>
              )}
            </div>
            {errors.length > 0 && (
              <ul role="alert" className="space-y-1 rounded-xl border border-terracotta/30 bg-terracotta/5 p-3 text-[10.5px] text-terracotta">
                {errors.map((message) => (
                  <li key={message}>• {message}</li>
                ))}
              </ul>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label="Title (EN)">
                <input
                  value={editing.title.en}
                  onChange={(event) =>
                    setEditing({ ...editing, title: { ...editing.title, en: event.target.value } })
                  }
                  className="input-field !py-1.5 text-[11.5px]"
                />
              </Field>
              <Field label="Title (AR)">
                <input
                  dir="rtl"
                  value={editing.title.ar ?? ''}
                  onChange={(event) =>
                    setEditing({ ...editing, title: { ...editing.title, ar: event.target.value } })
                  }
                  className="input-field !py-1.5 text-[11.5px]"
                />
              </Field>
              <Field label="Slug">
                <input
                  dir="ltr"
                  value={editing.slug}
                  onChange={(event) =>
                    setEditing({ ...editing, slug: event.target.value.trim().toLowerCase() })
                  }
                  className="input-field !py-1.5 text-[11.5px]"
                  placeholder="african-grey-for-beginners"
                />
              </Field>
              <Field label="Category (EN)">
                <input
                  value={editing.category.en}
                  onChange={(event) =>
                    setEditing({ ...editing, category: { ...editing.category, en: event.target.value } })
                  }
                  className="input-field !py-1.5 text-[11.5px]"
                />
              </Field>
              <Field label="Read minutes">
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={editing.readMinutes}
                  onChange={(event) =>
                    setEditing({ ...editing, readMinutes: Number(event.target.value) || 1 })
                  }
                  className="input-field !py-1.5 text-[11.5px]"
                />
              </Field>
              <Field label="Publish date">
                <input
                  type="date"
                  value={editing.publishedAt}
                  onChange={(event) => setEditing({ ...editing, publishedAt: event.target.value })}
                  className="input-field !py-1.5 text-[11.5px]"
                />
              </Field>
            </div>

            <AdminImageUpload
              label={L({ en: 'Hero image', ar: 'صورة المقال' })}
              value={editing.hero}
              onChange={(url) => setEditing({ ...editing, hero: url })}
              folder="content/articles"
              alt={editing.title.en}
              disabled={saving}
              onBusyChange={setImageUploading}
              hint={L({
                en: 'Shown on the Care Journal card and article page.',
                ar: 'تظهر في بطاقة المجلة وصفحة المقال.',
              })}
            />

            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label="Excerpt (EN)">
                <textarea
                  rows={2}
                  value={editing.excerpt.en}
                  onChange={(event) =>
                    setEditing({ ...editing, excerpt: { ...editing.excerpt, en: event.target.value } })
                  }
                  className="input-field resize-none !py-1.5 text-[11.5px]"
                />
              </Field>
              <Field label="Excerpt (AR)">
                <textarea
                  rows={2}
                  dir="rtl"
                  value={editing.excerpt.ar ?? ''}
                  onChange={(event) =>
                    setEditing({ ...editing, excerpt: { ...editing.excerpt, ar: event.target.value } })
                  }
                  className="input-field resize-none !py-1.5 text-[11.5px]"
                />
              </Field>
            </div>

            <div className="rounded-xl border border-hairline">
              <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
                <p className="text-[11px] font-bold text-ink">Sections</p>
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...editing,
                      sections: [...editing.sections, { heading: { en: '' }, body: { en: '' } }],
                    })
                  }
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Add section
                </button>
              </div>
              <div className="divide-y divide-hairline">
                {editing.sections.map((section, index) => (
                  <div key={index} className="space-y-2 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone">
                        Section {index + 1}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            sections: editing.sections.filter((_, position) => position !== index),
                          })
                        }
                        aria-label={`Remove section ${index + 1}`}
                        className="text-[10px] font-semibold text-terracotta"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        value={section.heading.en}
                        onChange={(event) => {
                          const sections = editing.sections.slice();
                          sections[index] = {
                            ...section,
                            heading: { ...section.heading, en: event.target.value },
                          };
                          setEditing({ ...editing, sections });
                        }}
                        placeholder="Heading (EN)"
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                      <input
                        dir="rtl"
                        value={section.heading.ar ?? ''}
                        onChange={(event) => {
                          const sections = editing.sections.slice();
                          sections[index] = {
                            ...section,
                            heading: { ...section.heading, ar: event.target.value },
                          };
                          setEditing({ ...editing, sections });
                        }}
                        placeholder="Heading (AR)"
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={section.body.en}
                      onChange={(event) => {
                        const sections = editing.sections.slice();
                        sections[index] = { ...section, body: { ...section.body, en: event.target.value } };
                        setEditing({ ...editing, sections });
                      }}
                      placeholder="Body (EN)"
                      className="input-field resize-none !py-1.5 text-[11.5px]"
                    />
                    <textarea
                      rows={2}
                      dir="rtl"
                      value={section.body.ar ?? ''}
                      onChange={(event) => {
                        const sections = editing.sections.slice();
                        sections[index] = { ...section, body: { ...section.body, ar: event.target.value } };
                        setEditing({ ...editing, sections });
                      }}
                      placeholder="Body (AR)"
                      className="input-field resize-none !py-1.5 text-[11.5px]"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {editing.status === 'published' ? (
                <>
                  <button
                    type="button"
                    disabled={saving || imageUploading}
                    onClick={() => editing && void save(editing, 'published')}
                    className="btn-primary px-3 py-2 text-[11px]"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                    {L({ en: 'Save changes', ar: 'حفظ التغييرات' })}
                  </button>
                  <button
                    type="button"
                    disabled={saving || imageUploading}
                    onClick={() => editing && requestUnpublish(editing)}
                    className="inline-flex items-center gap-1 rounded-full border border-gold/40 px-3 py-2 text-[10.5px] font-semibold text-gold-ink disabled:opacity-50"
                  >
                    <EyeOff className="h-3 w-3" aria-hidden="true" />
                    {L({ en: 'Unpublish', ar: 'إلغاء النشر' })}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={saving || imageUploading}
                    onClick={() => editing && void save(editing, 'draft')}
                    className="btn-outline px-3 py-2 text-[11px]"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                    {L({ en: 'Save draft', ar: 'حفظ المسودة' })}
                  </button>
                  <button
                    type="button"
                    disabled={saving || imageUploading}
                    onClick={() => editing && void save(editing, 'published')}
                    className="btn-primary px-3 py-2 text-[11px]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {L({ en: 'Publish', ar: 'نشر' })}
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={saving || imageUploading}
                onClick={closeEditor}
                className="btn-outline px-3 py-2 text-[11px]"
              >
                {L({ en: 'Cancel', ar: 'إلغاء' })}
              </button>
            </div>
          </div>
        )}
      </Panel>
      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * About & trust
 * ------------------------------------------------------------------ */

function AboutStudio({
  onReport,
  onError,
}: {
  onReport: (result: { synced: boolean; error?: string }, local: string) => void;
  onError: (message: string) => void;
}) {
  const content = useSiteContent();
  const [draft, setDraft] = useState<SiteContent>(content);
  const [paragraphsEn, setParagraphsEn] = useState(content.storyParagraphs.map((item) => item.en).join('\n\n'));
  const [paragraphsAr, setParagraphsAr] = useState(
    content.storyParagraphs.map((item) => item.ar ?? '').join('\n\n'),
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => setDraft(content), [content]);

  const patchBilingual = (key: keyof SiteContent, field: 'en' | 'ar', value: string) => {
    const current = draft[key];
    if (!current || typeof current !== 'object' || Array.isArray(current)) return;
    setDraft({ ...draft, [key]: { ...current, [field]: value } });
  };

  const save = async () => {
    const enLines = paragraphsEn.split(/\n\s*\n/).map((line) => line.trim()).filter(Boolean);
    const arLines = paragraphsAr.split(/\n\s*\n/).map((line) => line.trim());
    const storyParagraphs = enLines.map((en, index) => ({
      en,
      ...(arLines[index] ? { ar: arLines[index] } : {}),
    }));
    setSaving(true);
    const result = await saveSiteContent({ ...draft, storyParagraphs });
    setSaving(false);
    setSaved(result.synced ? 'Published.' : result.error ?? 'Saved on this device only.');
    onReport(result, 'About & trust copy saved');
    void recordActivity({ action: 'site_content.save', targetType: 'site_content', targetId: 'global' });
  };

  return (
    <Panel
      title="About, brand story and trust"
      description="Shown on the About page. Empty story paragraphs fall back to the shipped bilingual copy."
      action={
        <button type="button" disabled={saving} onClick={() => void save()} className="btn-primary px-3 py-1.5 text-[10.5px]">
          {saving ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Save className="h-3 w-3" aria-hidden="true" />}
          Save & publish
        </button>
      }
    >
      <div className="space-y-3 p-4">
        {saved && <p role="status" className="rounded-lg bg-emerald-mist px-3 py-2 text-[10.5px] text-emerald">{saved}</p>}
        <div className="grid gap-2.5 sm:grid-cols-2">
          <Field label="Brand name (EN)">
            <input
              value={draft.brandName.en}
              onChange={(event) => patchBilingual('brandName', 'en', event.target.value)}
              className="input-field !py-1.5 text-[11.5px]"
            />
          </Field>
          <Field label="Brand name (AR)">
            <input
              dir="rtl"
              value={draft.brandName.ar ?? ''}
              onChange={(event) => patchBilingual('brandName', 'ar', event.target.value)}
              className="input-field !py-1.5 text-[11.5px]"
            />
          </Field>
          <Field label="Tagline (EN)">
            <textarea
              rows={2}
              value={draft.tagline.en}
              onChange={(event) => patchBilingual('tagline', 'en', event.target.value)}
              className="input-field resize-none !py-1.5 text-[11.5px]"
            />
          </Field>
          <Field label="Tagline (AR)">
            <textarea
              rows={2}
              dir="rtl"
              value={draft.tagline.ar ?? ''}
              onChange={(event) => patchBilingual('tagline', 'ar', event.target.value)}
              className="input-field resize-none !py-1.5 text-[11.5px]"
            />
          </Field>
          <Field label="Story title (EN)">
            <input
              value={draft.storyTitle.en}
              onChange={(event) => patchBilingual('storyTitle', 'en', event.target.value)}
              className="input-field !py-1.5 text-[11.5px]"
            />
          </Field>
          <Field label="Story title (AR)">
            <input
              dir="rtl"
              value={draft.storyTitle.ar ?? ''}
              onChange={(event) => patchBilingual('storyTitle', 'ar', event.target.value)}
              className="input-field !py-1.5 text-[11.5px]"
            />
          </Field>
        </div>

        <Field label="Story paragraphs (EN — separate with a blank line)">
          <textarea
            rows={4}
            value={paragraphsEn}
            onChange={(event) => setParagraphsEn(event.target.value)}
            className="input-field resize-y !py-1.5 text-[11.5px]"
          />
        </Field>
        <Field label="Story paragraphs (AR — same order)">
          <textarea
            rows={4}
            dir="rtl"
            value={paragraphsAr}
            onChange={(event) => setParagraphsAr(event.target.value)}
            className="input-field resize-y !py-1.5 text-[11.5px]"
          />
        </Field>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Field label="Standards title (EN)">
            <input
              value={draft.standardsTitle.en}
              onChange={(event) => patchBilingual('standardsTitle', 'en', event.target.value)}
              className="input-field !py-1.5 text-[11.5px]"
            />
          </Field>
          <Field label="Standards intro (EN)">
            <input
              value={draft.standardsIntro.en}
              onChange={(event) => patchBilingual('standardsIntro', 'en', event.target.value)}
              className="input-field !py-1.5 text-[11.5px]"
            />
          </Field>
          <Field label="Trust title (EN)">
            <input
              value={draft.trustTitle.en}
              onChange={(event) => patchBilingual('trustTitle', 'en', event.target.value)}
              className="input-field !py-1.5 text-[11.5px]"
            />
          </Field>
          <Field label="Trust intro (EN)">
            <input
              value={draft.trustIntro.en}
              onChange={(event) => patchBilingual('trustIntro', 'en', event.target.value)}
              className="input-field !py-1.5 text-[11.5px]"
            />
          </Field>
        </div>
        <Field label="Showroom note (EN)">
          <textarea
            rows={2}
            value={draft.showroomNote.en}
            onChange={(event) => patchBilingual('showroomNote', 'en', event.target.value)}
            className="input-field resize-none !py-1.5 text-[11.5px]"
          />
        </Field>
        <Field label="Showroom note (AR)">
          <textarea
            rows={2}
            dir="rtl"
            value={draft.showroomNote.ar ?? ''}
            onChange={(event) => patchBilingual('showroomNote', 'ar', event.target.value)}
            className="input-field resize-none !py-1.5 text-[11.5px]"
          />
        </Field>
        <p className="text-[10px] text-stone">
          About studio values are validated on save. A failed Supabase write keeps the device copy and shows the error.
        </p>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ *
 * FAQ
 * ------------------------------------------------------------------ */

function FaqStudio({
  onReport,
  onError,
}: {
  onReport: (result: { synced: boolean; error?: string }, local: string) => void;
  onError: (message: string) => void;
}) {
  const stored = useFaqs();
  const [entries, setEntries] = useState<FaqItem[]>(stored);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => setEntries(stored), [stored]);

  const update = (id: string, patch: Partial<FaqItem>) => {
    setEntries((previous) => previous.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
  };

  const save = async () => {
    const problems: string[] = [];
    for (const entry of entries) {
      const found = validateFaq(entry);
      if (found.length > 0) problems.push(`${entry.question.en || entry.id}: ${found.join('; ')}`);
    }
    setErrors(problems);
    if (problems.length > 0) return;
    setSaving(true);
    const result = await saveFaqs(entries);
    setSaving(false);
    onReport(result, 'FAQ saved');
    void recordActivity({
      action: 'faq.save',
      targetType: 'faq',
      detail: `${entries.length} entries`,
    });
  };

  return (
    <Panel
      title="FAQ management"
      description="Order and publish bilingual answers. The About page shows published entries in this order."
      action={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEntries([
                ...entries,
                {
                  id: `faq-${Date.now()}`,
                  question: { en: '', ar: '' },
                  answer: { en: '', ar: '' },
                  sortOrder: entries.length + 1,
                  status: 'draft',
                  updatedAt: new Date().toISOString(),
                },
              ]);
              onError('');
            }}
            className="btn-outline px-3 py-1.5 text-[10.5px]"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Add
          </button>
          <button type="button" disabled={saving} onClick={() => void save()} className="btn-primary px-3 py-1.5 text-[10.5px]">
            {saving ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Save className="h-3 w-3" aria-hidden="true" />}
            Save all
          </button>
        </div>
      }
    >
      <div className="space-y-3 p-4">
        {errors.length > 0 && (
          <ul role="alert" className="space-y-1 rounded-xl border border-terracotta/30 bg-terracotta/5 p-3 text-[10.5px] text-terracotta">
            {errors.map((message) => (
              <li key={message}>• {message}</li>
            ))}
          </ul>
        )}

        {entries.length === 0 ? (
          <div className="text-center">
            <EmptyState
              icon={HelpCircle}
              title="No custom FAQ yet"
              body="Load the shipped bilingual FAQ, then edit, reorder, publish or hide entries."
            />
            <button
              type="button"
              onClick={() => setEntries(seedFaqItems())}
              className="btn-outline mt-3 px-4 py-2 text-[11px]"
            >
              Load default FAQ
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {entries
              .slice()
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((entry) => (
                <li key={entry.id} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Pill tone={entry.status === 'published' ? 'emerald' : 'gold'}>
                      {entry.status === 'published' ? (
                        <>
                          <Eye className="h-3 w-3" aria-hidden="true" /> published
                        </>
                      ) : (
                        'draft'
                      )}
                    </Pill>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEntries(moveFaq(entries, entry.id, 'up'))}
                        aria-label="Move up"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline text-stone"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEntries(moveFaq(entries, entry.id, 'down'))}
                        aria-label="Move down"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline text-stone"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <select
                        value={entry.status}
                        onChange={(event) =>
                          update(entry.id, { status: event.target.value as FaqItem['status'] })
                        }
                        aria-label="Publish state"
                        className="rounded-full border border-hairline bg-white px-2 py-1 text-[10px] font-semibold text-ink"
                      >
                        <option value="draft">Draft</option>
                        <option value="published">Published</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setEntries(entries.filter((item) => item.id !== entry.id))}
                        aria-label="Delete FAQ"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-hairline text-stone hover:border-terracotta hover:text-terracotta"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      value={entry.question.en}
                      onChange={(event) =>
                        update(entry.id, { question: { ...entry.question, en: event.target.value } })
                      }
                      placeholder="Question (EN)"
                      className="input-field !py-1.5 text-[11.5px]"
                    />
                    <input
                      dir="rtl"
                      value={entry.question.ar ?? ''}
                      onChange={(event) =>
                        update(entry.id, { question: { ...entry.question, ar: event.target.value } })
                      }
                      placeholder="السؤال"
                      className="input-field !py-1.5 text-[11.5px]"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <textarea
                      rows={2}
                      value={entry.answer.en}
                      onChange={(event) =>
                        update(entry.id, { answer: { ...entry.answer, en: event.target.value } })
                      }
                      placeholder="Answer (EN)"
                      className="input-field resize-none !py-1.5 text-[11.5px]"
                    />
                    <textarea
                      rows={2}
                      dir="rtl"
                      value={entry.answer.ar ?? ''}
                      onChange={(event) =>
                        update(entry.id, { answer: { ...entry.answer, ar: event.target.value } })
                      }
                      placeholder="الإجابة"
                      className="input-field resize-none !py-1.5 text-[11.5px]"
                    />
                  </div>
                </li>
              ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}
