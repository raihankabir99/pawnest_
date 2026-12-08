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
import { EMPTY_BOT_FORM, type BotForm } from './botForm';
import { EmptyState, Field, Modal, Panel, Pill, SearchInput, Segmented, StatTile } from './ui';
import { timeAgo } from './constants';
import AutomationView from './Automation';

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
  const [testResult, setTestResult] = useState<{ answer: string; source: string } | null>(null);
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
      source: catalog
        ? `Catalogue data · ${catalog.subjectKind}`
        : entry
          ? `Matched · ${entry.question}`
          : 'Fallback reply',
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

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Conversations"
          value={stats.conversations}
          hint={`${stats.messages} messages stored`}
          icon={MessagesSquare}
          tone="emerald"
        />
        <StatTile
          label="Answer rate"
          value={`${stats.answerRate}%`}
          hint="Conversations matched to the knowledge base"
          icon={CheckCircle2}
          tone="gold"
        />
        <StatTile
          label="Needs a human"
          value={stats.unresolved}
          hint={`${stats.resolved} marked resolved`}
          icon={BotIcon}
          tone="terracotta"
        />
        <StatTile
          label="Knowledge entries"
          value={bot.knowledge.length}
          hint={`${bot.knowledge.filter((entry) => !entry.enabled).length} paused`}
          icon={Sparkles}
          tone="sand"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { id: 'knowledge', label: 'Knowledge base', count: bot.knowledge.length },
            { id: 'conversations', label: 'Conversations', count: bot.conversations.length },
            { id: 'unanswered', label: 'Top unanswered', count: unanswered.length },
            { id: 'automation', label: 'AI & automation' },
            { id: 'settings', label: 'Bot settings' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] ${
              bot.settings.enabled ? 'bg-emerald-mist text-emerald' : 'bg-terracotta/10 text-terracotta'
            }`}
          >
            <Power className="h-3 w-3" aria-hidden="true" />
            {bot.settings.enabled ? 'Live on storefront' : 'Hidden from storefront'}
          </span>
          {tab === 'knowledge' && (
            <button type="button" onClick={openCreate} className="btn-primary px-4 py-2 text-[11px]">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add answer
            </button>
          )}
          {tab === 'conversations' && (
            <button type="button" onClick={exportConversations} className="btn-outline px-3 py-1.5 text-[10.5px]">
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </button>
          )}
        </div>
      </div>

      {cloudStatus && !cloudStatus.ok && (
        <p
          role="status"
          className="rounded-xl border border-terracotta/30 bg-terracotta/5 px-4 py-2.5 text-[11px] text-terracotta"
        >
          {cloudStatus.message}
        </p>
      )}

      {tab === 'knowledge' && (
        <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
          <Panel
            title="What Aseel can answer"
            description="Each entry is matched by keywords against the visitor's question."
            action={<SearchInput value={query} onChange={setQuery} placeholder="Search answers…" />}
          >
            {filteredKnowledge.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No answers match"
                body="Try another phrase, or add a new answer for this question."
                action={
                  <button type="button" onClick={openCreate} className="btn-outline mt-2 px-4 py-2 text-[11px]">
                    Add answer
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
                          <Pill tone={entry.enabled ? 'emerald' : 'stone'}>{entry.category}</Pill>
                          {entry.sample && <span className="text-[8px] uppercase tracking-wide text-stone">sample</span>}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-stone">{entry.answer}</p>
                        <p className="mt-1 truncate text-[9.5px] text-stone/70">
                          Keywords: {entry.keywords.join(' · ') || 'none'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleBotEntry(entry.id)}
                          aria-label={entry.enabled ? 'Pause answer' : 'Enable answer'}
                          className={`rounded-full border px-2.5 py-1 text-[9.5px] font-semibold transition ${
                            entry.enabled
                              ? 'border-emerald/25 text-emerald hover:bg-emerald hover:text-ivory'
                              : 'border-hairline text-stone hover:border-emerald hover:text-emerald'
                          }`}
                        >
                          {entry.enabled ? 'On' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(entry)}
                          aria-label={`Edit ${entry.question}`}
                          className="btn-icon h-7 w-7"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('Delete this answer from the bot?')) deleteBotEntry(entry.id);
                          }}
                          aria-label={`Delete ${entry.question}`}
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
            <Panel title="Test an answer" description="Run a question through the matcher without creating a transcript.">
              <div className="space-y-2 p-4">
                <div className="flex gap-2">
                  <input
                    value={testInput}
                    onChange={(event) => setTestInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') runTest();
                    }}
                    placeholder="e.g. do you deliver to Khobar?"
                    aria-label="Test question"
                    className="input-field h-9 py-1.5 text-[12px]"
                  />
                  <button type="button" onClick={runTest} aria-label="Test" className="btn-primary h-9 w-9 shrink-0 p-0">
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
                      {testResult.source}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink/85">{testResult.answer}</p>
                  </div>
                )}
              </div>
            </Panel>

            <Panel title="Most asked" description="Answers matched across stored conversations">
              {stats.topEntries.length === 0 ? (
                <p className="px-5 py-6 text-center text-[11px] text-stone">No transcript data yet.</p>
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
            title="Transcripts"
            description="Every exchange is stored on this device"
            action={
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Delete every stored conversation?')) clearBotConversations();
                }}
                className="text-[10px] font-semibold text-terracotta"
              >
                Clear all
              </button>
            }
          >
            <div className="border-b border-hairline p-3">
              <SearchInput value={transcriptQuery} onChange={setTranscriptQuery} placeholder="Search messages…" />
            </div>
            {filteredConversations.length === 0 ? (
              <EmptyState
                icon={MessagesSquare}
                title="No conversations yet"
                body="Chats started from the corner bird will appear here with their full transcript."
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
                            {conversation.needsHuman && !conversation.resolved && <Pill tone="terracotta">human</Pill>}
                            {conversation.resolved && <Pill tone="emerald">done</Pill>}
                          </span>
                        </span>
                        <span className="line-clamp-2 text-[11px] leading-snug text-ink/85">
                          {last?.text ?? 'Empty conversation'}
                        </span>
                        <span className="text-[9.5px] text-stone">
                          {conversation.messages.length} messages · {timeAgo(conversation.updatedAt)}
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
              title="Conversation"
              description={`${selected.messages.length} messages · started ${formatDate(selected.startedAt)}`}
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
                    {selected.resolved ? 'Reopen' : 'Mark resolved'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Delete this transcript?')) {
                        deleteBotConversation(selected.id);
                        setSelectedId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 px-3 py-1.5 text-[10.5px] font-semibold text-terracotta"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" /> Delete
                  </button>
                </div>
              }
            >
              {selected.needsHuman && (
                <p className="border-b border-hairline bg-terracotta/5 px-5 py-2.5 text-[10.5px] text-terracotta">
                  Aseel handed this visitor to a specialist — no answer matched their question.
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
                        {message.role === 'visitor' ? 'Visitor' : bot.settings.name} · {timeAgo(message.at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : (
            <Panel>
              <EmptyState icon={MessagesSquare} title="Select a conversation" body="Pick a transcript to read it in full." />
            </Panel>
          )}
        </div>
      )}

      {tab === 'unanswered' && (
        <Panel
          title="Top unanswered"
          description="Questions Aseel could not match, grouped and most-asked first."
          action={
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Clear the unanswered questions log?')) clearBotMisses();
              }}
              className="text-[10px] font-semibold text-terracotta"
            >
              Clear log
            </button>
          }
        >
          {unanswered.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="No unanswered questions"
              body="When Aseel hands a visitor to a specialist, the question, its page and the time land here."
            />
          ) : (
            <ul className="divide-y divide-hairline">
              {unanswered.map((group) => (
                <li
                  key={group.key}
                  className="flex flex-wrap items-start justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold text-ink">{group.query}</p>
                    <p className="mt-1 text-[9.5px] text-stone">
                      {group.path || '/'} · asked {group.count}× · last {timeAgo(group.lastAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openFromMiss(group.query, group.path, group.key)}
                    className="btn-outline px-3 py-1.5 text-[10.5px]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" /> Turn into answer
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="border-t border-hairline px-5 py-3 text-[10px] leading-relaxed text-stone">
            This log is stored with the bot’s other data on this device. It leaves the browser only
            when the storefront is pointed at a submission endpoint.
          </p>
        </Panel>
      )}

      {tab === 'automation' && <AutomationView />}

      {tab === 'settings' && (
        <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
          <Panel title="Assistant identity" description="This is what visitors see on the storefront.">
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <Field label="Bot name">
                <input
                  value={settingsForm.name}
                  onChange={(event) => setSettingsForm({ ...settingsForm, name: event.target.value })}
                  className="input-field text-[12px]"
                />
              </Field>
              <Field label="Tagline">
                <input
                  value={settingsForm.tagline}
                  onChange={(event) => setSettingsForm({ ...settingsForm, tagline: event.target.value })}
                  className="input-field text-[12px]"
                />
              </Field>
              <Field label="Welcome message" className="sm:col-span-2">
                <textarea
                  rows={3}
                  value={settingsForm.welcome}
                  onChange={(event) => setSettingsForm({ ...settingsForm, welcome: event.target.value })}
                  className="input-field resize-none text-[12px]"
                />
              </Field>
              <Field label="Fallback reply" hint="Used when no answer scores high enough." className="sm:col-span-2">
                <textarea
                  rows={2}
                  value={settingsForm.fallback}
                  onChange={(event) => setSettingsForm({ ...settingsForm, fallback: event.target.value })}
                  className="input-field resize-none text-[12px]"
                />
              </Field>
              <Field label="Handoff note" className="sm:col-span-2">
                <textarea
                  rows={2}
                  value={settingsForm.handoff}
                  onChange={(event) => setSettingsForm({ ...settingsForm, handoff: event.target.value })}
                  className="input-field resize-none text-[12px]"
                />
              </Field>
              <Field label="Quick replies" hint="One per line, four shown." className="sm:col-span-2">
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
                Show the “Ask Aseel” hint beside the launcher
              </label>
              <button type="button" onClick={saveSettings} className="btn-primary px-4 py-2 text-[11px]">
                {settingsSaved ? 'Saved' : 'Save settings'}
              </button>
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel title="Availability" description="Turn the widget on or off across the storefront.">
              <div className="flex items-center justify-between gap-4 p-5">
                <div>
                  <p className="text-[12px] font-semibold text-ink">
                    {bot.settings.enabled ? 'Live on every page' : 'Hidden everywhere'}
                  </p>
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">
                    The launcher sits in the corner of the shop. Admin pages never show it.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bot.settings.enabled}
                  aria-label="Enable concierge widget"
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

            <Panel title="Data & storage" description="The knowledge base and transcripts stay on this device.">
              <dl className="divide-y divide-hairline text-[11px]">
                <div className="flex items-center justify-between px-5 py-2.5">
                  <dt className="text-stone">Knowledge entries</dt>
                  <dd className="font-semibold tabular-nums text-ink">{bot.knowledge.length}</dd>
                </div>
                <div className="flex items-center justify-between px-5 py-2.5">
                  <dt className="text-stone">Stored conversations</dt>
                  <dd className="font-semibold tabular-nums text-ink">{bot.conversations.length}</dd>
                </div>
                <div className="flex items-center justify-between px-5 py-2.5">
                  <dt className="text-stone">Messages</dt>
                  <dd className="font-semibold tabular-nums text-ink">{stats.messages}</dd>
                </div>
                <div className="flex items-center justify-between px-5 py-2.5">
                  <dt className="text-stone">Storage key</dt>
                  <dd className="font-mono text-[10px] text-stone">birdlovers.bot.v1</dd>
                </div>
              </dl>
              <div className="border-t border-hairline p-4">
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Restore Aseel to the seeded knowledge base and clear all transcripts?')) {
                      resetBotData();
                      setSettingsForm({ ...bot.settings, enabled: true });
                      setSelectedId(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/30 px-4 py-2 text-[10.5px] font-semibold text-terracotta"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset bot data
                </button>
              </div>
            </Panel>
          </div>
        </div>
      )}

      <Modal
        open={entryModal}
        onClose={() => setEntryModal(false)}
        title={editing ? 'Edit answer' : 'New answer'}
        description="Write it the way a specialist would say it at the showroom counter."
        wide
        footer={
          <>
            <button type="button" onClick={() => setEntryModal(false)} className="btn-outline px-4 py-2 text-[11px]">
              Cancel
            </button>
            <button
              type="button"
              onClick={saveEntry}
              disabled={!form.question.trim() || !form.answer.trim()}
              className="btn-primary px-4 py-2 text-[11px]"
            >
              {editing ? 'Save answer' : 'Add to knowledge base'}
            </button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Visitor question">
            <input
              value={form.question}
              onChange={(event) => setForm({ ...form, question: event.target.value })}
              className="input-field text-[12px]"
              placeholder="Do you deliver to Riyadh?"
            />
          </Field>
          <Field label="Answer">
            <textarea
              rows={5}
              value={form.answer}
              onChange={(event) => setForm({ ...form, answer: event.target.value })}
              className="input-field resize-none text-[12px]"
              placeholder="Yes — …"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <Field label="Keywords" hint="Comma separated. These decide which question matches.">
              <input
                value={form.keywords}
                onChange={(event) => setForm({ ...form, keywords: event.target.value })}
                className="input-field text-[12px]"
                placeholder="delivery, riyadh, shipping"
              />
            </Field>
            <Field label="Category">
              <select
                value={form.category}
                onChange={(event) =>
                  setForm({ ...form, category: event.target.value as BotCategory })
                }
                className="input-field text-[12px]"
              >
                {BOT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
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
