import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useLocale } from '../../context/LocaleContext';
import { ArrowUpRight, RotateCcw, Send, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import {
  appendBotMessage,
  createBotConversation,
  flagHumanHandoff,
  readBotSession,
  readBotState,
  recordBotMiss,
  setConversationResolved,
  useBotState,
  writeBotSession,
  type BotMessage,
} from '../../lib/botStore';
import { answerWithAseel, type AseelAction } from '../../lib/aseel';
import { requestAseelReply, useAutomation } from '../../lib/automation';
import { classifyDomain, detectLanguage } from '../../lib/aseelPolicy.mjs';
import { useAseelAiConfig } from '../../lib/storeSettings';
import { addInquiry } from '../../lib/inquiries';
import { syncConversation, syncMiss } from '../../lib/cloud';
import { conciergeHandoff, waLink, waMessages } from '../../lib/whatsapp';
import { track } from '../../lib/analytics';
import { birds } from '../../data/birds';
import { products } from '../../data/products';
import { MASCOT_ASK_EVENT, announceConciergeClosed, signalMascotBehavior } from '../../lib/assistant';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import BirdAvatar from './BirdAvatar';
import { AseelBirdProvider } from './aseelBirdFrame';

// The 3D avatar code (and Three.js) loads only when the chat panel opens.
const AseelHeaderBird = lazy(() =>
  import('./AseelBird3D').then((module) => ({ default: module.AseelHeaderBird })),
);
const AseelMessageBird = lazy(() =>
  import('./AseelBird3D').then((module) => ({ default: module.AseelMessageBird })),
);
import {
  isSiteActive,
  playBirdCall,
  setSoundEnabled,
  unlockSound,
  useSoundEnabled,
} from '../../lib/mascotSound';

function clockLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/**
 * The few lines a specialist needs to answer without asking the visitor to
 * repeat themselves. Capped so the wa.me link stays reliable on mobile.
 */
function handoffTranscript(messages: BotMessage[], botName: string): string {
  const recent = messages
    .filter((message) => !message.id.startsWith('welcome'))
    .slice(-6)
    .map(
      (message) =>
        `${message.role === 'visitor' ? 'Visitor' : botName}: ${message.text.replace(/\s+/g, ' ').trim()}`,
    );
  const text = recent.join('\n');
  return text.length > 900 ? `…${text.slice(-900)}` : text;
}

export default function ChatBot() {
  const location = useLocation();
  const { t, L, lang, isRTL } = useLocale();
  const bot = useBotState();
  const { settings } = bot;
  const globalAi = useAseelAiConfig();
  const automation = useAutomation();
  const [open, setOpen] = useState(false);
  const soundOn = useSoundEnabled();
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [errorState, setErrorState] = useState<{ question: string; message: string } | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(() => readBotSession());
  const [messages, setMessages] = useState<BotMessage[]>(() => {
    const session = readBotSession();
    const stored = bot.conversations.find(
      (conversation) => conversation.id === session && !conversation.resolved,
    );
    if (stored) return stored.messages;
    return [
      {
        id: 'welcome',
        role: 'bot',
        text: lang === 'ar' ? globalAi.welcomeAr : globalAi.welcomeEn || settings.welcome,
        at: new Date().toISOString(),
      },
    ];
  });

  const [handoffLink, setHandoffLink] = useState<{ href: string; path: string } | null>(null);
  const [answerAction, setAnswerAction] = useState<AseelAction | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const listRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const inFlightRef = useRef(false);

  const hidden = location.pathname.startsWith('/admin');
  const activeConversation = useMemo(
    () => bot.conversations.find((conversation) => conversation.id === conversationId) ?? null,
    [bot.conversations, conversationId],
  );

  /**
   * Route-aware starters. They sit beside the admin's own quick replies rather
   * than replacing them, so the desk keeps control of the popular list.
   */
  const pageQuickReplies = useMemo(() => {
    const path = location.pathname;
    const ar = lang === 'ar';
    const bird = path.startsWith('/birds/')
      ? birds.find((item) => item.id === path.split('/')[2])
      : undefined;
    const product = path.startsWith('/product/')
      ? products.find((item) => item.id === path.split('/')[2])
      : undefined;

    if (bird) {
      return ar
        ? [
            `كم سعر ${bird.name.en}؟`,
            'ما حجم البيت الذي يحتاجه؟',
            'هل توصّلون؟',
            'احجز زيارة خاصة',
          ]
        : [
            `How much is the ${bird.name.en}?`,
            'Which habitat size does it need?',
            'Do you deliver?',
            'Book a private visit',
          ];
    }
    if (product) {
      return ar
        ? [
            `هل ${product.name.en} متوفر؟`,
            'هل توصّلون؟',
            'ما طرق الدفع التي تقبلونها؟',
          ]
        : [
            `Is the ${product.name.en} in stock?`,
            'Do you deliver?',
            'What payment methods do you accept?',
          ];
    }
    if (path.startsWith('/birds'))
      return ar
        ? ['أي طائر يناسب مربٍّ مبتدئ؟', 'هل الببغاوات مربّاة باليد؟', 'هل توصّلون خارج الهفوف؟']
        : ['Which bird suits a first keeper?', 'Are the parrots hand-raised?', 'Do you deliver outside Al Hofuf?'];
    if (path.startsWith('/shop'))
      return ar
        ? ['أي بيت يناسب طائري؟', 'ماذا أطعم ببغاوتي؟', 'هل توصّلون؟']
        : ['Which habitat fits my bird?', 'What should I feed my parrot?', 'Do you deliver?'];
    if (path.startsWith('/cart'))
      return ar
        ? ['كيف أتمّ الطلب؟', 'ما طرق الدفع التي تقبلونها؟', 'هل توصّلون؟']
        : ['How do I place an order?', 'What payment methods do you accept?', 'Do you deliver?'];
    if (path.startsWith('/journal'))
      return ar
        ? ['ماذا أطعم ببغاوتي؟', 'هل تقدمون خدمة العناية؟', 'احجز زيارة خاصة']
        : ['What should I feed my parrot?', 'Do you offer grooming?', 'Book a private visit'];
    if (path.startsWith('/contact'))
      return ar
        ? ['أين المعرض؟', 'احجز زيارة خاصة', 'هل تستقبلون طيورًا بحاجة إلى إعادة توطين؟']
        : ['Where is the showroom?', 'Book a private visit', 'Do you take in birds that need rehoming?'];
    return ar
      ? ['أي طائر يناسبني؟', 'ساعات المعرض', 'هل توصّلون؟']
      : ['Which bird suits me?', 'Showroom hours', 'Do you deliver?'];
  }, [location.pathname, lang]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (open) track('chat_open', { path: window.location.pathname });
  }, [open]);

  // The bird greets the visitor as the panel opens — it is a tap, so the
  // browser's activation window is still open. Both the desk's switches and
  // the visitor's mute apply, and reduced motion keeps it quiet.
  useEffect(() => {
    if (!open || !bot.mascot.sound || !bot.mascot.voice) return;
    playBirdCall();
  }, [open, bot.mascot.sound, bot.mascot.voice]);

  // Screen readers hear the concierge's latest reply without losing focus.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'bot') return;
    setAnnouncement(`${settings.name}: ${last.text}`);
  }, [messages, settings.name]);

  useEffect(() => {
    if (!open) return;
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, open, thinking, handoffLink]);

  const close = (): void => {
    setOpen(false);
    announceConciergeClosed();
  };

  /** Visitor preference only — never changes the admin's storefront settings. */
  const toggleSound = (): void => {
    const next = !soundOn;
    setSoundEnabled(next);
    if (next) {
      unlockSound();
      // A short preview of exactly what was just switched on — but only if the
      // visitor is still looking at the page when it fires.
      window.setTimeout(() => {
        if (bot.mascot.voice && isSiteActive()) playBirdCall();
      }, 160);
    }
  };

  useEffect(() => {
    const onAsk = () => setOpen(true);
    window.addEventListener(MASCOT_ASK_EVENT, onAsk);
    return () => window.removeEventListener(MASCOT_ASK_EVENT, onAsk);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        announceConciergeClosed();
        return;
      }
      if (event.key !== 'Tab') return;
      const node = panelRef.current;
      if (!node) return;
      const focusables = Array.from(
        node.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    inputRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      // Focus goes back to the launcher the visitor came from.
      if (previous && previous.isConnected) previous.focus();
    };
  }, [open]);

  if (hidden || !settings.enabled) return null;

  /** Mirrors the latest local transcript to the shared inbox, best-effort. */
  const syncTranscript = (id: string, path: string): void => {
    const latest = readBotState().conversations.find((conversation) => conversation.id === id);
    if (latest) void syncConversation(latest, path);
  };

  const startNewChat = () => {
    window.clearTimeout(timer.current);
    inFlightRef.current = false;
    setThinking(false);
    setErrorState(null);
    setAnswerAction(null);
    setHandoffLink(null);
    if (conversationId) setConversationResolved(conversationId, true);
    writeBotSession(null);
    setConversationId(null);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'bot',
        text: lang === 'ar' ? globalAi.welcomeAr : globalAi.welcomeEn || settings.welcome,
        at: new Date().toISOString(),
      },
    ]);
    inputRef.current?.focus();
  };

  const send = (raw?: string, isRetry = false) => {
    const text = (raw ?? draft).trim().slice(0, globalAi.maxInputChars);
    if (!text || thinking || inFlightRef.current) return;

    inFlightRef.current = true;
    setErrorState(null);

    const at = new Date().toISOString();
    const visitorMessage: BotMessage = {
      id: `visitor-${Date.now()}`,
      role: 'visitor',
      text,
      at,
    };
    if (!isRetry) {
      setMessages((prev) => [...prev, visitorMessage]);
    }
    setDraft('');
    setThinking(true);
    signalMascotBehavior('Listening');
    window.setTimeout(() => signalMascotBehavior('Thinking'), 260);

    let activeId = conversationId;
    if (!activeId || !activeConversation) {
      const created = createBotConversation(lang);
      activeId = created.id;
      setConversationId(created.id);
    }
    if (!isRetry) {
      appendBotMessage(activeId, { role: 'visitor', text });
    }

    const conversation = activeId;
    const history = (isRetry ? messages : [...messages, visitorMessage]).slice(-8);
    const path = `${location.pathname}${location.search}`;
    if (!isRetry) syncTranscript(conversation, path);

    const detectedLang = detectLanguage(text, lang);

    // 1. Fast client-side UX policy check (server ALWAYS re-enforces independently).
    const preCheck = classifyDomain(
      text,
      history.slice(-6).map((m) => ({ role: m.role, text: m.text })),
      detectedLang,
    );

    const grounded = preCheck.allowed
      ? answerWithAseel(text, bot.knowledge, new Date(), {
          visitSlots: automation.actions.visitSlots,
          lang: detectedLang === 'ar' ? 'ar' : 'en',
        })
      : null;

    timer.current = window.setTimeout(() => {
      void (async () => {
        try {
          let answer = '';
          let sources: string[] = [];
          let usedAi = false;
          let refused = false;
          let aiFailed = false;

          if (!preCheck.allowed && preCheck.refusal) {
            answer = preCheck.refusal;
            refused = true;
            sources = ['PawNest policy'];
          } else {
            // Keep medical refusals untouched by AI phrasing; for ALL other
            // in-scope PawNest/pet-care questions (even with NO local KB match),
            // invoke `/api/aseel-ai` when globally enabled.
            if (grounded?.source === 'guard') {
              answer = grounded.text;
              sources = grounded.citations.map((citation) => citation.label);
            } else {
              const aiReply = globalAi.enabled
                ? await requestAseelReply({
                    question: text,
                    lang: detectedLang,
                    ...(grounded ? { grounded: grounded.text, source: grounded.source } : {}),
                    sessionId: conversation,
                    history: history.slice(-6).map((message) => ({
                      role: message.role,
                      text: message.text,
                    })),
                  })
                : null;

              if (aiReply?.ok && aiReply.answer) {
                answer = aiReply.answer;
                refused = Boolean(aiReply.refused);
                usedAi = !refused && aiReply.provider !== 'policy-guard';
                sources = Array.from(
                  new Set([
                    ...(grounded?.citations.map((c) => c.label) ?? []),
                    ...(aiReply.citations ?? []),
                  ]),
                );
              } else if (grounded) {
                answer = grounded.text;
                sources = grounded.citations.map((citation) => citation.label);
              } else {
                aiFailed = Boolean(globalAi.enabled && aiReply && !aiReply.ok);
                answer =
                  detectedLang === 'ar'
                    ? 'لست متأكدًا من ذلك الآن، ولن أخمّن. سأوصلك بأخصائي باونست عبر واتساب للحصول على إجابة دقيقة.\n\nيمكنك أيضًا المحاولة مرة أخرى.'
                    : detectedLang === 'bn'
                      ? 'এই মুহূর্তে নিশ্চিত উত্তর দিতে পারছি না। সঠিক তথ্যের জন্য আমাদের PawNest টিমের সঙ্গে WhatsApp-এ যোগাযোগ করুন অথবা আবার চেষ্টা করুন।'
                      : `${settings.fallback}\n\n${settings.handoff}`;
              }
            }
          }

          const reply: BotMessage = {
            id: `bot-${Date.now()}`,
            role: 'bot',
            text: answer,
            at: new Date().toISOString(),
            ...(grounded?.entryId ? { entryId: grounded.entryId } : {}),
            ...(sources.length > 0 ? { sources } : {}),
          };
          setMessages((prev) => [...prev, reply]);
          signalMascotBehavior('Talk');
          window.setTimeout(() => signalMascotBehavior('Idle'), 1500);
          appendBotMessage(conversation, {
            role: 'bot',
            text: answer,
            ...(grounded?.entryId ? { entryId: grounded.entryId } : {}),
            ...(sources.length > 0 ? { sources } : {}),
          });
          setAnswerAction(!refused ? (grounded?.action ?? null) : null);

          if (aiFailed) {
            setErrorState({
              question: text,
              message:
                detectedLang === 'ar'
                  ? 'تعذّر الاتصال بمحرك أصيل مؤقتًا.'
                  : detectedLang === 'bn'
                    ? 'Aseel AI-এর সাথে এই মুহূর্তে সংযোগ করা যায়নি।'
                    : 'Aseel AI could not be reached just now.',
            });
          }

          if (!grounded && !usedAi && !refused) {
            flagHumanHandoff(conversation);
            if (automation.actions.missLogging) {
              recordBotMiss(text, path);
              void syncMiss(text, path);
            }
            setDraftSaved(false);
            setHandoffLink({
              href: waLink(conciergeHandoff(text, handoffTranscript(history, settings.name), path)),
              path,
            });
            track('chat_fallback', { question: text, path });
          } else {
            setHandoffLink(null);
            track('chat_answer', {
              source: refused ? 'policy_refusal' : usedAi ? 'aseel_ai' : grounded?.source ?? 'grounded',
              entryId: grounded?.entryId ?? null,
              path,
            });
          }
          syncTranscript(conversation, path);
          if (bot.mascot.sound && bot.mascot.voice) playBirdCall();
        } finally {
          inFlightRef.current = false;
          setThinking(false);
        }
      })();
    }, 320);
  };

  const showQuickReplies = messages.filter((message) => message.role === 'visitor').length === 0;
  const quickReplies = settings.quickReplies.filter(Boolean).slice(0, 4);
  const pageSuggestions = pageQuickReplies
    .filter(
      (reply) => !quickReplies.some((popular) => popular.toLowerCase() === reply.toLowerCase()),
    )
    .slice(0, 3);

  return (
    <>
      {/* Panel — opened through the shared GLB/SVG assistant event bus. */}
      {open && (
        <AseelBirdProvider>
        <section
          id="aseel-panel"
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="aseel-panel-title"
          className="bot-panel fixed bottom-[92px] end-3 z-[60] flex h-[min(70vh,560px)] w-[min(94vw,382px)] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-[24px] border border-hairline bg-white shadow-[0_40px_90px_-40px_rgba(8,42,32,0.55)] sm:bottom-6 sm:end-6"
        >
          <p className="sr-only" role="status" aria-live="polite">
            {announcement}
          </p>
          <header className="relative overflow-hidden bg-emerald-deep px-4 py-3.5 text-ivory">
            <div
              className="pointer-events-none absolute inset-0 opacity-70"
              style={{
                background:
                  'radial-gradient(120% 90% at 82% 0%, rgba(197,160,89,0.35), transparent 55%), radial-gradient(80% 70% at 0% 100%, rgba(27,84,67,0.9), transparent 60%)',
              }}
              aria-hidden="true"
            />
            <div className="relative flex items-center gap-3">
              <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-emerald/80">
                <Suspense fallback={<BirdAvatar className="h-10 w-10" idPrefix="chat-header-bird" />}>
                  <AseelHeaderBird className="h-10 w-10" />
                </Suspense>
                <span className="pointer-events-none absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full border-2 border-emerald-deep bg-[#7FD1A8]" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p id="aseel-panel-title" className="flex items-center gap-1.5 text-[13px] font-bold leading-tight">
                  {settings.name}
                  <Sparkles className="h-3 w-3 text-gold-soft" aria-hidden="true" />
                </p>
                <p className="truncate text-[10.5px] text-ivory/65">{settings.tagline}</p>
              </div>
              <button
                type="button"
                onClick={startNewChat}
                aria-label={lang === 'ar' ? 'محادثة جديدة' : 'Start a new chat'}
                title="Start a new chat"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-ivory/20 text-ivory/80 transition hover:border-gold/60 hover:text-gold-soft"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={toggleSound}
                disabled={!bot.mascot.sound}
                aria-label={soundOn ? (lang === 'ar' ? 'كتم أصوات الطائر' : 'Mute bird sounds') : (lang === 'ar' ? 'تفعيل أصوات الطائر' : 'Enable bird sounds')}
                aria-pressed={soundOn}
                title={
                  bot.mascot.sound
                    ? soundOn
                      ? (lang === 'ar' ? 'كتم أصوات الطائر' : 'Mute bird sounds')
                      : (lang === 'ar' ? 'تفعيل أصوات الطائر' : 'Enable bird sounds')
                    : (lang === 'ar' ? 'أصوات الطائر مغلقة في إعدادات المتجر' : 'Bird sounds are switched off in the storefront settings')
                }
                className="flex h-8 w-8 items-center justify-center rounded-full border border-ivory/20 text-ivory/80 transition hover:border-gold/60 hover:text-gold-soft disabled:opacity-35"
              >
                {soundOn ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={close}
                aria-label={lang === 'ar' ? 'إغلاق المحادثة' : 'Close chat'}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-ivory/20 text-ivory/80 transition hover:border-gold/60 hover:text-gold-soft"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="relative mt-2 flex items-center gap-1.5 text-[9.5px] uppercase tracking-[0.14em] text-ivory/45">
              <span className="h-1.5 w-1.5 rounded-full bg-[#7FD1A8]" aria-hidden="true" />
              {lang === 'ar' ? 'متصل · إجابات من ملاحظات المتجر' : 'Online · answers from the boutique\'s own notes'}
            </p>
          </header>

          <div ref={listRef} className="bot-thread flex-1 space-y-2.5 overflow-y-auto bg-ivory px-3.5 py-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex items-end gap-2 ${message.role === 'visitor' ? 'justify-end' : 'justify-start'}`}
              >
                {message.role === 'bot' && (
                  <span className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-mist">
                    <Suspense fallback={<BirdAvatar className="h-6 w-6" idPrefix={`chat-message-bird-${message.id}`} decorative />}>
                      <AseelMessageBird className="h-6 w-6" idPrefix={`chat-message-bird-${message.id}`} />
                    </Suspense>
                  </span>
                )}
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[11.5px] leading-relaxed ${
                    message.role === 'visitor'
                      ? 'rounded-br-md bg-emerald text-ivory'
                      : 'rounded-bl-md border border-hairline bg-white text-ink/90'
                  }`}
                >
                  <p className="whitespace-pre-line">{message.text}</p>
                  {message.role === 'bot' && message.sources && message.sources.length > 0 && (
                    <p className="mt-1.5 border-t border-hairline/70 pt-1 text-[8.5px] leading-relaxed text-stone">
                      Source: {message.sources.join(' · ')}
                    </p>
                  )}
                  <p
                    className={`mt-1 text-[8.5px] uppercase tracking-[0.12em] ${
                      message.role === 'visitor' ? 'text-ivory/45' : 'text-stone/60'
                    }`}
                  >
                    {message.role === 'visitor' ? (lang === 'ar' ? 'أنت' : 'You') : settings.name} · {clockLabel(message.at)}
                  </p>
                </div>
              </div>
            ))}

            {thinking && (
              <div className="flex items-end gap-2">
                <span className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-mist">
                  <Suspense fallback={<BirdAvatar className="h-6 w-6" idPrefix="chat-typing-bird" decorative />}>
                    <AseelMessageBird className="h-6 w-6" idPrefix="chat-typing-bird" thinking />
                  </Suspense>
                </span>
                <div className="bot-typing flex items-center gap-1 rounded-2xl rounded-bl-md border border-hairline bg-white px-3.5 py-3">
                  <span />
                  <span />
                  <span />
                  <span className="sr-only">{settings.name} is typing</span>
                </div>
              </div>
            )}

            {errorState && !thinking && (
              <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-gold/40 bg-sand/70 px-3 py-2 text-[10.5px] text-ink">
                <span>{errorState.message}</span>
                <button
                  type="button"
                  onClick={() => send(errorState.question, true)}
                  className="shrink-0 rounded-full border border-emerald/30 bg-white px-2.5 py-1 text-[10px] font-semibold text-emerald transition hover:bg-emerald hover:text-ivory"
                >
                  {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
                </button>
              </div>
            )}

            {answerAction && !handoffLink && !thinking && (
              <Link
                to={answerAction.href}
                onClick={() =>
                  track('chat_action_click', { kind: answerAction.kind, path: answerAction.href })
                }
                className="inline-flex items-center gap-1 self-start rounded-full border border-emerald/25 bg-white px-3 py-1.5 text-[10.5px] font-semibold text-emerald transition hover:bg-emerald hover:text-ivory"
              >
                {answerAction.label}
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}

            {handoffLink && (
              <div className="rounded-2xl border border-emerald/25 bg-emerald-mist p-3">
                <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-emerald">
                  Handing this to a specialist
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink/80">
                  {automation.actions.whatsappHandoff
                    ? (lang === 'ar' ? 'سؤالك والرسائل الأخيرة مُرفقة، ولن تكرّر نفسك.' : 'Your question and the last few messages are attached, so you will not repeat yourself.')
                    : (lang === 'ar' ? 'تسليم واتساب مغلق في المكتب — يمكنك حفظ هذا كاستفسار للفريق.' : 'WhatsApp handoff is switched off at the desk — you can still leave this as an inquiry for the team.')}
                </p>
                {automation.actions.whatsappHandoff && (
                  <a
                    href={handoffLink.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => track('chat_handoff_click', { path: handoffLink.path })}
                    className="btn-whatsapp mt-2 w-full px-3 py-2 text-[11px]"
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    Send this chat on WhatsApp
                  </a>
                )}
                {automation.actions.inquiryDraft && (
                  <button
                    type="button"
                    disabled={draftSaved}
                    onClick={() => {
                      const question =
                        messages
                          .filter((message) => message.role === 'visitor')
                          .slice(-1)[0]?.text ?? '';
                      addInquiry({
                        id: `inq-${Date.now()}`,
                        type: 'general',
                        fullName: '',
                        phone: '',
                        message: [question, handoffTranscript(messages, settings.name)]
                          .filter(Boolean)
                          .join('\n\n'),
                        createdAt: new Date().toISOString(),
                        status: 'new',
                        sourcePage: handoffLink.path,
                        topic: 'chat',
                      });
                      setDraftSaved(true);
                      track('chat_inquiry_draft', { path: handoffLink.path });
                    }}
                    className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-emerald/30 bg-white px-3 py-1.5 text-[10.5px] font-semibold text-emerald transition hover:bg-emerald hover:text-ivory disabled:opacity-60"
                  >
                    {draftSaved ? (lang === 'ar' ? 'حُفظ — المكتب سيراه' : 'Saved — the desk will see it') : (lang === 'ar' ? 'احفظ كاستفسار' : 'Save this as an inquiry')}
                  </button>
                )}
              </div>
            )}

            {showQuickReplies && (pageSuggestions.length > 0 || quickReplies.length > 0) && (
              <div className="space-y-2.5 pt-1.5">
                {pageSuggestions.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[9px] uppercase tracking-[0.16em] text-stone">
                      {lang === 'ar' ? 'في هذه الصفحة' : 'On this page'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {pageSuggestions.map((reply) => (
                        <button
                          key={reply}
                          type="button"
                          onClick={() => send(reply)}
                          className="rounded-full border border-emerald/20 bg-white px-2.5 py-1.5 text-[10.5px] font-medium text-emerald transition hover:border-emerald hover:bg-emerald hover:text-ivory"
                        >
                          {reply}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {quickReplies.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[9px] uppercase tracking-[0.16em] text-stone">
                      {lang === 'ar' ? 'أسئلة شائعة' : 'Popular questions'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {quickReplies.map((reply) => (
                        <button
                          key={reply}
                          type="button"
                          onClick={() => send(reply)}
                          className="rounded-full border border-emerald/20 bg-white px-2.5 py-1.5 text-[10.5px] font-medium text-emerald transition hover:border-emerald hover:bg-emerald hover:text-ivory"
                        >
                          {reply}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-hairline bg-white px-3 pb-2.5 pt-2.5">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                send();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                ref={inputRef}
                value={draft}
                maxLength={globalAi.maxInputChars}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={lang === 'ar' ? 'اسأل عن طائر أو بيت أو زيارة…' : 'Ask about a bird, habitat or visit…'}
                aria-label={lang === 'ar' ? 'رسالة إلى خدمة العملاء' : 'Message the concierge'}
                className="h-10 flex-1 rounded-full border border-hairline bg-ivory px-3.5 text-[12px] text-ink placeholder:text-stone/60 focus:border-emerald focus:outline-none focus:ring-2 focus:ring-emerald/10"
              />
              <button
                type="submit"
                disabled={!draft.trim() || thinking}
                aria-label={lang === 'ar' ? 'إرسال الرسالة' : 'Send message'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald text-ivory transition hover:bg-emerald-deep disabled:opacity-40"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <a
                href={waLink(waMessages.general())}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald transition hover:text-emerald-deep"
              >
                <WhatsAppIcon className="h-3 w-3" aria-hidden="true" />
                {lang === 'ar' ? 'واتساب أخصائي' : 'WhatsApp a specialist'}
              </a>
              <a
                href="/contact"
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-stone transition hover:text-emerald"
              >
                {lang === 'ar' ? 'احجز زيارة خاصة' : 'Book a private visit'}
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
        </AseelBirdProvider>
      )}
    </>
  );
}
