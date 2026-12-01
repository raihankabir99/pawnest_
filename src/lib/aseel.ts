/**
 * Aseel retrieval and guarded actions.
 *
 * The concierge answers from four grounded sources and cites each one, in this
 * order: the showroom record, the live catalogue (price/stock), the desk's
 * knowledge base, then the care journal. It never invents stock counts and it
 * refuses medical diagnosis outright — both are hard guardrails, not prompts.
 */
import { articles } from '../data/articles';
import { products } from '../data/products';
import { matchKnowledge, type BotEntry } from './botStore';
import { answerFromCatalog, type CatalogAnswer } from './catalogAnswers';
import { botTokens } from './botText';
import { formatSAR } from './format';
import {
  SHOWROOM,
  isVisitSlotAvailable,
  showroomHoursSummary,
  showroomStatusLine,
} from './showroom';

export type AseelSource = 'showroom' | 'catalog' | 'knowledge' | 'journal' | 'guard' | 'fallback';

export interface Citation {
  id: string;
  kind: Exclude<AseelSource, 'guard' | 'fallback'>;
  label: string;
}

export interface AseelAction {
  kind: 'visit' | 'order' | 'whatsapp';
  href: string;
  label: string;
}

export interface AseelAnswer {
  text: string;
  citations: Citation[];
  entryId?: string;
  source: AseelSource;
  action?: AseelAction;
}

// Diagnosis, medicine and treatment only. Asking whether the shop has a vet, or
// what a handover health file contains, is a normal question and stays
// answerable — so the Arabic word for veterinary (بيطري) is deliberately absent
// here: it appeared in ordinary “do you have an avian vet?” questions and
// produced false refusals. Illness, medicine, dose, infection and the Arabic
// علاج (treatment) still refuse, which keeps the diagnosis guardrail intact.
const MEDICAL_INTENT =
  /(\bdiagnos|\bdisease|\bill\b|\bsick\b|\bmedicine|\bmedication|antibiotic|\bdose\b|\bdosage\b|infection|\bparasite|\bworm|\bbleed|broken wing|\bpoison|symptom|مرض|دواء|علاج)/i;

const SHOWROOM_INTENT =
  /(showroom|where are you|location|address|opening hours|opening times|\bhours\b|\bopen now\b|\bclose[sd]?\b|\bclosing\b|\btiming\b|directions|\bmap\b|عنوان|الموقع|ساعات|مفتوح|دوام)/i;

const VISIT_INTENT = /(book|visit|appointment|schedule|come see|tour|slot|زيارة|موعد|حجز)/i;
const ORDER_INTENT = /(order|checkout|bag|cart|delivery|deliver|payment|شراء|طلب|توصيل|الدفع)/i;

/**
 * Questions about the boutique's own rules. These are answered from the desk's
 * words first: the knowledge base *is* the policy, while the catalogue only
 * knows prices and counts.
 */
const POLICY_INTENT =
  /(return|refund|exchange|warranty|payment|mada|\bcard\b|\bcash\b|transfer|rehome|rescue|adopt|grooming|\bclip\b|deliver|delivery|shipping|policy|ضمان|استرجاع|استبدال|الدفع|توصيل|سياسة)/i;

const STOCK_PROMISE =
  /(in stock|available now|ready to ship|we have \d+|stock count|how many left|متوفر الآن)/i;


/**
 * Guardrail: a medical question never gets a diagnosis, a dose or a treatment
 * plan from a shop assistant. It gets a referral to the avian vet.
 */
export function medicalGuardrail(): string {
  return [
    'I cannot diagnose or recommend treatment for a bird — that needs an avian veterinarian who can examine it.',
    'If the bird is off its food, fluffed up, breathing heavily or bleeding, please contact your vet now rather than waiting for a reply here.',
    'I can share the showroom’s handover health standard, or put you in touch with a specialist on WhatsApp.',
  ].join('\n\n');
}

function showroomAnswer(): AseelAnswer {
  return {
    text: [
      `PawNest is at ${SHOWROOM.address.full}.`,
      `Opening hours — ${showroomHoursSummary()}.`,
      showroomStatusLine(),
      `Phone and WhatsApp: ${SHOWROOM.phone.local}. A private visit takes around 45 minutes.`,
    ].join('\n\n'),
    citations: [{ id: 'showroom', kind: 'showroom', label: 'Showroom record' }],
    source: 'showroom',
    action: { kind: 'visit', href: '/contact', label: 'Book a private visit' },
  };
}

/** One knowledge-base answer, with the route its question implies. */
function knowledgeAnswer(entry: BotEntry, text: string): AseelAnswer {
  return {
    text: entry.answer,
    citations: [{ id: entry.id, kind: 'knowledge', label: `Knowledge base · ${entry.question}` }],
    entryId: entry.id,
    source: 'knowledge',
    ...(VISIT_INTENT.test(text)
      ? { action: { kind: 'visit' as const, href: '/contact', label: 'Book a private visit' } }
      : ORDER_INTENT.test(text)
        ? { action: { kind: 'order' as const, href: '/cart', label: 'Review the bag' } }
        : {}),
  };
}

interface JournalHit {
  id: string;
  title: string;
  snippet: string;
  score: number;
}

/** Token overlap over the journal's title, excerpt and section headings. */
export function retrieveJournal(query: string, limit = 2): JournalHit[] {
  const tokens = botTokens(query).filter((token) => token.length > 3);
  if (tokens.length === 0) return [];
  const hits: JournalHit[] = [];
  for (const article of articles) {
    const titleTokens = new Set(botTokens(article.title.en));
    const bodyTokens = new Set(
      botTokens(
        [
          article.excerpt.en,
          article.category.en,
          ...article.sections.map((section) => `${section.heading.en} ${section.body.en}`),
          ...article.takeaways.map((item) => item.en),
        ].join(' '),
      ),
    );
    const titleList = [...titleTokens];
    const bodyList = [...bodyTokens];
    let score = 0;
    for (const token of tokens) {
      if (titleTokens.has(token)) score += 3;
      else if (token.length >= 4 && titleList.some((word) => word.startsWith(token))) score += 2;
      else if (bodyTokens.has(token)) score += 1;
      else if (token.length >= 4 && bodyList.some((word) => word.startsWith(token))) score += 1;
    }
    if (score < 1) continue;
    const section = article.sections.find((item) =>
      botTokens(item.body.en).some((token) => tokens.includes(token)),
    );
    const snippet = (section?.body.en ?? article.excerpt.en).replace(/\s+/g, ' ').trim();
    hits.push({
      id: article.id,
      title: article.title.en,
      snippet: snippet.length > 320 ? `${snippet.slice(0, 317)}…` : snippet,
      score,
    });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

function catalogCitation(catalog: CatalogAnswer): Citation[] {
  return [
    {
      id: catalog.entryId,
      kind: 'catalog',
      label: `Catalogue · ${catalog.subjects.slice(0, 3).join(', ') || 'listing'}`,
    },
  ];
}

/** Adds the stock guardrail to any answer that touches availability. */
function guardStockText(text: string): string {
  if (!STOCK_PROMISE.test(text)) return text;
  return `${text}\n\nStock is confirmed by a specialist before handover — this page is not a live inventory promise.`;
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

function parseTimeOfDay(text: string): { hours: number; minutes: number } | null {
  const match =
    text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) ?? text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const meridiem = (match[3] ?? '').toLowerCase();
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

/**
 * Reads the date (and time, when one is given) out of a natural visit question.
 * `Date.parse` needs the whole string to look like a date, so “can I come on
 * 2026-12-01 at 4 PM?” used to skip the guarded slot check entirely.
 */
export function parseVisitTime(text: string, now: Date = new Date()): Date | null {
  const time = parseTimeOfDay(text);

  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const date = new Date(
      Number(iso[1]),
      Number(iso[2]) - 1,
      Number(iso[3]),
      time?.hours ?? 12,
      time?.minutes ?? 0,
      0,
      0,
    );
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (/\btomorrow\b/i.test(text)) {
    const date = new Date(now);
    date.setDate(date.getDate() + 1);
    date.setHours(time?.hours ?? 12, time?.minutes ?? 0, 0, 0);
    return date;
  }

  // “1 December 2026”, “1 Dec”, “Tuesday 1 December at 4 PM”.
  const words = text.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?(?:\s+(\d{4}))?/);
  if (!words) return null;
  const month = MONTHS.findIndex((name) =>
    name.startsWith(words[2].toLowerCase().slice(0, Math.min(3, words[2].length))),
  );
  if (month < 0) return null;
  const day = Number(words[1]);
  if (!Number.isFinite(day) || day < 1 || day > 31) return null;
  const year = words[3] ? Number(words[3]) : now.getFullYear();
  let date = new Date(year, month, day, time?.hours ?? 12, time?.minutes ?? 0, 0, 0);
  // A day and month without a year means the next time that date comes round.
  if (!words[3] && date.getTime() < now.getTime() - 86_400_000) {
    date = new Date(year + 1, month, day, time?.hours ?? 12, time?.minutes ?? 0, 0, 0);
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface AseelOptions {
  /** Admin automation switch for the guarded slot check. On unless disabled. */
  visitSlots?: boolean;
}

/**
 * The single answer path used by the chat widget. Returns `null` when nothing
 * is grounded enough, so the caller keeps its human-handoff fallback.
 */
export function answerWithAseel(
  query: string,
  knowledge: BotEntry[],
  now: Date = new Date(),
  options: AseelOptions = {},
): AseelAnswer | null {
  const text = query.trim();
  if (!text) return null;

  if (MEDICAL_INTENT.test(text)) {
    return { text: medicalGuardrail(), citations: [], source: 'guard' };
  }

  if (SHOWROOM_INTENT.test(text)) return showroomAnswer();

  // A clear policy question reads best in the desk's own words, so a
  // knowledge-base hit wins over the catalogue here. Price and stock questions
  // still go to the catalogue first, below.
  const entry = matchKnowledge(text, knowledge);
  if (entry && POLICY_INTENT.test(text)) return knowledgeAnswer(entry, text);

  const catalog = answerFromCatalog(text);
  if (catalog) {
    return {
      text: guardStockText(catalog.text),
      citations: catalogCitation(catalog),
      entryId: catalog.entryId,
      source: 'catalog',
    };
  }

  // Guarded stock lookup: only a catalogue match answers, and the text never
  // promises live availability.
  if (/(\bstock\b|\bavailable\b|in stock|how many|مخزون|متوفر)/i.test(text)) {
    const lookup = lookupStock(text);
    if (lookup.found) {
      return {
        text: lookup.text,
        citations: lookup.citation ? [lookup.citation] : [],
        source: 'catalog',
        action: { kind: 'order', href: '/cart', label: 'Review the bag' },
      };
    }
  }

  // Guarded slot check: a date/time in a visit question is verified against the
  // same hours table the booking chips use.
  if (VISIT_INTENT.test(text) && options.visitSlots !== false) {
    const visitAt = parseVisitTime(text, now);
    if (visitAt) {
      const check = checkVisitSlot(visitAt.toISOString(), now);
      return {
        text: check.text,
        citations: [{ id: 'showroom', kind: 'showroom', label: 'Showroom record' }],
        source: 'showroom',
        ...(check.available
          ? { action: { kind: 'visit' as const, href: '/contact', label: 'Request this slot' } }
          : {}),
      };
    }
  }

  if (entry) return knowledgeAnswer(entry, text);

  const journal = retrieveJournal(text);
  if (journal.length > 0) {
    const [first] = journal;
    return {
      text: [
        `From the care journal — “${first.title}”:`,
        first.snippet,
        'The full article is open on the Journal page, and a specialist can talk it through with your bird in mind.',
      ].join('\n\n'),
      citations: journal.map((hit) => ({
        id: hit.id,
        kind: 'journal' as const,
        label: `Care journal · ${hit.title}`,
      })),
      source: 'journal',
    };
  }

  return null;
}

/* ------------------------------------------------------------------ *
 * Guarded action helpers
 * ------------------------------------------------------------------ */

export interface StockLookup {
  found: boolean;
  label?: string;
  sku?: string;
  /** Catalogue count, framed as “on hand today”, never as a live promise. */
  onHand?: number;
  text: string;
  citation?: Citation;
}

/** Looks a product up by name, SKU or id; never claims live availability. */
export function lookupStock(query: string): StockLookup {
  const tokens = botTokens(query);
  const match =
    products.find((product) => product.sku.toLowerCase() === query.trim().toLowerCase()) ??
    products.find((product) =>
      botTokens(product.name.en).every((token) => tokens.includes(token)),
    ) ??
    products.find((product) => tokens.some((token) => botTokens(product.sku).includes(token)));

  if (!match) {
    return {
      found: false,
      text: 'I could not find that item in the catalogue. Send the SKU or a photo on WhatsApp and a specialist will check it for you.',
    };
  }

  const price = formatSAR(match.price);
  const count =
    match.stock > 0
      ? `${match.stock} on hand in the catalogue`
      : 'currently listed as out of stock';
  return {
    found: true,
    label: match.name.en,
    sku: match.sku,
    onHand: match.stock,
    text: `${match.name.en} (${match.sku}) is ${price} and ${count}. A specialist confirms stock before handover — the site is not a live inventory promise.`,
    citation: { id: match.id, kind: 'catalog', label: `Catalogue · ${match.name.en}` },
  };
}

export interface VisitSlotCheck {
  available: boolean;
  text: string;
}

/** Checks a proposed visit time against the showroom's own hours table. */
export function checkVisitSlot(iso: string, now: Date = new Date()): VisitSlotCheck {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) {
    return {
      available: false,
      text: `I could not read that time. The showroom is open ${showroomHoursSummary()}.`,
    };
  }
  if (!isVisitSlotAvailable(at, now)) {
    return {
      available: false,
      text: `That time is outside a bookable visit slot. The showroom is open ${showroomHoursSummary()}; a visit needs 45 clear minutes before closing.`,
    };
  }
  const label = at.toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  return {
    available: true,
    text: `${label} falls inside opening hours. Send the request from the visit form and the desk confirms it — nothing is reserved until they reply.`,
  };
}
