import { useMemo, useState } from 'react';
import {
  Bot as BotIcon,
  CheckCircle2,
  Download,
  Inbox,
  MessagesSquare,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BOT_CATEGORIES,
  addBotEntry,
  botStats,
  botTokens,
  clearBotConversations,
  clearBotMisses,
  deleteBotConversation,
  deleteBotEntry,
  matchKnowledge,
  resetBotData,
  resolveBotMiss,
  setConversationResolved,
  toggleBotEntry,
  topUnanswered,
  updateBotEntry,
  updateBotSettings,
  useBotState,
  type BotCategory,
  type BotEntry,
  type BotSettings,
} from '../../lib/botStore';
import { syncConversationStatus, useBotCloudStatus } from '../../lib/cloud';
import { answerFromCatalog } from '../../lib/catalogAnswers';
import { downloadFile, toCsv } from '../../lib/export';
import { formatDate } from '../../lib/format';
import { useLocale } from '../../context/LocaleContext';
import { EMPTY_BOT_FORM, type BotForm } from './botForm';
import { EmptyState, Field, Modal, Panel, Pill, SearchInput, Segmented, StatTile } from './ui';
import { timeAgo } from './constants';
import AutomationView from './Automation';
import { localizeError } from './adminMessages';

type BotTab = 'knowledge' | 'conversations' | 'unanswered' | 'automation' | 'settings';

/** A first guess at the right shelf for a question the bot could not answer. */
function guessCategory(query: string, path: string): BotCategory {
  const text = `${query} ${path}`.toLowerCase();
  if (/deliver|order|payment|price|cost|stock|cart|bag|checkout|refund/.test(text)) return 'Orders';
  if (/visit|showroom|hours|open|location|address|appointment|book|direction/.test(text))
    return 'Visits';
  if (/cage|habitat|aviary|size|perch|tower/.test(text)) return 'Habitats';
  if (/feed|food|diet|nutrition|groom|health|vet|nail|feather|beak/.test(text)) return 'Care';
  if (/bird|parrot|macaw|grey|cockatiel|conure|cockatoo|amazon|eclectus|senegal/.test(text))
    return 'Birds';
  return 'General';
}

function keywordsFrom(query: string): string {
  return botTokens(query).slice(0, 8).join(', ');
}

export default function BotView() {
  const { L, lang } = useLocale();
  const bot = useBotState();
  const cloudStatus = useBotCloudStatus();
  const stats = useMemo(() => botStats(bot), [bot]);
  const [tab, setTab] = useState<BotTab>('knowledge');
  const [query, setQuery] = useState('');
  const [entryModal, setEntryModal] = useState(false);
  const [editing, setEditing] = useState<BotEntry | null>(null);
  const [form, setForm] = useState<BotForm>(EMPTY_BOT_FORM);
  const [selectedId, setSelectedId] = useState<string | null>(bot.conversations[0]?.id ?? null);
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [settingsForm, setSettingsForm] = useState<BotSettings>(bot.settings);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [testInput, setTestInput] = useState('');
  const [testResult, setTestResult] = useState<{
    answer: string;
    sourceKind: 'catalogue' | 'matched' | 'fallback';
    sourceValue?: string;
  } | null>(null);
  const [convertingMiss, setConvertingMiss] = useState<string | null>(null);

  const unanswered = useMemo(() => topUnanswered(bot), [bot]);

  const selected =
    bot.conversations.find((conversation) => conversation.id === selectedId) ?? bot.conversations[0] ?? null;

  const filteredKnowledge = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return bot.knowledge;
    return bot.knowledge.filter((entry) =>
      [entry.question, entry.answer, entry.category, ...entry.keywords]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [bot.knowledge, query]);

  const filteredConversations = useMemo(() => {
    const needle = transcriptQuery.trim().toLowerCase();
    const sorted = bot.conversations.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (!needle) return sorted;
    return sorted.filter((conversation) =>
      conversation.messages.some((message) => message.text.toLowerCase().includes(needle)),
    );
  }, [bot.conversations, transcriptQuery]);

  const openCreate = () => {
    setEditing(null);
    setConvertingMiss(null);
    setForm(EMPTY_BOT_FORM);
    setEntryModal(true);
  };

  /** Turn a logged miss into an answer, with the question already filled in. */
  const openFromMiss = (query: string, path: string, key: string) => {
    setEditing(null);
    setConvertingMiss(key);
    setForm({
      question: query,
      answer: '',
      keywords: keywordsFrom(query),
      category: guessCategory(query, path),
    });
    setEntryModal(true);
  };

  const openEdit = (entry: BotEntry) => {
    setEditing(entry);
    setForm({
      question: entry.question,
      answer: entry.answer,
      keywords: entry.keywords.join(', '),
      category: entry.category,
    });
    setEntryModal(true);
  };

  const saveEntry = () => {
    if (!form.question.trim() || !form.answer.trim()) return;
    const keywords = form.keywords
      .split(',')
      .map((keyword) => keyword.trim())
      .filter(Boolean);
    if (editing) {
      updateBotEntry(editing.id, { ...form, keywords });
    } else {
      addBotEntry({ ...form, keywords });
    }
    // The question is answered now, so it leaves the unanswered list.
    if (convertingMiss) resolveBotMiss(convertingMiss);
    setConvertingMiss(null);
    setEntryModal(false);
  };

  const saveSettings = () => {
    updateBotSettings({
      ...settingsForm,
      name: settingsForm.name.trim() || 'Aseel',
      quickReplies: settingsForm.quickReplies.map((reply) => reply.trim()).filter(Boolean),
    });
    setSettingsSaved(true);
    window.setTimeout(() => setSettingsSaved(false), 2200);
  };

  const runTest = () => {
    const text = testInput.trim();
    if (!text) return;
    // Same order as the live chat: catalogue first, then the knowledge base.
    const catalog = answerFromCatalog(text);
    const entry = catalog ? null : matchKnowledge(text, bot.knowledge);
    setTestResult({
      answer: catalog ? catalog.text : entry ? entry.answer : bot.settings.fallback,
      sourceKind: catalog ? 'catalogue' : entry ? 'matched' : 'fallback',
      sourceValue: catalog ? catalog.subjectKind : entry ? entry.question : undefined,
    });
  };

  const exportConversations = () => {
    const rows = bot.conversations.flatMap((conversation) =>
      conversation.messages.map((message) => ({
        conversation: conversation.id,
        started: conversation.startedAt,
        role: message.role,
        message: message.text,
        matched: message.entryId ?? '',
        needsHuman: conversation.needsHuman ? 'yes' : 'no',
        resolved: conversation.resolved ? 'yes' : 'no',
      })),
    );
    if (rows.length === 0) return;
    downloadFile(`pawnest-aseel-transcripts-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows));
  };

  const categoryLabel = (category: BotCategory): string => {
    switch (category) {
      case 'Birds':
        return L({ en: 'Birds', ar: 'الطيور' });
      case 'Habitats':
        return L({ en: 'Habitats', ar: 'البيئات والأقفاص' });
      case 'Orders':
        return L({ en: 'Orders', ar: 'الطلبات' });
      case 'Visits':
        return L({ en: 'Visits', ar: 'الزيارات' });
      case 'Care':
        return L({ en: 'Care', ar: 'العناية' });
      default:
        return L({ en: 'General', ar: 'عام' });
    }
  };

  const testSourceLabel = (result: NonNullable<typeof testResult>): string =>
    result.sourceKind === 'catalogue'
      ? `${L({ en: 'Catalogue data', ar: 'بيانات الكتالوج' })} · ${result.sourceValue ?? ''}`
      : result.sourceKind === 'matched'
        ? `${L({ en: 'Matched', ar: 'مطابقة' })} · ${result.sourceValue ?? ''}`
        : L({ en: 'Fallback reply', ar: 'رد احتياطي' });

  const messageCountText = (count: number): string =>
    lang === 'ar' ? `عدد الرسائل: ${count}` : `${count} messages`;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label={L({ en: 'Conversations', ar: 'المحادثات' })}
          value={stats.conversations}
          hint={L({ en: `${stats.messages} messages stored`, ar: `الرسائل المحفوظة: ${stats.messages}` })}
          icon={MessagesSquare}
          tone="emerald"
        />
        <StatTile
          label={L({ en: 'Answer rate', ar: 'نسبة الردود' })}
          value={`${stats.answerRate}%`}
          hint={L({
            en: 'Conversations matched to the knowledge base',
            ar: 'المحادثات المطابقة لقاعدة المعرفة',
          })}
          icon={CheckCircle2}
          tone="gold"
        />
        <StatTile
          label={L({ en: 'Needs a human', ar: 'تحتاج إلى موظف' })}
          value={stats.unresolved}
          hint={L({ en: `${stats.resolved} marked resolved`, ar: `المحسومة: ${stats.resolved}` })}
          icon={BotIcon}
          tone="terracotta"
        />
        <StatTile
          label={L({ en: 'Knowledge entries', ar: 'مدخلات قاعدة المعرفة' })}
          value={bot.knowledge.length}
          hint={L({
            en: `${bot.knowledge.filter((entry) => !entry.enabled).length} paused`,
            ar: `المتوقفة مؤقتًا: ${bot.knowledge.filter((entry) => !entry.enabled).length}`,
          })}
          icon={Sparkles}
          tone="sand"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { id: 'knowledge', label: L({ en: 'Knowledge base', ar: 'قاعدة المعرفة' }), count: bot.knowledge.length },
            { id: 'conversations', label: L({ en: 'Conversations', ar: 'المحادثات' }), count: bot.conversations.length },
            { id: 'unanswered', label: L({ en: 'Top unanswered', ar: 'أكثر الأسئلة دون رد' }), count: unanswered.length },
            { id: 'automation', label: L({ en: 'AI & automation', ar: 'الذكاء الاصطناعي والأتمتة' }) },
            { id: 'settings', label: L({ en: 'Bot settings', ar: 'إعدادات البوت' }) },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] ${
              bot.settings.enabled ? 'bg-emerald-mist text-emerald' : 'bg-terracotta/10 text-terracotta'
            }`}
          >
            <Power className="h-3 w-3" aria-hidden="true" />
            {bot.settings.enabled
              ? L({ en: 'Live on storefront', ar: 'ظاهر في المتجر' })
              : L({ en: 'Hidden from storefront', ar: 'مخفي عن المتجر' })}
          </span>
          {tab === 'knowledge' && (
            <button type="button" onClick={openCreate} className="btn-primary px-4 py-2 text-[11px]">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> {L({ en: 'Add answer', ar: 'إضافة رد' })}
            </button>
          )}
          {tab === 'conversations' && (
            <button type="button" onClick={exportConversations} className="btn-outline px-3 py-1.5 text-[10.5px]">
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> {L({ en: 'Export CSV', ar: 'تصدير CSV' })}
            </button>
          )}
        </div>
      </div>

      {cloudStatus && !cloudStatus.ok && (
        <p
          role="status"
          className="rounded-xl border border-terracotta/30 bg-terracotta/5 px-4 py-2.5 text-[11px] text-terracotta"
        >
          {localizeError(
            cloudStatus.message,
            { en: 'Could not sync the knowledge base with Supabase.', ar: 'تعذّر تزامن قاعدة المعرفة مع Supabase.' },
            L,
          )}
        </p>
      )}

      {tab === 'knowledge' && (
        <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
          <Panel
            title={L({ en: 'What Aseel can answer', ar: 'ما يستطيع أصيل الإجابة عنه' })}
            description={L({
              en: "Each entry is matched by keywords against the visitor's question.",
              ar: 'تتم مطابقة كل مدخل بالكلمات المفتاحية مع سؤال الزائر.',
            })}
            action={
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder={L({ en: 'Search answers…', ar: 'ابحث في الردود…' })}
              />
            }
          >
            {filteredKnowledge.length === 0 ? (
              <EmptyState
                icon={Search}
                title={L({ en: 'No answers match', ar: 'لا توجد ردود مطابقة' })}
                body={L({
                  en: 'Try another phrase, or add a new answer for this question.',
                  ar: 'جرّب عبارة أخرى، أو أضف ردًا جديدًا لهذا السؤال.',
                })}
                action={
                  <button type="button" onClick={openCreate} className="btn-outline mt-2 px-4 py-2 text-[11px]">
                    {L({ en: 'Add answer', ar: 'إضافة رد' })}
                  </button>
                }
              />
            ) : (
              <ul className="divide-y divide-hairline">
                {filteredKnowledge.map((entry) => (
                  <li key={entry.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-ink">
                          {entry.question}
                          <Pill tone={entry.enabled ? 'emerald' : 'stone'}>{categoryLabel(entry.category)}</Pill>
                          {entry.sample && (
                            <span className="text-[8px] uppercase tracking-wide text-stone">
                              {L({ en: 'sample', ar: 'نموذج' })}
                            </span>
                          )}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-stone">{entry.answer}</p>
                        <p className="mt-1 truncate text-[9.5px] text-stone/70">
                          {L({ en: 'Keywords', ar: 'الكلمات المفتاحية' })}: {entry.keywords.join(' · ') || L({ en: 'none', ar: 'لا شيء' })}
                        </p>
                      </div>
                      <div className="flex flex-col-reverse gap-1.5 sm:flex-row sm:items-center sm:gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleBotEntry(entry.id)}
                          aria-label={
                            entry.enabled
                              ? L({ en: 'Pause answer', ar: 'إيقاف الرد مؤقتًا' })
                              : L({ en: 'Enable answer', ar: 'تفعيل الرد' })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[9.5px] font-semibold transition ${
                            entry.enabled
                              ? 'border-emerald/25 text-emerald hover:bg-emerald hover:text-ivory'
                              : 'border-hairline text-stone hover:border-emerald hover:text-emerald'
                          }`}
                        >
                          {entry.enabled ? L({ en: 'On', ar: 'مفعّل' }) : L({ en: 'Paused', ar: 'متوقف مؤقتًا' })}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(entry)}
                          aria-label={`${L({ en: 'Edit', ar: 'تعديل' })} ${entry.question}`}
                          className="btn-icon h-7 w-7"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm(
                                L({
                                  en: 'Delete this answer from the bot?',
                                  ar: 'حذف هذا الرد من البوت؟',
                                }),
                              )
                            )
                              deleteBotEntry(entry.id);
                          }}
                          aria-label={`${L({ en: 'Delete', ar: 'حذف' })} ${entry.question}`}
                          className="btn-icon h-7 w-7 text-terracotta"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <div className="space-y-4">
            <Panel
              title={L({ en: 'Test an answer', ar: 'اختبار رد' })}
              description={L({
                en: 'Run a question through the matcher without creating a transcript.',
                ar: 'جرّب سؤالًا على المطابق دون إنشاء محادثة محفوظة.',
              })}
            >
              <div className="space-y-2 p-4">
                <div className="flex gap-2">
                  <input
                    value={testInput}
                    onChange={(event) => setTestInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') runTest();
                    }}
                    placeholder={L({ en: 'e.g. do you deliver to Khobar?', ar: 'مثال: هل توصلون إلى الخبر؟' })}
                    aria-label={L({ en: 'Test question', ar: 'سؤال الاختبار' })}
                    className="input-field h-9 py-1.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={runTest}
                    aria-label={L({ en: 'Test', ar: 'اختبار' })}
                    className="btn-primary h-9 w-9 shrink-0 p-0"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                {testResult && (
                  <div className="rounded-xl border border-hairline bg-ivory p-3">
                    <p className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.14em] text-stone">
                      <img
                        src="/brand/logo-avatar-256.png"
                        alt=""
                        aria-hidden="true"
                        width={16}
                        height={16}
                        decoding="async"
                        className="h-4 w-4 rounded-full object-cover"
                      />
                      {testSourceLabel(testResult)}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink/85">{testResult.answer}</p>
                  </div>
                )}
              </div>
            </Panel>

            <Panel
              title={L({ en: 'Most asked', ar: 'الأكثر سؤالًا' })}
              description={L({
                en: 'Answers matched across stored conversations',
                ar: 'الردود المطابقة في المحادثات المحفوظة',
              })}
            >
              {stats.topEntries.length === 0 ? (
                <p className="px-5 py-6 text-center text-[11px] text-stone">
                  {L({ en: 'No transcript data yet.', ar: 'لا توجد بيانات محادثات بعد.' })}
                </p>
              ) : (
                <ul className="divide-y divide-hairline">
                  {stats.topEntries.map(({ entry, count }) => (
                    <li key={entry.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <p className="min-w-0 truncate text-[11px] text-ink">{entry.question}</p>
                      <span className="shrink-0 rounded-full bg-sand px-2 py-0.5 text-[10px] font-semibold tabular-nums text-gold-ink">
                        {count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}

      {tab === 'conversations' && (
        <div className="grid gap-4 lg:grid-cols-[330px_1fr]">
          <Panel
            title={L({ en: 'Transcripts', ar: 'المحادثات المحفوظة' })}
            description={L({
              en: 'Every exchange is stored on this device',
              ar: 'تُحفظ كل المحادثات على هذا الجهاز',
            })}
            action={
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      L({
                        en: 'Delete every stored conversation?',
                        ar: 'حذف جميع المحادثات المحفوظة؟',
                      }),
                    )
                  )
                    clearBotConversations();
                }}
                className="text-[10px] font-semibold text-terracotta"
              >
                {L({ en: 'Clear all', ar: 'حذف الكل' })}
              </button>
            }
          >
            <div className="border-b border-hairline p-3">
              <SearchInput
                value={transcriptQuery}
                onChange={setTranscriptQuery}
                placeholder={L({ en: 'Search messages…', ar: 'ابحث في الرسائل…' })}
              />
            </div>
            {filteredConversations.length === 0 ? (
              <EmptyState
                icon={MessagesSquare}
                title={L({ en: 'No conversations yet', ar: 'لا توجد محادثات بعد' })}
                body={L({
                  en: 'Chats started from the corner bird will appear here with their full transcript.',
                  ar: 'ستظهر هنا المحادثات التي تبدأ من الطائر الموجود في الزاوية مع نصها الكامل.',
                })}
              />
            ) : (
              <ul className="max-h-[540px] divide-y divide-hairline overflow-y-auto">
                {filteredConversations.map((conversation) => {
                  const last = conversation.messages[conversation.messages.length - 1];
                  return (
                    <li key={conversation.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(conversation.id)}
                        className={`flex w-full flex-col gap-1 px-4 py-3 text-start transition ${
                          conversation.id === selected?.id ? 'bg-emerald-mist/70' : 'hover:bg-ivory'
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone">
                            {conversation.startedAt ? formatDate(conversation.startedAt) : '—'}
                          </span>
                          <span className="flex items-center gap-1">
                            {conversation.needsHuman && !conversation.resolved && (
                              <Pill tone="terracotta">{L({ en: 'human', ar: 'موظف' })}</Pill>
                            )}
                            {conversation.resolved && <Pill tone="emerald">{L({ en: 'done', ar: 'تم' })}</Pill>}
                          </span>
                        </span>
                        <span className="line-clamp-2 text-[11px] leading-snug text-ink/85">
                          {last?.text ?? L({ en: 'Empty conversation', ar: 'محادثة فارغة' })}
                        </span>
                        <span className="text-[9.5px] text-stone">
                          {messageCountText(conversation.messages.length)} · {timeAgo(conversation.updatedAt, lang)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {selected ? (
            <Panel
              title={L({ en: 'Conversation', ar: 'المحادثة' })}
              description={`${messageCountText(selected.messages.length)} · ${L({
                en: `started ${formatDate(selected.startedAt)}`,
                ar: `بدأت في ${formatDate(selected.startedAt)}`,
              })}`}
              action={
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextResolved = !selected.resolved;
                      setConversationResolved(selected.id, nextResolved);
                      void syncConversationStatus(selected.id, nextResolved);
                    }}
                    className="btn-outline px-3 py-1.5 text-[10.5px]"
                  >
                    {selected.resolved
                      ? L({ en: 'Reopen', ar: 'إعادة فتح' })
                      : L({ en: 'Mark resolved', ar: 'تحديد كمحسومة' })}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          L({ en: 'Delete this transcript?', ar: 'حذف هذه المحادثة المحفوظة؟' }),
                        )
                      ) {
                        deleteBotConversation(selected.id);
                        setSelectedId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 px-3 py-1.5 text-[10.5px] font-semibold text-terracotta"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Delete', ar: 'حذف' })}
                  </button>
                </div>
              }
            >
              {selected.needsHuman && (
                <p className="border-b border-hairline bg-terracotta/5 px-5 py-2.5 text-[10.5px] text-terracotta">
                  {L({
                    en: 'Aseel handed this visitor to a specialist — no answer matched their question.',
                    ar: 'حوّل أصيل هذا الزائر إلى موظف مختص — لم يطابق أي رد سؤاله.',
                  })}
                </p>
              )}
              <ol className="max-h-[460px] space-y-3 overflow-y-auto bg-ivory/60 p-5">
                {selected.messages.map((message) => (
                  <li
                    key={message.id}
                    className={`flex ${message.role === 'visitor' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-[11.5px] leading-relaxed ${
                        message.role === 'visitor'
                          ? 'rounded-br-md bg-emerald text-ivory'
                          : 'rounded-bl-md border border-hairline bg-white text-ink/85'
                      }`}
                    >
                      <p className="whitespace-pre-line">{message.text}</p>
                      <p
                        className={`mt-1 text-[8.5px] uppercase tracking-[0.12em] ${
                          message.role === 'visitor' ? 'text-ivory/45' : 'text-stone/60'
                        }`}
                      >
                        {message.role === 'visitor' ? L({ en: 'Visitor', ar: 'زائر' }) : bot.settings.name} ·{' '}
                        {timeAgo(message.at, lang)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : (
            <Panel>
              <EmptyState
                icon={MessagesSquare}
                title={L({ en: 'Select a conversation', ar: 'اختر محادثة' })}
                body={L({
                  en: 'Pick a transcript to read it in full.',
                  ar: 'اختر محادثة محفوظة لقراءتها كاملة.',
                })}
              />
            </Panel>
          )}
        </div>
      )}

      {tab === 'unanswered' && (
        <Panel
          title={L({ en: 'Top unanswered', ar: 'أكثر الأسئلة دون رد' })}
          description={L({
            en: 'Questions Aseel could not match, grouped and most-asked first.',
            ar: 'الأسئلة التي لم يستطع أصيل مطابقتها، مجمّعة والأكثر تكرارًا أولًا.',
          })}
          action={
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    L({
                      en: 'Clear the unanswered questions log?',
                      ar: 'حذف سجل الأسئلة التي لم تُجب؟',
                    }),
                  )
                )
                  clearBotMisses();
              }}
              className="text-[10px] font-semibold text-terracotta"
            >
              {L({ en: 'Clear log', ar: 'حذف السجل' })}
            </button>
          }
        >
          {unanswered.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title={L({ en: 'No unanswered questions', ar: 'لا توجد أسئلة دون رد' })}
              body={L({
                en: 'When Aseel hands a visitor to a specialist, the question, its page and the time land here.',
                ar: 'عندما يحوّل أصيل زائرًا إلى موظف مختص، يُسجَّل هنا السؤال وصفحته ووقته.',
              })}
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {unanswered.map((group) => (
                                    <li
                      key={group.key}
                      className="flex flex-wrap items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-semibold text-ink">{group.query}</p>
                        <p className="mt-1 text-[9.5px] text-stone">
                          {group.path || '/'} ·{' '}
                          {L({ en: `asked ${group.count}×`, ar: `طُلب ${group.count} مرة` })} ·{' '}
                          {L({
                            en: `last ${timeAgo(group.lastAt, lang)}`,
                            ar: `آخر مرة ${timeAgo(group.lastAt, lang)}`,
                          })}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openFromMiss(group.query, group.path, group.key)}
                        className="btn-outline shrink-0 px-3 py-1.5 text-[10.5px]"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />{' '}
                        {L({ en: 'Turn into answer', ar: 'تحويل إلى رد' })}
                      </button>
                    </li>
              ))}
            </ul>
          )}
          <p className="border-t border-hairline px-5 py-3 text-[10px] leading-relaxed text-stone">
            {L({
              en: "This log is stored with the bot’s other data on this device. It leaves the browser only when the storefront is pointed at a submission endpoint.",
              ar: 'يُحفظ هذا السجل مع بيانات البوت الأخرى على هذا الجهاز. لا يغادر المتصفح إلا عندما يُربط المتجر بنقطة استقبال خارجية.',
            })}
          </p>
        </Panel>
      )}

      {tab === 'automation' && <AutomationView />}

      {tab === 'settings' && (
        <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
          <Panel
            title={L({ en: 'Assistant identity', ar: 'هوية المساعد' })}
            description={L({
              en: 'This is what visitors see on the storefront.',
              ar: 'هذا ما يراه الزوار في المتجر.',
            })}
          >
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <Field label={L({ en: 'Bot name', ar: 'اسم البوت' })}>
                <input
                  value={settingsForm.name}
                  onChange={(event) => setSettingsForm({ ...settingsForm, name: event.target.value })}
                  className="input-field text-[12px]"
                />
              </Field>
              <Field label={L({ en: 'Tagline', ar: 'العبارة المختصرة' })}>
                <input
                  value={settingsForm.tagline}
                  onChange={(event) => setSettingsForm({ ...settingsForm, tagline: event.target.value })}
                  className="input-field text-[12px]"
                />
              </Field>
              <Field label={L({ en: 'Welcome message', ar: 'رسالة الترحيب' })} className="sm:col-span-2">
                <textarea
                  rows={3}
                  value={settingsForm.welcome}
                  onChange={(event) => setSettingsForm({ ...settingsForm, welcome: event.target.value })}
                  className="input-field resize-none text-[12px]"
                />
              </Field>
              <Field
                label={L({ en: 'Fallback reply', ar: 'الرد الاحتياطي' })}
                hint={L({
                  en: 'Used when no answer scores high enough.',
                  ar: 'يُستخدم عندما لا يحصل أي رد على درجة كافية.',
                })}
                className="sm:col-span-2"
              >
                <textarea
                  rows={2}
                  value={settingsForm.fallback}
                  onChange={(event) => setSettingsForm({ ...settingsForm, fallback: event.target.value })}
                  className="input-field resize-none text-[12px]"
                />
              </Field>
              <Field label={L({ en: 'Handoff note', ar: 'ملاحظة التحويل لموظف' })} className="sm:col-span-2">
                <textarea
                  rows={2}
                  value={settingsForm.handoff}
                  onChange={(event) => setSettingsForm({ ...settingsForm, handoff: event.target.value })}
                  className="input-field resize-none text-[12px]"
                />
              </Field>
              <Field
                label={L({ en: 'Quick replies', ar: 'الردود السريعة' })}
                hint={L({ en: 'One per line, four shown.', ar: 'رد في كل سطر، ويظهر أربعة منها.' })}
                className="sm:col-span-2"
              >
                <textarea
                  rows={4}
                  value={settingsForm.quickReplies.join('\n')}
                  onChange={(event) =>
                    setSettingsForm({ ...settingsForm, quickReplies: event.target.value.split('\n') })
                  }
                  className="input-field resize-none text-[12px]"
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-5 py-3">
              <label className="flex items-center gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  checked={settingsForm.showLauncherLabel}
                  onChange={(event) =>
                    setSettingsForm({ ...settingsForm, showLauncherLabel: event.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-[#0E3B2E]"
                />
                {L({
                  en: 'Show the “Ask Aseel” hint beside the launcher',
                  ar: 'إظهار تلميح «اسأل أصيل» بجوار زر المحادثة',
                })}
              </label>
              <button type="button" onClick={saveSettings} className="btn-primary px-4 py-2 text-[11px]">
                {settingsSaved
                  ? L({ en: 'Saved', ar: 'تم الحفظ' })
                  : L({ en: 'Save settings', ar: 'حفظ الإعدادات' })}
              </button>
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel
              title={L({ en: 'Availability', ar: 'الإتاحة' })}
              description={L({
                en: 'Turn the widget on or off across the storefront.',
                ar: 'تشغيل أداة المحادثة أو إيقافها في جميع صفحات المتجر.',
              })}
            >
              <div className="flex items-center justify-between gap-4 p-5">
                <div>
                  <p className="text-[12px] font-semibold text-ink">
                    {bot.settings.enabled
                      ? L({ en: 'Live on every page', ar: 'ظاهر في جميع الصفحات' })
                      : L({ en: 'Hidden everywhere', ar: 'مخفي في كل الصفحات' })}
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">
                    {L({
                      en: 'The launcher sits in the corner of the shop. Admin pages never show it.',
                      ar: 'يظهر زر المحادثة في زاوية المتجر. ولا يظهر أبدًا في صفحات لوحة التحكم.',
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bot.settings.enabled}
                  aria-label={L({ en: 'Enable concierge widget', ar: 'تفعيل أداة المحادثة' })}
                  onClick={() => updateBotSettings({ enabled: !bot.settings.enabled })}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    bot.settings.enabled ? 'bg-emerald' : 'bg-hairline'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                      bot.settings.enabled ? 'start-[22px]' : 'start-0.5'
                    }`}
                  />
                </button>
              </div>
            </Panel>

            <Panel
              title={L({ en: 'Data & storage', ar: 'البيانات والتخزين' })}
              description={L({
                en: 'The knowledge base and transcripts stay on this device.',
                ar: 'تبقى قاعدة المعرفة والمحادثات على هذا الجهاز.',
              })}
            >
              <dl className="divide-y divide-hairline text-[11px]">
                <div className="flex items-center justify-between px-5 py-2.5">
                  <dt className="text-stone">{L({ en: 'Knowledge entries', ar: 'مدخلات قاعدة المعرفة' })}</dt>
                  <dd className="font-semibold tabular-nums text-ink">{bot.knowledge.length}</dd>
                </div>
                <div className="flex items-center justify-between px-5 py-2.5">
                  <dt className="text-stone">{L({ en: 'Stored conversations', ar: 'المحادثات المحفوظة' })}</dt>
                  <dd className="font-semibold tabular-nums text-ink">{bot.conversations.length}</dd>
                </div>
                <div className="flex items-center justify-between px-5 py-2.5">
                  <dt className="text-stone">{L({ en: 'Messages', ar: 'الرسائل' })}</dt>
                  <dd className="font-semibold tabular-nums text-ink">{stats.messages}</dd>
                </div>
                <div className="flex items-center justify-between px-5 py-2.5">
                  <dt className="text-stone">{L({ en: 'Storage key', ar: 'مفتاح التخزين' })}</dt>
                  <dd dir="ltr" className="font-mono text-[10px] text-stone">birdlovers.bot.v1</dd>
                </div>
              </dl>
              <div className="border-t border-hairline p-4">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        L({
                          en: 'Restore Aseel to the seeded knowledge base and clear all transcripts?',
                          ar: 'إعادة أصيل إلى قاعدة المعرفة الأساسية وحذف جميع المحادثات المحفوظة؟',
                        }),
                      )
                    ) {
                      resetBotData();
                      setSettingsForm({ ...bot.settings, enabled: true });
                      setSelectedId(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/30 px-4 py-2 text-[10.5px] font-semibold text-terracotta"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />{' '}
                  {L({ en: 'Reset bot data', ar: 'إعادة تعيين بيانات البوت' })}
                </button>
              </div>
            </Panel>
          </div>
        </div>
      )}

      <Modal
        open={entryModal}
        onClose={() => setEntryModal(false)}
        title={
          editing
            ? L({ en: 'Edit answer', ar: 'تعديل الرد' })
            : L({ en: 'New answer', ar: 'رد جديد' })
        }
        description={L({
          en: 'Write it the way a specialist would say it at the showroom counter.',
          ar: 'اكتبه بالطريقة التي يقولها بها الموظف المختص في المعرض.',
        })}
        wide
        footer={
          <>
            <button type="button" onClick={() => setEntryModal(false)} className="btn-outline px-4 py-2 text-[11px]">
              {L({ en: 'Cancel', ar: 'إلغاء' })}
            </button>
            <button
              type="button"
              onClick={saveEntry}
              disabled={!form.question.trim() || !form.answer.trim()}
              className="btn-primary px-4 py-2 text-[11px]"
            >
              {editing
                ? L({ en: 'Save answer', ar: 'حفظ الرد' })
                : L({ en: 'Add to knowledge base', ar: 'إضافة إلى قاعدة المعرفة' })}
            </button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label={L({ en: 'Visitor question', ar: 'سؤال الزائر' })}>
            <input
              value={form.question}
              onChange={(event) => setForm({ ...form, question: event.target.value })}
              className="input-field text-[12px]"
              placeholder={L({ en: 'Do you deliver to Riyadh?', ar: 'هل توصلون إلى الرياض؟' })}
            />
          </Field>
          <Field label={L({ en: 'Answer', ar: 'الرد' })}>
            <textarea
              rows={5}
              value={form.answer}
              onChange={(event) => setForm({ ...form, answer: event.target.value })}
              className="input-field resize-none text-[12px]"
              placeholder={L({ en: 'Yes — …', ar: 'نعم — …' })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <Field
              label={L({ en: 'Keywords', ar: 'الكلمات المفتاحية' })}
              hint={L({
                en: 'Comma separated. These decide which question matches.',
                ar: 'مفصولة بفواصل. وهي التي تحدد السؤال الذي يطابق هذا الرد.',
              })}
            >
              <input
                value={form.keywords}
                onChange={(event) => setForm({ ...form, keywords: event.target.value })}
                className="input-field text-[12px]"
                placeholder={
                  lang === 'ar' ? 'التوصيل، الرياض، الشحن' : 'delivery, riyadh, shipping'
                }
              />
            </Field>
            <Field label={L({ en: 'Category', ar: 'التصنيف' })}>
              <select
                value={form.category}
                onChange={(event) =>
                  setForm({ ...form, category: event.target.value as BotCategory })
                }
                className="input-field text-[12px]"
              >
                {BOT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {categoryLabel(category)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}
