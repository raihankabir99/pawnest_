import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  History,
  List,
  Loader2,
  PenLine,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { formatDate } from '../../lib/format';
import { localizeError } from './adminMessages';
import { recordActivity } from '../../lib/activityLog';
import {
  LEGAL_LABELS,
  LEGAL_ROUTES,
  LEGAL_SLUGS,
  missingClientFields,
  validateForPublish,
  type LegalPolicyRecord,
  type LegalPolicyRevision,
  type LegalSlug,
} from '../../lib/legalPolicies.mjs';
import {
  publishLegalPolicy,
  pullPolicyRevisions,
  restoreLegalRevision,
  saveLegalDraft,
  useAdminLegalPolicies,
  useLegalRevisions,
} from '../../lib/legalStore';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';
import LegalContentView from '../legal/LegalContentView';
import { Panel, Pill } from './ui';

type EditorMode = 'edit' | 'preview' | 'history';

interface Props {
  actorLabel?: string;
}

const FIELD_LABELS: Record<string, { en: string; ar: string }> = {
  title_en: { en: 'English title', ar: 'العنوان بالإنجليزية' },
  title_ar: { en: 'Arabic title', ar: 'العنوان بالعربية' },
  content_en: { en: 'English content', ar: 'المحتوى بالإنجليزية' },
  content_ar: { en: 'Arabic content', ar: 'المحتوى بالعربية' },
};

export default function LegalPoliciesPanel({ actorLabel = 'Store Owner' }: Props) {
  const { lang, L } = useLocale();
  // The stored audit label stays in English; only its display is localized.
  const actorDisplay = (value: string | undefined): string =>
    !value ? '—' : value === 'Store Owner' ? L({ en: 'Store Owner', ar: 'مالك المتجر' }) : value;
  const policies = useAdminLegalPolicies();
  const allRevisions = useLegalRevisions();

  const [selectedSlug, setSelectedSlug] = useState<LegalSlug>('privacy');
  const [mode, setMode] = useState<EditorMode>('edit');
  const [previewLang, setPreviewLang] = useState<'en' | 'ar'>('en');
  const [draft, setDraft] = useState<LegalPolicyRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [expandedRevisionId, setExpandedRevisionId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  const enRef = useRef<HTMLTextAreaElement>(null);
  const arRef = useRef<HTMLTextAreaElement>(null);

  const orderedPolicies = useMemo(
    () =>
      LEGAL_SLUGS.map((slug) => policies.find((item) => item.slug === slug)).filter(
        (item): item is LegalPolicyRecord => Boolean(item),
      ),
    [policies],
  );

  const selectedStored = useMemo(
    () => orderedPolicies.find((item) => item.slug === selectedSlug) ?? orderedPolicies[0] ?? null,
    [orderedPolicies, selectedSlug],
  );

  useEffect(() => {
    if (selectedStored) {
      setDraft(selectedStored);
      setNotice('');
      setError('');
      setExpandedRevisionId(null);
      void pullPolicyRevisions(selectedStored.id, selectedStored.slug);
    }
  }, [selectedStored?.id, selectedStored?.updatedAt]);

  const activePolicy = draft ?? selectedStored;
  const check = useMemo(() => validateForPublish(activePolicy), [activePolicy]);
  const revisions = useMemo(
    () =>
      activePolicy
        ? allRevisions
            .filter((rev) => rev.policyId === activePolicy.id)
            .sort((a, b) => b.version - a.version)
        : [],
    [allRevisions, activePolicy],
  );

  const hasAnyPending = useMemo(
    () => orderedPolicies.some((item) => item.status !== 'published' || !validateForPublish(item).ok),
    [orderedPolicies],
  );

  const insertSnippet = (target: 'en' | 'ar', snippet: string) => {
    const ref = target === 'en' ? enRef.current : arRef.current;
    if (!draft) return;
    const current = draft.content[target];
    if (!ref) {
      setDraft({ ...draft, content: { ...draft.content, [target]: `${current}${current ? '\n' : ''}${snippet}` } });
      return;
    }
    const start = ref.selectionStart ?? current.length;
    const end = ref.selectionEnd ?? current.length;
    const nextText = `${current.slice(0, start)}${snippet}${current.slice(end)}`;
    setDraft({ ...draft, content: { ...draft.content, [target]: nextText } });
    requestAnimationFrame(() => {
      ref.focus();
      const caret = start + snippet.length;
      ref.setSelectionRange(caret, caret);
    });
  };

  const handleSaveDraft = async () => {
    if (!activePolicy) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await saveLegalDraft(activePolicy, actorLabel);
      void recordActivity({
        action: 'legal.draft_saved',
        targetType: 'legal_policy',
        targetId: activePolicy.slug,
        detail: `Saved draft for ${activePolicy.slug}`,
      });
      setNotice(
        result.synced
          ? L({ en: 'Draft saved and synced to Supabase.', ar: 'تم حفظ المسودة ومزامنتها مع Supabase.' })
          : L({
              en: `Draft saved locally (not exposed publicly). ${result.error ?? ''}`.trim(),
              ar: `تم حفظ المسودة محليًا فقط (غير ظاهرة للعملاء). ${result.error ? localizeError(result.error, { en: 'Not synced to Supabase.', ar: 'لم تتم المزامنة مع Supabase.' }, L) : ''}`.trim(),
            }),
      );
    } finally {
      setSaving(false);
    }
  };

  const requestPublish = () => {
    if (!activePolicy) return;
    const latestCheck = validateForPublish(activePolicy);
    if (!latestCheck.ok) {
      setError(
        latestCheck.placeholders.length > 0
          ? L({
              en: `Cannot publish yet: resolve ${latestCheck.placeholders.length} demo placeholder(s) first.`,
              ar: `لا يمكن النشر بعد: يجب استبدال ${latestCheck.placeholders.length} نصًا تجريبيًا أولًا.`,
            })
          : L({
              en: 'Cannot publish yet: English and Arabic titles and content are all required.',
              ar: 'لا يمكن النشر بعد: العنوان والمحتوى باللغتين العربية والإنجليزية مطلوبان.',
            }),
      );
      return;
    }

    setDialog({
      title: {
        en: 'Publish legal policy publicly?',
        ar: 'نشر السياسة القانونية للعملاء؟',
      },
      body: {
        en: 'This replaces the live public policy and creates an immutable version snapshot in history. Ensure the wording has been confirmed with the owner and reviewed by a qualified Saudi legal specialist.',
        ar: 'سيؤدي ذلك إلى تحديث الصفحة المنشورة للعملاء وحفظ نسخة جديدة في سجل الإصدارات. تأكد من اعتماد المحتوى ومراجعته قانونيًا قبل النشر.',
      },
      confirm: { en: 'Publish Changes', ar: 'نشر التغييرات' },
      onConfirm: () => {
        void (async () => {
          setSaving(true);
          setError('');
          setNotice('');
          try {
            const result = await publishLegalPolicy(activePolicy, actorLabel);
            if (!result.ok) {
              setError(
                localizeError(result.error, { en: 'Publish failed.', ar: 'تعذر النشر.' }, L),
              );
              return;
            }
            if (result.policy) setDraft(result.policy);
            void recordActivity({
              action: 'legal.published',
              targetType: 'legal_policy',
              targetId: activePolicy.slug,
              detail: `Published v${result.policy?.publishedVersion ?? activePolicy.publishedVersion + 1}`,
            });
            setNotice(
              result.synced
                ? L({
                    en: `Published version ${result.policy?.publishedVersion ?? ''} to Supabase.`,
                    ar: `تم نشر الإصدار ${result.policy?.publishedVersion ?? ''} على Supabase.`,
                  })
                : L({
                    en: `Published locally as version ${result.policy?.publishedVersion ?? ''} (demo preview).`,
                    ar: `تم النشر محليًا بالإصدار ${result.policy?.publishedVersion ?? ''} (معاينة تجريبية).`,
                  }),
            );
          } finally {
            setSaving(false);
          }
        })();
      },
    });
  };

  const requestRestore = (revision: LegalPolicyRevision) => {
    if (!activePolicy) return;
    setDialog({
      title: {
        en: `Restore version ${revision.version}?`,
        ar: `استعادة الإصدار ${revision.version}؟`,
      },
      body: {
        en: 'Restoring creates a NEW version snapshot and keeps every previous revision intact in history.',
        ar: 'تؤدي الاستعادة إلى إنشاء إصدار جديد مع الاحتفاظ بجميع الإصدارات السابقة دون حذف أو تعديل.',
      },
      confirm: { en: 'Restore Version', ar: 'استعادة الإصدار' },
      onConfirm: () => {
        void (async () => {
          setSaving(true);
          setError('');
          setNotice('');
          try {
            const result = await restoreLegalRevision(activePolicy, revision, actorLabel);
            if (!result.ok) {
              setError(
                localizeError(result.error, { en: 'Restore failed.', ar: 'تعذرت الاستعادة.' }, L),
              );
              return;
            }
            if (result.policy) setDraft(result.policy);
            void recordActivity({
              action: 'legal.restored',
              targetType: 'legal_policy',
              targetId: activePolicy.slug,
              detail: `Restored from v${revision.version} as v${result.policy?.publishedVersion ?? ''}`,
            });
            setNotice(
              L({
                en: `Restored content from v${revision.version} as new version v${result.policy?.publishedVersion ?? ''}.`,
                ar: `تمت استعادة محتوى الإصدار v${revision.version} كإصدار جديد v${result.policy?.publishedVersion ?? ''}.`,
              }),
            );
          } finally {
            setSaving(false);
          }
        })();
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Persistent DEMO warning */}
      <div
        role="alert"
        className="flex items-start gap-3 rounded-2xl border border-gold/50 bg-sand/75 p-4 text-[12px] leading-relaxed text-ink"
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-gold-ink" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-bold tracking-wide text-emerald">
            {L({
              en: 'DEMO CONTENT — CLIENT INFORMATION PENDING',
              ar: 'محتوى تجريبي — بيانات العميل قيد الانتظار',
            })}
          </p>
          <p className="text-stone">
            {L({
              en: 'All demo policies stay in Draft status and are never exposed publicly. Replace every [PLACEHOLDER] with verified PawNest details before publishing. Publishing is locked until all required English & Arabic fields are complete and placeholders are removed.',
              ar: 'تبقى جميع المسودات التجريبية مخفية عن العملاء. يجب استبدال كل نص تجريبي بين أقواس [ ] ببيانات PawNest المؤكدة قبل النشر. يظل زر النشر مقفلًا حتى تكتمل اللغتان وتُزال جميع النصوص المؤقتة.',
            })}
          </p>
        </div>
      </div>

      {hasAnyPending && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone">
          <Pill tone="gold">
            {L({
              en: `${orderedPolicies.filter((p) => p.status !== 'published').length} of ${orderedPolicies.length} in Draft`,
              ar: `${orderedPolicies.filter((p) => p.status !== 'published').length} من ${orderedPolicies.length} مسودة`,
            })}
          </Pill>
          <span>
            {L({
              en: 'Owner-only publishing & revision restore (enforced by Supabase RLS).',
              ar: 'النشر واستعادة الإصدارات حصريان للمالك (محمي بسياسات Supabase RLS).',
            })}
          </span>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[310px_1fr]">
        {/* Policy list */}
        <Panel
          title={L({ en: 'Legal Policies', ar: 'السياسات القانونية' })}
          description={L({ en: 'Select a policy to edit, preview, or review history.', ar: 'اختر سياسة للتعديل أو المعاينة أو مراجعة السجل.' })}
        >
          <ul className="space-y-2">
            {orderedPolicies.map((policy) => {
              const selected = policy.slug === selectedSlug;
              const stats = missingClientFields(policy);
              const hasEn = Boolean(policy.content.en.trim());
              const hasAr = Boolean(policy.content.ar.trim());
              return (
                <li key={policy.slug}>
                  <button
                    type="button"
                    onClick={() => setSelectedSlug(policy.slug)}
                    className={`w-full rounded-2xl border p-3 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                      selected
                        ? 'border-emerald bg-emerald text-ivory shadow-sm'
                        : 'border-hairline bg-ivory/60 text-ink hover:border-emerald/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[12.5px] font-bold leading-snug">
                        {L(LEGAL_LABELS[policy.slug])}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                          policy.status === 'published'
                            ? selected
                              ? 'bg-gold/30 text-ivory'
                              : 'bg-emerald/15 text-emerald'
                            : selected
                              ? 'bg-ivory/15 text-ivory'
                              : 'bg-sand text-gold-ink'
                        }`}
                      >
                        {policy.status === 'published'
                          ? `v${policy.publishedVersion}`
                          : L({ en: 'Draft', ar: 'مسودة' })}
                      </span>
                    </div>

                    <div className={`mt-2 flex flex-wrap items-center gap-1.5 text-[10px] ${selected ? 'text-ivory/80' : 'text-stone'}`}>
                      <span>{hasEn ? 'EN ✓' : 'EN —'}</span>
                      <span>·</span>
                      <span>{hasAr ? 'AR ✓' : 'AR —'}</span>
                      <span>·</span>
                      <span>{formatDate(policy.updatedAt)}</span>
                    </div>

                    {(stats.missingFields.length > 0 || stats.placeholders.length > 0) && (
                      <p
                        className={`mt-1.5 flex items-center gap-1 text-[10px] font-medium ${
                          selected ? 'text-gold-soft' : 'text-terracotta'
                        }`}
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {L({
                          en: `${stats.placeholders.length} placeholder(s), ${stats.missingFields.length} missing field(s)`,
                          ar: `${stats.placeholders.length} نص مؤقت، ${stats.missingFields.length} حقل ناقص`,
                        })}
                      </p>
                    )}

                    <p className={`mt-1 truncate text-[9.5px] ${selected ? 'text-ivory/65' : 'text-stone/80'}`}>
                      {L({ en: 'By:', ar: 'بواسطة:' })} {policy.updatedByLabel || '—'} · {LEGAL_ROUTES[policy.slug]}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        {/* Active editor / preview / revision history */}
        {activePolicy && (
          <Panel
            title={L(LEGAL_LABELS[activePolicy.slug])}
            description={`${LEGAL_ROUTES[activePolicy.slug]} · ${
              activePolicy.status === 'published'
                ? L({ en: `Published v${activePolicy.publishedVersion}`, ar: `منشور v${activePolicy.publishedVersion}` })
                : L({ en: 'Draft (Hidden from public)', ar: 'مسودة (مخفية عن العملاء)' })
            }`}
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                    mode === 'edit' ? 'bg-emerald text-ivory' : 'border border-hairline text-stone hover:text-emerald'
                  }`}
                >
                  <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                  {L({ en: 'Edit', ar: 'تحرير' })}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('preview')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                    mode === 'preview' ? 'bg-emerald text-ivory' : 'border border-hairline text-stone hover:text-emerald'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  {L({ en: 'Preview', ar: 'معاينة' })}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('history')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                    mode === 'history' ? 'bg-emerald text-ivory' : 'border border-hairline text-stone hover:text-emerald'
                  }`}
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  {L({ en: `History (${revisions.length})`, ar: `السجل (${revisions.length})` })}
                </button>
              </div>
            }
          >
            {/* Status banners */}
            {notice && (
              <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald/25 bg-emerald-mist/50 px-3.5 py-2.5 text-[11.5px] font-medium text-emerald">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}
            {error && (
              <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-terracotta/30 bg-terracotta/10 px-3.5 py-2.5 text-[11.5px] font-medium text-terracotta">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {/* Missing info & placeholder guard */}
            {!check.ok && (
              <div className="mb-4 rounded-2xl border border-terracotta/25 bg-sand/45 p-3.5 text-[11px] leading-relaxed">
                <p className="font-bold text-terracotta">
                  {L({
                    en: 'Publish blocked — DEMO CONTENT / missing client information:',
                    ar: 'النشر متوقف — محتوى تجريبي أو بيانات ناقصة:',
                  })}
                </p>
                {check.missingFields.length > 0 && (
                  <p className="mt-1 text-ink">
                    {L({ en: 'Missing fields:', ar: 'حقول مطلوبة ناقصة:' })}{' '}
                    {check.missingFields.map((key) => L(FIELD_LABELS[key] ?? { en: key, ar: key })).join(' · ')}
                  </p>
                )}
                {check.placeholders.length > 0 && (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {check.placeholders.map((token) => (
                      <li
                        key={token}
                        className="rounded-full border border-terracotta/30 bg-white px-2.5 py-0.5 font-mono text-[10px] text-terracotta"
                      >
                        {token}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {mode === 'edit' && draft && (
              <div className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label htmlFor="legal-title-en" className="block text-[11px] font-semibold text-ink">
                      {L({ en: 'English Title', ar: 'العنوان بالإنجليزية' })}
                    </label>
                    <input
                      id="legal-title-en"
                      type="text"
                      dir="ltr"
                      value={draft.title.en}
                      onChange={(e) => setDraft({ ...draft, title: { ...draft.title, en: e.target.value } })}
                      className="mt-1.5 w-full rounded-xl border border-hairline bg-white px-3.5 py-2.5 text-[13px] text-ink focus:border-emerald focus:outline-none focus:ring-2 focus:ring-emerald/15"
                    />
                  </div>
                  <div>
                    <label htmlFor="legal-title-ar" className="block text-[11px] font-semibold text-ink">
                      {L({ en: 'Arabic Title', ar: 'العنوان بالعربية' })}
                    </label>
                    <input
                      id="legal-title-ar"
                      type="text"
                      dir="rtl"
                      value={draft.title.ar}
                      onChange={(e) => setDraft({ ...draft, title: { ...draft.title, ar: e.target.value } })}
                      className="mt-1.5 w-full rounded-xl border border-hairline bg-white px-3.5 py-2.5 text-[13px] text-ink focus:border-emerald focus:outline-none focus:ring-2 focus:ring-emerald/15"
                    />
                  </div>
                </div>

                {/* English editor */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="legal-content-en" className="text-[11px] font-semibold text-ink">
                      {L({ en: 'English Content (LTR · safe Markdown)', ar: 'المحتوى الإنجليزي (LTR · Markdown آمن)' })}
                    </label>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => insertSnippet('en', '\n## Section Heading\n')} className="rounded-lg border border-hairline px-2 py-0.5 text-[10px] font-semibold text-stone hover:text-emerald">H2</button>
                      <button type="button" onClick={() => insertSnippet('en', '\n### Subheading\n')} className="rounded-lg border border-hairline px-2 py-0.5 text-[10px] font-semibold text-stone hover:text-emerald">H3</button>
                      <button type="button" onClick={() => insertSnippet('en', '\n- Bullet point\n')} className="inline-flex items-center gap-1 rounded-lg border border-hairline px-2 py-0.5 text-[10px] font-semibold text-stone hover:text-emerald">
                        <List className="h-3 w-3" aria-hidden="true" />
                        {L({ en: 'List', ar: 'قائمة' })}
                      </button>
                    </div>
                  </div>
                  <textarea
                    ref={enRef}
                    id="legal-content-en"
                    dir="ltr"
                    rows={10}
                    value={draft.content.en}
                    onChange={(e) => setDraft({ ...draft, content: { ...draft.content, en: e.target.value } })}
                    className="mt-1.5 w-full rounded-2xl border border-hairline bg-white p-3.5 font-mono text-[12px] leading-relaxed text-ink focus:border-emerald focus:outline-none focus:ring-2 focus:ring-emerald/15"
                  />
                </div>

                {/* Arabic editor */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="legal-content-ar" className="text-[11px] font-semibold text-ink">
                      {L({ en: 'Arabic Content (RTL · safe Markdown)', ar: 'المحتوى العربي (RTL · Markdown آمن)' })}
                    </label>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => insertSnippet('ar', '\n## عنوان القسم\n')} className="rounded-lg border border-hairline px-2 py-0.5 text-[10px] font-semibold text-stone hover:text-emerald">H2</button>
                      <button type="button" onClick={() => insertSnippet('ar', '\n### عنوان فرعي\n')} className="rounded-lg border border-hairline px-2 py-0.5 text-[10px] font-semibold text-stone hover:text-emerald">H3</button>
                      <button type="button" onClick={() => insertSnippet('ar', '\n- عنصر قائمة\n')} className="inline-flex items-center gap-1 rounded-lg border border-hairline px-2 py-0.5 text-[10px] font-semibold text-stone hover:text-emerald">
                        <List className="h-3 w-3" aria-hidden="true" />
                        {L({ en: 'List', ar: 'قائمة' })}
                      </button>
                    </div>
                  </div>
                  <textarea
                    ref={arRef}
                    id="legal-content-ar"
                    dir="rtl"
                    rows={10}
                    value={draft.content.ar}
                    onChange={(e) => setDraft({ ...draft, content: { ...draft.content, ar: e.target.value } })}
                    className="mt-1.5 w-full rounded-2xl border border-hairline bg-white p-3.5 text-[13px] leading-relaxed text-ink focus:border-emerald focus:outline-none focus:ring-2 focus:ring-emerald/15"
                  />
                </div>

                {/* Metadata + actions */}
                <div className="flex flex-col gap-3 border-t border-hairline pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] text-stone">
                    {L({ en: 'Last updated:', ar: 'آخر تحديث:' })} {formatDate(activePolicy.updatedAt)} ·{' '}
                    {activePolicy.updatedByLabel || '—'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveDraft()}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-hairline bg-white px-4 py-2 text-[11.5px] font-semibold text-emerald transition hover:border-emerald/40 disabled:opacity-50"
                    >
                      {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                      {L({ en: 'Save Draft', ar: 'حفظ المسودة' })}
                    </button>
                    <button
                      type="button"
                      disabled={saving || !check.ok}
                      title={!check.ok ? L({ en: 'Complete EN/AR content and remove all placeholders first', ar: 'أكمل اللغتين وأزل النصوص المؤقتة أولًا' }) : undefined}
                      onClick={requestPublish}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-emerald px-5 py-2 text-[11.5px] font-semibold text-ivory transition hover:bg-emerald-deep disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      {L({ en: 'Publish Changes', ar: 'نشر التغييرات' })}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mode === 'preview' && activePolicy && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gold/40 bg-sand/70 px-4 py-2.5 text-[11.5px]">
                  <span className="font-semibold text-emerald">
                    {activePolicy.status === 'published' && check.ok
                      ? L({ en: 'Preview of verified policy', ar: 'معاينة السياسة المعتمدة' })
                      : L({ en: 'DEMO PREVIEW — NOT VISIBLE TO CUSTOMERS', ar: 'معاينة تجريبية — غير مرئية للعملاء' })}
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewLang('en')}
                      className={`rounded-full px-3 py-1 text-[10.5px] font-semibold ${previewLang === 'en' ? 'bg-emerald text-ivory' : 'bg-white text-stone'}`}
                    >
                      English (LTR)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewLang('ar')}
                      className={`rounded-full px-3 py-1 text-[10.5px] font-semibold ${previewLang === 'ar' ? 'bg-emerald text-ivory' : 'bg-white text-stone'}`}
                    >
                      العربية (RTL)
                    </button>
                  </div>
                </div>

                <div
                  dir={previewLang === 'ar' ? 'rtl' : 'ltr'}
                  lang={previewLang}
                  className="rounded-2xl border border-hairline bg-ivory/60 p-6 sm:p-8"
                >
                  <h2 className="text-[24px] font-bold text-emerald">
                    {previewLang === 'ar' ? activePolicy.title.ar : activePolicy.title.en}
                  </h2>
                  <div className="mt-5">
                    <LegalContentView
                      content={previewLang === 'ar' ? activePolicy.content.ar : activePolicy.content.en}
                      dir={previewLang === 'ar' ? 'rtl' : 'ltr'}
                    />
                  </div>
                </div>
              </div>
            )}

            {mode === 'history' && (
              <div className="space-y-3">
                {revisions.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-hairline bg-ivory/50 p-8 text-center text-[12.5px] text-stone">
                    <FileText className="mx-auto h-7 w-7 text-gold-ink/70" aria-hidden="true" />
                    <p className="mt-2 font-semibold text-ink">
                      {L({ en: 'No published versions yet', ar: 'لا توجد إصدارات منشورة بعد' })}
                    </p>
                    <p className="mt-1">
                      {L({
                        en: 'Every published or restored version is permanently saved here.',
                        ar: 'سيتم حفظ كل نسخة منشورة أو مستعادة هنا بشكل دائم.',
                      })}
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {revisions.map((rev) => {
                      const expanded = expandedRevisionId === rev.id;
                      const isCurrent = rev.version === activePolicy.publishedVersion && activePolicy.status === 'published';
                      return (
                        <li key={rev.id} className="rounded-2xl border border-hairline bg-ivory/50 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-emerald px-2.5 py-0.5 text-[10.5px] font-bold text-ivory">
                                v{rev.version}
                              </span>
                              <Pill tone={rev.action === 'restored' ? 'gold' : 'emerald'}>
                                {rev.action === 'restored'
                                  ? L({ en: 'Restored', ar: 'استعادة' })
                                  : L({ en: 'Published', ar: 'نشر' })}
                              </Pill>
                              {isCurrent && (
                                <Pill tone="emerald">{L({ en: 'Current', ar: 'الحالي' })}</Pill>
                              )}
                              <span className="text-[11px] text-stone">
                                {formatDate(rev.createdAt)} · {actorDisplay(rev.actorLabel)}
                              </span>
                            </div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedRevisionId(expanded ? null : rev.id)}
                                className="rounded-full border border-hairline bg-white px-3 py-1 text-[10.5px] font-semibold text-emerald"
                              >
                                {expanded ? L({ en: 'Hide', ar: 'إخفاء' }) : L({ en: 'Inspect', ar: 'معاينة' })}
                              </button>
                              {!isCurrent && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => requestRestore(rev)}
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald px-3 py-1 text-[10.5px] font-semibold text-ivory hover:bg-emerald-deep disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                  {L({ en: 'Restore', ar: 'استعادة' })}
                                </button>
                              )}
                            </div>
                          </div>

                          {expanded && (
                            <div className="mt-4 grid gap-4 border-t border-hairline pt-4 md:grid-cols-2">
                              <div dir="ltr" className="rounded-xl border border-hairline bg-white p-3.5 text-[11.5px]">
                                <p className="font-bold text-emerald">{rev.title.en}</p>
                                <pre className="mt-2 whitespace-pre-wrap font-sans text-stone">{rev.content.en}</pre>
                              </div>
                              <div dir="rtl" className="rounded-xl border border-hairline bg-white p-3.5 text-[11.5px]">
                                <p className="font-bold text-emerald">{rev.title.ar}</p>
                                <pre className="mt-2 whitespace-pre-wrap font-sans text-stone">{rev.content.ar}</pre>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </Panel>
        )}
      </div>

      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
