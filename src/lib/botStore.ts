/**
 * Aseel — the PawNest concierge bot.
 *
 * The bot is entirely local: its knowledge base, conversations and reply
 * settings live in one versioned record in `localStorage`, so the desk can
 * manage it, read every transcript and export it without a backend. Swapping
 * the driver for the remote persistence mirror is the only change a live
 * deployment needs.
 */
import { useSyncExternalStore } from 'react';
import { botTokens } from './botText';
import {
  mergeBotMisses,
  reconcileLocalOverrides,
  reconcileMascotLayers,
  reconcilePublicKnowledge,
} from './bot-sync.mjs';
import { SHOWROOM, showroomHoursSummary } from './showroom';

export { botTokens };

export const BOT_STORAGE_KEY = 'birdlovers.bot.v1';
export const BOT_SESSION_KEY = 'birdlovers.bot.session.v1';
const BOT_EVENT = 'birdlovers:bot';

export type BotCategory = 'Birds' | 'Habitats' | 'Orders' | 'Visits' | 'Care' | 'General';

export const BOT_CATEGORIES: BotCategory[] = [
  'Birds',
  'Habitats',
  'Orders',
  'Visits',
  'Care',
  'General',
];

export interface BotEntry {
  id: string;
  remoteId?: string;
  question: string;
  answer: string;
  keywords: string[];
  category: BotCategory;
  enabled: boolean;
  sample?: boolean;
}

export interface BotMessage {
  id: string;
  role: 'visitor' | 'bot';
  text: string;
  at: string;
  entryId?: string;
  /** Source labels shown under the answer — knowledge, catalogue or journal. */
  sources?: string[];
}

export interface BotConversation {
  id: string;
  startedAt: string;
  updatedAt: string;
  messages: BotMessage[];
  /** Set when the bot could not answer and the visitor was handed to a human. */
  needsHuman: boolean;
  resolved: boolean;
  entryIds: string[];
  sample?: boolean;
}

/**
 * A question Aseel could not match. Kept locally with the route it was asked
 * on, so the desk can see which pages produce dead ends and turn the best of
 * them into knowledge base entries.
 */
export interface BotMiss {
  id: string;
  query: string;
  at: string;
  path: string;
  /** Times the same question (same tokens) was asked. */
  count: number;
}

export interface BotSettings {
  enabled: boolean;
  name: string;
  tagline: string;
  welcome: string;
  fallback: string;
  handoff: string;
  quickReplies: string[];
  showLauncherLabel: boolean;
}

/**
 * How Aseel moves and reads the room. Everything here is live-editable from
 * the admin desk; the mascot reads the stored record on every hop.
 */
export type MascotReducedMotion = 'static' | 'gentle';
export type MascotIntensity = 'calm' | 'normal' | 'lively';

export interface MascotSettings {
  enabled: boolean;
  greet: boolean;
  chatter: boolean;
  peekaboo: boolean;
  sound: boolean;
  /** The recorded bird call in public/sounds, with the synth chirp as fallback. */
  voice: boolean;
  slideOnScroll: boolean;
  avoidContent: boolean;
  dwellSeconds: number;
  slideSeconds: number;
  peekAfterSeconds: number;
  chatterSeconds: number;
  /** Preferred bottom corner (mirrored for RTL) instead of any safe perch. */
  defaultCorner: boolean;
  /** Autonomous roaming. Idle gestures still play when this is off. */
  autonomous: boolean;
  /** Centre of the calm 10–60s gap between autonomous moves. */
  moveIntervalSeconds: number;
  /** Visitor drag. Turned off, the shell stays where the desk put it. */
  dragEnabled: boolean;
  /** How long a manually placed bird stays put. */
  manualHoldSeconds: number;
  /** Deliberate double-tap/two-click returns the bird home. */
  doubleTapReturn: boolean;
  /** How long it rests at home after a double-tap. */
  doubleTapHoldSeconds: number;
  /** Confirmed cart/review celebrations. */
  rewardAnimations: boolean;
  /** Speech bubbles. Off leaves the bird silent but interactive. */
  bubbles: boolean;
  /** Autonomous movement on phone-width viewports. */
  mobileMovement: boolean;
  /** What prefers-reduced-motion means: fully static, or gentle idle only. */
  reducedMotion: MascotReducedMotion;
  /** Gesture frequency for idle flourishes and travel. */
  animationIntensity: MascotIntensity;
}

export interface BotState {
  version: 1;
  settings: BotSettings;
  mascot: MascotSettings;
  knowledge: BotEntry[];
  conversations: BotConversation[];
  misses: BotMiss[];
  seededAt: string | null;
}

const nowIso = (): string => new Date().toISOString();
const uid = (prefix: string): string => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const DEFAULT_SETTINGS: BotSettings = {
  enabled: true,
  name: 'Aseel',
  tagline: 'PawNest concierge',
  welcome:
    "Hello, I'm Aseel — the PawNest concierge. Ask me about a species, a habitat, delivery or a showroom visit. Everything here is answered in English.",
  fallback:
    "I'm not certain about that one, and I would rather not guess. Let me pass you to a specialist who can answer properly.",
  handoff:
    'A specialist replies within one showroom day. You can also book a private visit at the Al Hofuf showroom.',
  quickReplies: [
    'Which bird suits me?',
    'Showroom hours',
    'Do you deliver?',
    'How much is an African Grey?',
  ],
  showLauncherLabel: true,
};

export const DEFAULT_MASCOT_SETTINGS: MascotSettings = {
  enabled: true,
  greet: true,
  chatter: true,
  peekaboo: true,
  sound: true,
  voice: true,
  slideOnScroll: false,
  avoidContent: true,
  dwellSeconds: 2.6,
  slideSeconds: 1.5,
  peekAfterSeconds: 9,
  chatterSeconds: 55,
  defaultCorner: true,
  autonomous: true,
  moveIntervalSeconds: 20,
  dragEnabled: true,
  manualHoldSeconds: 60,
  doubleTapReturn: true,
  doubleTapHoldSeconds: 30,
  rewardAnimations: true,
  bubbles: true,
  mobileMovement: true,
  reducedMotion: 'static',
  animationIntensity: 'normal',
};

/* ------------------------------------------------------------------
 * Mascot configuration — three layers, deliberately separate
 *
 *  1. DEFAULT_MASCOT_SETTINGS — built-in fallback if nothing else loads.
 *  2. public/mascot.config.json — the configuration shipped with the build.
 *     It reaches every visitor and can only change with a deploy.
 *  3. MASCOT_OVERRIDES_KEY (localStorage) — the admin's own browser preview.
 *     It never affects visitors; only what is committed to the JSON does.
 * ------------------------------------------------------------------ */

export const MASCOT_OVERRIDES_KEY = 'birdlovers.mascot.overrides.v1';
export const MASCOT_OVERRIDES_META_KEY = 'birdlovers.mascot.overrides.meta.v1';
export const MASCOT_REMOTE_KEY = 'birdlovers.mascot.remote.v1';
export const MASCOT_HOME_KEY = 'birdlovers.mascot.homeRequest.v1';
export const MASCOT_HOME_EVENT = 'pawnest:mascot-home';
const MASCOT_MIGRATED_KEY = 'birdlovers.mascot.migrated.v1';
export const MASCOT_CONFIG_FILE = 'public/mascot.config.json';

const MASCOT_FLAGS = [
  'enabled',
  'greet',
  'chatter',
  'peekaboo',
  'sound',
  'voice',
  'slideOnScroll',
  'avoidContent',
  'defaultCorner',
  'autonomous',
  'dragEnabled',
  'doubleTapReturn',
  'rewardAnimations',
  'bubbles',
  'mobileMovement',
] as const;

const MASCOT_NUMBER_BOUNDS = {
  dwellSeconds: [1, 6],
  slideSeconds: [0.6, 2.5],
  peekAfterSeconds: [5, 40],
  chatterSeconds: [20, 180],
  moveIntervalSeconds: [10, 60],
  manualHoldSeconds: [10, 300],
  doubleTapHoldSeconds: [5, 120],
} as const;

const MASCOT_ENUMS = {
  reducedMotion: ['static', 'gentle'],
  animationIntensity: ['calm', 'normal', 'lively'],
} as const;

type MascotEnumKey = keyof typeof MASCOT_ENUMS;

type MascotNumberKey = keyof typeof MASCOT_NUMBER_BOUNDS;

let globalMascot: Partial<MascotSettings> = {};
let localOverrides: Partial<MascotSettings> = {};
let overridesUpdatedAt = '';
// The desk's shared settings. Layered under active local preview overrides,
// which are reconciled whenever a newer remote config is pulled or published.
let remoteMascot: Partial<MascotSettings> = {};
let remoteUpdatedAt = '';
let remoteHomeRequestAt = '';
let configReady = false;
let configLoading: Promise<void> | null = null;
let hasShippedConfig = false;

const clampNumber = (value: number, min: number, max: number): number =>
  Math.round(Math.min(Math.max(value, min), max) * 100) / 100;

/** Accepts any JSON and keeps only known, in-range values. */
export function sanitiseMascot(input: unknown): Partial<MascotSettings> {
  if (!input || typeof input !== 'object') return {};
  const raw = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of MASCOT_FLAGS) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key];
  }
  for (const key of Object.keys(MASCOT_NUMBER_BOUNDS) as MascotNumberKey[]) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      const [min, max] = MASCOT_NUMBER_BOUNDS[key];
      out[key] = clampNumber(value, min, max);
    }
  }
  for (const key of Object.keys(MASCOT_ENUMS) as MascotEnumKey[]) {
    const value = raw[key];
    const allowed: readonly string[] = MASCOT_ENUMS[key];
    if (typeof value === 'string' && allowed.includes(value)) out[key] = value;
  }
  return out as Partial<MascotSettings>;
}

/** Effective settings: built-in defaults, then shipped file, then remote, then active overrides. */
function materialiseMascot(): MascotSettings {
  return sanitiseMascot(
    reconcileMascotLayers({
      defaults: DEFAULT_MASCOT_SETTINGS,
      shipped: globalMascot,
      remote: remoteMascot,
      localOverrides,
    }),
  ) as MascotSettings;
}

function readOverrides(): Partial<MascotSettings> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(MASCOT_OVERRIDES_KEY);
    return raw ? sanitiseMascot(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

function readOverridesUpdatedAt(): string {
  if (!isBrowser()) return '';
  try {
    const raw = window.localStorage.getItem(MASCOT_OVERRIDES_META_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { updatedAt?: unknown };
    return typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : '';
  } catch {
    return '';
  }
}

function writeOverrides(): void {
  if (!isBrowser()) return;
  try {
    if (Object.keys(localOverrides).length === 0) {
      window.localStorage.removeItem(MASCOT_OVERRIDES_KEY);
      window.localStorage.removeItem(MASCOT_OVERRIDES_META_KEY);
    } else {
      window.localStorage.setItem(MASCOT_OVERRIDES_KEY, JSON.stringify(localOverrides));
      if (overridesUpdatedAt) {
        window.localStorage.setItem(
          MASCOT_OVERRIDES_META_KEY,
          JSON.stringify({ updatedAt: overridesUpdatedAt }),
        );
      }
    }
  } catch {
    /* quota or private mode: the preview still applies in memory */
  }
}

/**
 * Older builds stored the whole mascot object inside the bot record. Keep any
 * value the desk had actually changed as an explicit override, once.
 */
function migrateLegacyMascot(): void {
  if (!isBrowser()) return;
  try {
    // Runs once per browser. Without the marker, a reset would look like an
    // un-migrated record and quietly rebuild the overrides it just cleared.
    if (window.localStorage.getItem(MASCOT_MIGRATED_KEY)) return;
    const finish = (): void => window.localStorage.setItem(MASCOT_MIGRATED_KEY, '1');
    if (window.localStorage.getItem(MASCOT_OVERRIDES_KEY)) {
      finish();
      return;
    }
    const raw = window.localStorage.getItem(BOT_STORAGE_KEY);
    if (!raw) {
      finish();
      return;
    }
    const stored = (JSON.parse(raw) as Partial<BotState>).mascot;
    if (!stored) {
      finish();
      return;
    }
    const diff: Record<string, unknown> = {};
    for (const key of MASCOT_FLAGS) {
      if (stored[key] !== DEFAULT_MASCOT_SETTINGS[key]) diff[key] = stored[key];
    }
    for (const key of Object.keys(MASCOT_NUMBER_BOUNDS) as MascotNumberKey[]) {
      if (stored[key] !== DEFAULT_MASCOT_SETTINGS[key]) diff[key] = stored[key];
    }
    if (Object.keys(diff).length > 0) {
      localOverrides = sanitiseMascot(diff);
      writeOverrides();
    }
    finish();
  } catch {
    /* a corrupt record simply means defaults */
  }
}

/**
 * Load the shipped configuration once, then rebuild the store from it.
 * Always resolves — a missing or broken file falls back to the built-ins.
 */
export function loadMascotConfig(): Promise<void> {
  if (configLoading) return configLoading;
  configLoading = (async () => {
    if (isBrowser()) {
      localOverrides = readOverrides();
      overridesUpdatedAt = readOverridesUpdatedAt();
      const cachedRemote = readRemoteMascotCache();
      remoteMascot = cachedRemote.settings;
      remoteUpdatedAt = cachedRemote.updatedAt;
      remoteHomeRequestAt = cachedRemote.homeRequestAt;
      migrateLegacyMascot();
      localOverrides = sanitiseMascot(
        reconcileLocalOverrides({
          localOverrides,
          overridesUpdatedAt,
          remoteMascot,
          remoteUpdatedAt,
        }),
      );
      if (Object.keys(localOverrides).length === 0) overridesUpdatedAt = '';
      writeOverrides();
    }
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 2000);
      const response = await fetch(`${import.meta.env.BASE_URL}mascot.config.json`, {
        signal: controller.signal,
        cache: 'no-cache',
        headers: { accept: 'application/json' },
      });
      window.clearTimeout(timeout);
      if (response.ok) {
        globalMascot = sanitiseMascot(await response.json());
        hasShippedConfig = true;
      }
    } catch {
      globalMascot = {};
    }
    configReady = true;
    cache = null;
    const next = readBotState();
    if (!isBrowser()) return;
    try {
      window.localStorage.setItem(BOT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
    window.dispatchEvent(new CustomEvent(BOT_EVENT));
  })();
  return configLoading;
}

/** False until the shipped file has settled, so the bird never flashes early. */
export function useMascotConfigReady(): boolean {
  return useSyncExternalStore(subscribeBot, () => configReady, () => true);
}

/** Keys the admin has overridden in this browser (never visitor-facing). */
export function mascotOverrideKeys(): Array<keyof MascotSettings> {
  return Object.keys(localOverrides) as Array<keyof MascotSettings>;
}

/** True when public/mascot.config.json was found and parsed. */
export function mascotConfigIsShipped(): boolean {
  return hasShippedConfig;
}

const SEED_KNOWLEDGE: BotEntry[] = [
  {
    id: 'kb-first-bird',
    question: 'Which bird is right for a first-time keeper?',
    answer:
      'For a first bird, start with a hand-raised cockatiel, Senegal parrot or sun conure. They are social, forgiving of routine mistakes and live comfortably in a home-sized habitat. Tell me how much daily time you have and whether the home is quiet, and I will narrow it down — or open the bird matcher on the Birds page for a three-question recommendation.',
    keywords: ['first bird', 'beginner', 'start', 'new keeper', 'which bird', 'recommend', 'suits me', 'easy', 'أول طائر', 'مبتدئ', 'بداية', 'أي طائر', 'يناسب', 'توصية'],
    category: 'Birds',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-african-grey-price',
    question: 'How much is an African Grey?',
    answer:
      'A Congo African Grey starts at SAR 8,500. The handover includes a full veterinary exam, blood and feather analysis, a written health report and a starter nutrition pack. Every bird is inquiry-only, so the final figure is confirmed in person at the showroom.',
    keywords: ['african grey', 'grey', 'congo', 'price', 'cost', 'how much', 'budget', 'رمادي', 'أفريقي', 'سعر', 'كم', 'تكلفة'],
    category: 'Birds',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-availability',
    question: 'Are the birds available to buy online?',
    answer:
      'Birds are never sold through a checkout. Each one is listed for private inquiry so we can meet you, confirm the home, and match temperament before handover. Supplies, habitats and food can be ordered normally through the bag and WhatsApp.',
    keywords: ['available', 'buy online', 'in stock', 'purchase', 'checkout', 'order a bird', 'متوفر', 'شراء', 'عبر الموقع', 'طلب طائر'],
    category: 'Birds',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-handraised',
    question: 'Are the parrots hand-raised and tame?',
    answer:
      'Yes. Every parrot in the collection is hand-raised and socialised before it is listed. The care file records how it was raised, what it eats and how it reacts to handling. We always recommend an introduction visit so you can see the temperament yourself.',
    keywords: ['hand raised', 'tame', 'friendly', 'socialised', 'handle', 'pet', 'مربّى باليد', 'أليف', 'ودود', 'معالجة'],
    category: 'Birds',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-habitat-size',
    question: 'Which habitat size does my bird need?',
    answer:
      'As a rule: cockatiel from 60 cm wide, Senegal from 65 cm, sun conure from 70 cm, African Grey and Eclectus from 80–90 cm, and a macaw or cockatoo from 120–150 cm with daily flight time. Width matters more than height. The habitat pages list the species each piece is sized for.',
    keywords: ['habitat', 'cage', 'size', 'big', 'width', 'aviary', 'macaw cage', 'بيت', 'قفص', 'حجم', 'عرض', 'طيران'],
    category: 'Habitats',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-delivery',
    question: 'Do you deliver outside Al Hofuf?',
    answer:
      'Yes — we deliver supplies and habitats across Al Ahsa, Dammam, Khobar and Riyadh, with free delivery on larger orders. Live birds are handed over in person or delivered by a member of our team after the visit; they are never shipped as a parcel. Share your city and I will confirm the window.',
    keywords: ['delivery', 'deliver', 'shipping', 'outside', 'dammam', 'khobar', 'riyadh', 'city', 'area', 'توصيل', 'شحن', 'خارج', 'الدمام', 'الخبر', 'الرياض', 'مدينة'],
    category: 'Orders',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-ordering',
    question: 'How do I place an order?',
    answer:
      'Add what you need to the bag, enter your name and phone, then choose “Complete on WhatsApp”. The site prepares your order summary and gives you a reference such as PN-26-0001; nothing is charged online. A specialist confirms stock, delivery and payment with you in the chat.',
    keywords: ['place an order', 'how to order', 'checkout', 'whatsapp', 'bag', 'cart', 'buy', 'طلب', 'كيف أطلب', 'واتساب', 'حقيبة', 'شراء'],
    category: 'Orders',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-payment',
    question: 'What payment methods do you accept?',
    answer:
      'Bank transfer, mada and cash on collection at the Al Hofuf showroom. Card details are never entered on this site — the order is finalised with a specialist. For birds, a reservation deposit is agreed after the introduction visit.',
    keywords: ['payment', 'pay', 'mada', 'card', 'cash', 'transfer', 'deposit', 'دفع', 'مدى', 'بطاقة', 'نقد', 'تحويل', 'عربون'],
    category: 'Orders',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-showroom',
    question: 'Where is the showroom and when is it open?',
    answer: `PawNest is at ${SHOWROOM.address.full}. Opening hours — ${showroomHoursSummary()}. Reach the showroom on ${SHOWROOM.phone.local}; the visit page has the map pin, phone number and the private visit form — a standard visit takes around 45 minutes.`,
    keywords: ['showroom', 'location', 'where', 'address', 'hours', 'open', 'timing', 'visit', 'معرض', 'موقع', 'عنوان', 'ساعات', 'مفتوح', 'دوام', 'زيارة'],
    category: 'Visits',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-visit',
    question: 'Can I book a private showroom visit?',
    answer:
      'Of course. Private visits run in 45-minute slots so the birds stay calm. Bring the family if you like — we ask that children stay with an adult. Book through the Visit page or send a WhatsApp message and we will confirm the same day.',
    keywords: ['book', 'private visit', 'appointment', 'come see', 'schedule', 'tour', 'حجز', 'زيارة خاصة', 'موعد', 'جولة'],
    category: 'Visits',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-health',
    question: 'Do the birds come with health records?',
    answer:
      'Every bird is handed over with a veterinary exam, blood and feather analysis, and a written report. We also include a 14-day post-handover consultation with our avian vet, and the care file explains the diet and sleep routine it is used to.',
    keywords: ['health', 'vet', 'veterinary', 'record', 'certificate', 'sick', 'guarantee', 'صحة', 'طبيب', 'بيطري', 'ملف', 'شهادة', 'مريض', 'ضمان'],
    category: 'Care',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-food',
    question: 'What should I feed my parrot?',
    answer:
      'A balanced base is roughly 65% species pellets, 25% leafy greens and fruit, and 10% raw nuts — adjusted for the species. African Greys need particular attention to calcium and vitamin A. Our cold-pressed pellets and foraging mixes are on the Food & Nutrition shelf.',
    keywords: ['food', 'feed', 'diet', 'pellets', 'nutrition', 'eat', 'seed', 'nuts', 'غذاء', 'تغذية', 'حمية', 'حبيبات', 'مكسرات', 'أكل'],
    category: 'Care',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-grooming',
    question: 'Do you offer grooming or wing clipping?',
    answer:
      'We offer nail and beak checks, bathing guidance and feather-condition advice at the showroom. We do not clip wings as a routine service — flight is part of a bird’s wellbeing, and we will talk through the alternatives with you first.',
    keywords: ['grooming', 'nails', 'beak', 'clip', 'wings', 'bath', 'feathers', 'تشذيب', 'أظافر', 'منقار', 'أجنحة', 'حمام', 'ريش'],
    category: 'Care',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-returns',
    question: 'What is the returns policy?',
    answer:
      'Unopened care products and habitats can be returned within seven days with the receipt. Live birds are not returnable — instead we work with you on placement, diet and behaviour support so the match succeeds. If something is wrong with an order, message us with the reference and we will fix it.',
    keywords: ['return', 'refund', 'exchange', 'warranty', 'broken', 'damaged', 'إرجاع', 'استرداد', 'استبدال', 'ضمان', 'مكسور', 'تالف'],
    category: 'General',
    enabled: true,
    sample: true,
  },
  {
    id: 'kb-rehome',
    question: 'Do you take in birds that need rehoming?',
    answer:
      'Yes, on assessment. Send a short note with the species, age, health history and the reason for rehoming, and our team will arrange a conversation. Birds are never resold without a full veterinary check and a quarantine period.',
    keywords: ['rehome', 'rescue', 'adopt', 'give away', 'surrender', 'take my bird', 'إعادة توطين', 'إنقاذ', 'تبني', 'استلام طائر'],
    category: 'General',
    enabled: true,
    sample: true,
  },
];

function seededConversations(): BotConversation[] {
  const now = Date.now();
  const make = (
    id: string,
    minutesAgo: number,
    question: string,
    answer: string,
    entryId: string,
    needsHuman = false,
  ): BotConversation => {
    const startedAt = new Date(now - minutesAgo * 60000).toISOString();
    const repliedAt = new Date(now - minutesAgo * 60000 + 42000).toISOString();
    return {
      id,
      startedAt,
      updatedAt: repliedAt,
      needsHuman,
      resolved: !needsHuman,
      entryIds: [entryId],
      sample: true,
      messages: [
        { id: `${id}-m1`, role: 'bot', text: DEFAULT_SETTINGS.welcome, at: startedAt },
        { id: `${id}-m2`, role: 'visitor', text: question, at: startedAt },
        { id: `${id}-m3`, role: 'bot', text: answer, at: repliedAt, entryId },
      ],
    };
  };
  return [
    make(
      'bot-conv-sample-1',
      26,
      'Do you deliver to Dammam?',
      SEED_KNOWLEDGE.find((entry) => entry.id === 'kb-delivery')!.answer,
      'kb-delivery',
    ),
    make(
      'bot-conv-sample-2',
      180,
      'Which bird suits a quiet apartment?',
      SEED_KNOWLEDGE.find((entry) => entry.id === 'kb-first-bird')!.answer,
      'kb-first-bird',
    ),
    make(
      'bot-conv-sample-3',
      1450,
      'Can you source a palm-nut cockatoo?',
      DEFAULT_SETTINGS.fallback,
      'kb-fallback',
      true,
    ),
  ];
}

function seedState(): BotState {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS, quickReplies: [...DEFAULT_SETTINGS.quickReplies] },
    mascot: materialiseMascot(),
    knowledge: SEED_KNOWLEDGE.map((entry) => ({ ...entry, keywords: [...entry.keywords] })),
    conversations: seededConversations(),
    misses: [],
    seededAt: nowIso(),
  };
}

let cache: BotState | null = null;

/** One-time pass over stored chat data written before the PawNest rename. */
const BRAND_RENAMED_KEY = 'pawnest.brand.v1';

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

/** Rewrites the retired storefront name inside saved settings, knowledge and
 * conversations; values without it are passed through untouched. */
function rewriteBrandStrings<T>(value: T): T {
  if (typeof value === 'string') {
    return (value.includes('Bird Lovers') ? value.split('Bird Lovers').join('PawNest') : value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteBrandStrings(item)) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = rewriteBrandStrings(item);
    }
    return out as T;
  }
  return value;
}

function normalise(input: Partial<BotState> | null | undefined): BotState {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS, ...(input?.settings ?? {}) },
    // The stored mascot object is ignored on purpose: settings come from the
    // shipped file plus this browser's explicit overrides, so a returning
    // visitor never pins an old configuration over a redeploy.
    mascot: materialiseMascot(),
    knowledge: Array.isArray(input?.knowledge) ? input.knowledge : SEED_KNOWLEDGE,
    conversations: Array.isArray(input?.conversations) ? input.conversations : [],
    // Records written before the unanswered log existed simply have no misses.
    misses: Array.isArray(input?.misses) ? input.misses : [],
    seededAt: input?.seededAt ?? null,
  };
}

export function readBotState(): BotState {
  if (cache) return cache;
  if (!isBrowser()) {
    return (cache = {
      version: 1,
      settings: DEFAULT_SETTINGS,
      mascot: materialiseMascot(),
      knowledge: SEED_KNOWLEDGE,
      conversations: [],
      misses: [],
      seededAt: null,
    });
  }
  try {
    const raw = window.localStorage.getItem(BOT_STORAGE_KEY);
    if (!raw) {
      cache = seedState();
      window.localStorage.setItem(BOT_STORAGE_KEY, JSON.stringify(cache));
      return cache;
    }
    const migrated = window.localStorage.getItem(BRAND_RENAMED_KEY);
    const parsed = JSON.parse(raw) as Partial<BotState>;
    cache = normalise(migrated ? parsed : rewriteBrandStrings(parsed));
    if (!migrated) {
      window.localStorage.setItem(BRAND_RENAMED_KEY, '1');
      window.localStorage.setItem(BOT_STORAGE_KEY, JSON.stringify(cache));
    }
    return cache;
  } catch {
    return (cache = seedState());
  }
}

function persist(next: BotState): void {
  cache = next;
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(BOT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* quota or private mode: the session still works in memory */
  }
  window.dispatchEvent(new CustomEvent(BOT_EVENT));
}

export function subscribeBot(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  window.addEventListener(BOT_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(BOT_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function useBotState(): BotState {
  return useSyncExternalStore(subscribeBot, readBotState, readBotState);
}

/* ------------------------------------------------------------------
 * Session helpers
 * ------------------------------------------------------------------ */

export function readBotSession(): string | null {
  if (!isBrowser()) return null;
  try {
    return window.localStorage.getItem(BOT_SESSION_KEY);
  } catch {
    return null;
  }
}

export function writeBotSession(id: string | null): void {
  if (!isBrowser()) return;
  try {
    if (id) window.localStorage.setItem(BOT_SESSION_KEY, id);
    else window.localStorage.removeItem(BOT_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------
 * Matching
 * ------------------------------------------------------------------ */

/** Highest-scoring enabled answer, or null when nothing is confident enough. */
export function matchKnowledge(
  text: string,
  knowledge: BotEntry[] = readBotState().knowledge,
): BotEntry | null {
  const query = botTokens(text);
  if (query.length === 0) return null;
  const joined = ` ${query.join(' ')} `;
  let best: BotEntry | null = null;
  let bestScore = 0;

  for (const entry of knowledge) {
    if (!entry.enabled) continue;
    const keywordPhrases = entry.keywords.map((keyword) => keyword.toLowerCase());
    const keywordWords = keywordPhrases.flatMap((keyword) => botTokens(keyword));
    const questionWords = botTokens(entry.question);
    let score = 0;

    for (const word of query) {
      if (keywordWords.includes(word)) score += 3;
      else if (word.length > 3 && keywordWords.some((keyword) => keyword.startsWith(word))) score += 2;
      else if (questionWords.includes(word)) score += 1;
    }
    for (const phrase of keywordPhrases) {
      const phraseTokens = botTokens(phrase);
      if (phraseTokens.length > 1 && joined.includes(` ${phraseTokens.join(' ')} `)) {
        score += 4;
      }
    }
    if (entry.category.toLowerCase() === query[0]) score += 1;

    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  return bestScore >= 3 ? best : null;
}

/* ------------------------------------------------------------------
 * Conversations
 * ------------------------------------------------------------------ */

function withConversation(
  state: BotState,
  id: string,
  update: (conversation: BotConversation) => BotConversation,
): BotState {
  return {
    ...state,
    conversations: state.conversations.map((conversation) =>
      conversation.id === id ? update(conversation) : conversation,
    ),
  };
}

export function createBotConversation(lang: 'en' | 'ar' = 'en'): BotConversation {
  const state = readBotState();
  const at = nowIso();
  const welcome =
    lang === 'ar'
      ? 'أهلاً، أنا أصيل — مساعد PawNest. اسألني عن أنواع الطيور أو البيوت أو التوصيل أو زيارة المعرض.'
      : state.settings.welcome;
  const conversation: BotConversation = {
    id: uid('bot-conv'),
    startedAt: at,
    updatedAt: at,
    messages: [
      {
        id: uid('bot-msg'),
        role: 'bot',
        text: welcome,
        at,
      },
    ],
    needsHuman: false,
    resolved: false,
    entryIds: [],
  };
  persist({ ...state, conversations: [conversation, ...state.conversations].slice(0, 120) });
  writeBotSession(conversation.id);
  return conversation;
}

export function appendBotMessage(
  conversationId: string,
  message: Omit<BotMessage, 'id' | 'at'>,
): void {
  const state = readBotState();
  const at = nowIso();
  const full: BotMessage = { ...message, id: uid('bot-msg'), at };
  persist(
    withConversation(state, conversationId, (conversation) => ({
      ...conversation,
      updatedAt: at,
      messages: [...conversation.messages, full].slice(-60),
      entryIds:
        full.entryId && !conversation.entryIds.includes(full.entryId)
          ? [...conversation.entryIds, full.entryId]
          : conversation.entryIds,
      needsHuman:
        conversation.needsHuman || (full.role === 'bot' && full.entryId === undefined),
    })),
  );
}

export function flagHumanHandoff(conversationId: string): void {
  const state = readBotState();
  persist(
    withConversation(state, conversationId, (conversation) => ({
      ...conversation,
      needsHuman: true,
      updatedAt: nowIso(),
    })),
  );
}

export function setConversationResolved(conversationId: string, resolved: boolean): void {
  const state = readBotState();
  persist(
    withConversation(state, conversationId, (conversation) => ({
      ...conversation,
      resolved,
      updatedAt: nowIso(),
    })),
  );
}

export function deleteBotConversation(id: string): void {
  const state = readBotState();
  persist({
    ...state,
    conversations: state.conversations.filter((conversation) => conversation.id !== id),
  });
  if (readBotSession() === id) writeBotSession(null);
}

export function clearBotConversations(): void {
  const state = readBotState();
  persist({ ...state, conversations: [] });
  writeBotSession(null);
}

/**
 * Adds transcripts pulled from the shared inbox, newest first. Existing local
 * rows win, so a desk refresh never overwrites a conversation this kiosk is
 * still writing to.
 */
export function mergeCloudConversations(conversations: BotConversation[]): void {
  if (conversations.length === 0) return;
  const state = readBotState();
  const byId = new Map<string, BotConversation>();
  for (const conversation of state.conversations) {
    byId.set(conversation.id, conversation);
  }
  for (const remote of conversations) {
    const local = byId.get(remote.id);
    if (!local) {
      byId.set(remote.id, remote);
      continue;
    }
    const seenMsgIds = new Set(local.messages.map((message) => message.id));
    const mergedMessages = [
      ...local.messages,
      ...remote.messages.filter((message) => !seenMsgIds.has(message.id)),
    ].sort((a, b) => a.at.localeCompare(b.at));
    const entryIds = Array.from(new Set([...local.entryIds, ...remote.entryIds]));
    byId.set(remote.id, {
      ...local,
      updatedAt: remote.updatedAt > local.updatedAt ? remote.updatedAt : local.updatedAt,
      needsHuman: local.needsHuman || remote.needsHuman,
      resolved: local.resolved || remote.resolved,
      messages: mergedMessages.slice(-60),
      entryIds,
    });
  }
  const merged = [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  persist({ ...state, conversations: merged.slice(0, 120) });
}

/* ------------------------------------------------------------------
 * Unanswered questions
 * ------------------------------------------------------------------ */

const MAX_MISSES = 80;

/** Same question asked differently should collapse into one row. */
export function missKey(query: string): string {
  const tokens = botTokens(query);
  return tokens.length > 0 ? tokens.join(' ') : query.trim().toLowerCase();
}

/** Records a fallback question together with the page it was asked on. */
export function recordBotMiss(query: string, path = '/'): void {
  const text = query.trim().slice(0, 240);
  if (!text) return;
  const state = readBotState();
  const key = missKey(text);
  const at = nowIso();
  const existing = state.misses.find((miss) => missKey(miss.query) === key);
  const misses = existing
    ? state.misses.map((miss) =>
        miss.id === existing.id ? { ...miss, count: miss.count + 1, at, path } : miss,
      )
    : [{ id: uid('miss'), query: text, at, path, count: 1 }, ...state.misses];
  persist({ ...state, misses: misses.slice(0, MAX_MISSES) });
}

export interface BotMissGroup {
  key: string;
  query: string;
  count: number;
  lastAt: string;
  path: string;
  ids: string[];
}

/** Grouped misses, most-asked first — the admin's "Top unanswered" list. */
export function topUnanswered(state: BotState = readBotState(), limit = 8): BotMissGroup[] {
  const groups = new Map<string, BotMissGroup>();
  for (const miss of state.misses) {
    const key = missKey(miss.query);
    const current = groups.get(key);
    if (current) {
      groups.set(key, {
        ...current,
        count: current.count + miss.count,
        lastAt: miss.at > current.lastAt ? miss.at : current.lastAt,
        path: miss.at > current.lastAt ? miss.path : current.path,
        ids: [...current.ids, miss.id],
      });
    } else {
      groups.set(key, {
        key,
        query: miss.query,
        count: miss.count,
        lastAt: miss.at,
        path: miss.path,
        ids: [miss.id],
      });
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt))
    .slice(0, limit);
}

/** Removing a group once it has been turned into an answer. */
export function resolveBotMiss(key: string): void {
  const state = readBotState();
  persist({
    ...state,
    misses: state.misses.filter((miss) => missKey(miss.query) !== key),
  });
  notifyMissResolve(key);
}

export function deleteBotMiss(id: string): void {
  const state = readBotState();
  const target = state.misses.find((miss) => miss.id === id);
  persist({ ...state, misses: state.misses.filter((miss) => miss.id !== id) });
  if (target) notifyMissResolve(missKey(target.query));
}

export function clearBotMisses(): void {
  const state = readBotState();
  persist({ ...state, misses: [] });
  notifyMissClear();
}

/** Merges unresolved questions pulled from the shared database without doubling counts. */
export function mergeCloudMisses(misses: BotMiss[]): void {
  const state = readBotState();
  const merged = mergeBotMisses(state.misses, misses, missKey, MAX_MISSES);
  persist({ ...state, misses: merged });
}

/* ------------------------------------------------------------------
 * Miss & Knowledge sync handlers
 * ------------------------------------------------------------------ */

export interface MissMutationHandlers {
  onResolve?: (tokenKey: string) => void | Promise<unknown>;
  onClear?: () => void | Promise<unknown>;
}

let missHandlers: MissMutationHandlers = {};

export function setMissMutationHandlers(handlers: MissMutationHandlers): void {
  missHandlers = handlers;
}

function notifyMissResolve(tokenKey: string): void {
  try {
    void missHandlers.onResolve?.(tokenKey);
  } catch {
    /* ignore */
  }
}

function notifyMissClear(): void {
  try {
    void missHandlers.onClear?.();
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------
 * Knowledge base
 * ------------------------------------------------------------------ */

export interface BotEntryInput {
  question: string;
  answer: string;
  keywords: string[];
  category: BotCategory;
  enabled?: boolean;
}

type KnowledgeSyncHandler = (entries: BotEntry[]) => void;

export interface KnowledgeMutationHandlers {
  onSave?: (entry: BotEntry, sortOrder: number) => void | Promise<{ ok: boolean; remoteId?: string; error?: string }>;
  onDelete?: (entry: BotEntry) => void | Promise<{ ok: boolean; error?: string }>;
}

let knowledgeSync: KnowledgeSyncHandler | null = null;
let knowledgeMutationHandlers: KnowledgeMutationHandlers = {};

/** Registered by `cloud.ts` so staff edits also land in the shared base. */
export function setKnowledgeSyncHandler(handler: KnowledgeSyncHandler | null): void {
  knowledgeSync = handler;
}

export function setKnowledgeMutationHandlers(handlers: KnowledgeMutationHandlers): void {
  knowledgeMutationHandlers = handlers;
}

function notifyKnowledgeSave(entry: BotEntry, sortOrder: number): void {
  if (knowledgeMutationHandlers.onSave) {
    try {
      void Promise.resolve(knowledgeMutationHandlers.onSave(entry, sortOrder)).then((result) => {
        if (result && result.ok && result.remoteId && entry.remoteId !== result.remoteId) {
          setBotEntryRemoteId(entry.id, result.remoteId);
        }
      });
      return;
    } catch {
      /* a failed push must never lose the local edit */
    }
  }
  if (!knowledgeSync) return;
  try {
    knowledgeSync(readBotState().knowledge);
  } catch {
    /* a failed push must never lose the local edit */
  }
}

function notifyKnowledgeDelete(entry: BotEntry): void {
  if (knowledgeMutationHandlers.onDelete) {
    try {
      void knowledgeMutationHandlers.onDelete(entry);
      return;
    } catch {
      /* ignore */
    }
  }
}

export function setBotEntryRemoteId(id: string, remoteId: string): void {
  if (!remoteId) return;
  const state = readBotState();
  let changed = false;
  const knowledge = state.knowledge.map((entry) => {
    if (entry.id !== id || entry.remoteId === remoteId) return entry;
    changed = true;
    return { ...entry, remoteId };
  });
  if (changed) persist({ ...state, knowledge });
}

export function addBotEntry(input: BotEntryInput): BotEntry {
  const state = readBotState();
  const entry: BotEntry = {
    id: uid('kb'),
    question: input.question.trim(),
    answer: input.answer.trim(),
    keywords: input.keywords.map((keyword) => keyword.trim()).filter(Boolean),
    category: input.category,
    enabled: input.enabled ?? true,
  };
  persist({ ...state, knowledge: [entry, ...state.knowledge] });
  notifyKnowledgeSave(entry, 0);
  return entry;
}

export function updateBotEntry(id: string, patch: Partial<BotEntryInput>): BotEntry | null {
  const state = readBotState();
  let updated: BotEntry | null = null;
  let sortOrder = 0;
  const knowledge = state.knowledge.map((entry, index) => {
    if (entry.id !== id) return entry;
    sortOrder = index;
    updated = {
      ...entry,
      ...patch,
      question: patch.question !== undefined ? patch.question.trim() : entry.question,
      answer: patch.answer !== undefined ? patch.answer.trim() : entry.answer,
      keywords: patch.keywords
        ? patch.keywords.map((keyword) => keyword.trim()).filter(Boolean)
        : entry.keywords,
    };
    return updated;
  });
  persist({ ...state, knowledge });
  if (updated) notifyKnowledgeSave(updated, sortOrder);
  return updated;
}

export function toggleBotEntry(id: string): BotEntry | null {
  const state = readBotState();
  let updated: BotEntry | null = null;
  let sortOrder = 0;
  const knowledge = state.knowledge.map((entry, index) => {
    if (entry.id !== id) return entry;
    sortOrder = index;
    updated = { ...entry, enabled: !entry.enabled };
    return updated;
  });
  persist({ ...state, knowledge });
  if (updated) notifyKnowledgeSave(updated, sortOrder);
  return updated;
}

export function deleteBotEntry(id: string): BotEntry | null {
  const state = readBotState();
  const removed = state.knowledge.find((entry) => entry.id === id) ?? null;
  persist({ ...state, knowledge: state.knowledge.filter((entry) => entry.id !== id) });
  if (removed) notifyKnowledgeDelete(removed);
  return removed;
}

/**
 * Replaces the knowledge base with the shared database's entries after a staff
 * refresh. `null` leaves the local base untouched; non-empty replaces it.
 */
export function replaceKnowledge(entries: BotEntry[]): void {
  if (entries.length === 0) return;
  const state = readBotState();
  persist({ ...state, knowledge: entries });
}

/**
 * Applies active public knowledge-base entries pulled from Supabase, removing
 * any disabled entries while preserving local seed fallback when offline/unseeded.
 */
export function applyPublicKnowledge(remoteActive: BotEntry[] | null): void {
  const state = readBotState();
  const next = reconcilePublicKnowledge(state.knowledge, remoteActive);
  if (next !== state.knowledge) {
    persist({ ...state, knowledge: next });
  }
}

export function updateBotSettings(patch: Partial<BotSettings>): void {
  const state = readBotState();
  persist({ ...state, settings: { ...state.settings, ...patch } });
}

/** Admin preview only — recorded as an override for this browser until published. */
export function updateMascotSettings(patch: Partial<MascotSettings>): void {
  localOverrides = { ...localOverrides, ...sanitiseMascot(patch) };
  overridesUpdatedAt = nowIso();
  writeOverrides();
  const state = readBotState();
  persist({ ...state, mascot: materialiseMascot() });
}

/** Cached copy of the shared settings, so a storefront survives an offline load. */
export function readRemoteMascotCache(): {
  settings: Partial<MascotSettings>;
  homeRequestAt: string;
  updatedAt: string;
} {
  if (!isBrowser()) return { settings: {}, homeRequestAt: '', updatedAt: '' };
  try {
    const raw = window.localStorage.getItem(MASCOT_REMOTE_KEY);
    if (!raw) return { settings: {}, homeRequestAt: '', updatedAt: '' };
    const parsed = JSON.parse(raw) as {
      settings?: unknown;
      homeRequestAt?: unknown;
      updatedAt?: unknown;
    };
    return {
      settings: sanitiseMascot(parsed?.settings),
      homeRequestAt: typeof parsed?.homeRequestAt === 'string' ? parsed.homeRequestAt : '',
      updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return { settings: {}, homeRequestAt: '', updatedAt: '' };
  }
}

/**
 * Apply settings pulled from the shared desk. Remote values reconcile and clear
 * any stale local overrides, and the home request is a monotonic timestamp so
 * an older poll can never replay an old command.
 */
export function applyRemoteMascot(
  input: unknown,
  homeRequestAt?: string | null,
  updatedAt?: string | null,
): void {
  remoteMascot = sanitiseMascot(input);
  const nextHome = typeof homeRequestAt === 'string' ? homeRequestAt : '';
  const nextUpdatedAt = typeof updatedAt === 'string' && updatedAt ? updatedAt : remoteUpdatedAt;
  remoteUpdatedAt = nextUpdatedAt;

  localOverrides = sanitiseMascot(
    reconcileLocalOverrides({
      localOverrides,
      overridesUpdatedAt,
      remoteMascot,
      remoteUpdatedAt: nextUpdatedAt,
    }),
  );
  if (Object.keys(localOverrides).length === 0) overridesUpdatedAt = '';
  writeOverrides();

  if (isBrowser()) {
    try {
      window.localStorage.setItem(
        MASCOT_REMOTE_KEY,
        JSON.stringify({
          settings: remoteMascot,
          homeRequestAt: nextHome,
          updatedAt: nextUpdatedAt,
        }),
      );
    } catch {
      /* private mode: settings still apply in memory */
    }
  }
  const state = readBotState();
  persist({ ...state, mascot: materialiseMascot() });
  if (nextHome && nextHome !== remoteHomeRequestAt) {
    remoteHomeRequestAt = nextHome;
    notifyHomeRequest(nextHome);
  }
}

/** Reconcile local overrides after an authorized Admin publishes to Supabase. */
export function markMascotPublished(settings: MascotSettings, updatedAt?: string): void {
  remoteMascot = sanitiseMascot(settings);
  remoteUpdatedAt = updatedAt || nowIso();
  localOverrides = {};
  overridesUpdatedAt = '';
  writeOverrides();
  if (isBrowser()) {
    try {
      window.localStorage.setItem(
        MASCOT_REMOTE_KEY,
        JSON.stringify({
          settings: remoteMascot,
          homeRequestAt: remoteHomeRequestAt,
          updatedAt: remoteUpdatedAt,
        }),
      );
    } catch {
      /* ignore */
    }
  }
  const state = readBotState();
  persist({ ...state, mascot: materialiseMascot() });
}

function notifyHomeRequest(at: string): void {
  if (!isBrowser()) return;
  try {
    window.dispatchEvent(new CustomEvent(MASCOT_HOME_EVENT, { detail: { at } }));
  } catch {
    /* ignore */
  }
}

/** The desk's "return home" command for this device (used without Supabase). */
export function broadcastMascotHome(at = new Date().toISOString()): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(MASCOT_HOME_KEY, at);
  } catch {
    /* ignore */
  }
  notifyHomeRequest(at);
}

/** Listens for cross-tab and remote home commands. */
export function subscribeMascotHome(handler: (at: string) => void): () => void {
  if (!isBrowser()) return () => undefined;
  const onCustom = (event: Event): void => {
    const at = (event as CustomEvent<{ at?: string }>).detail?.at;
    if (at) handler(at);
  };
  const onStorage = (event: StorageEvent): void => {
    if (event.key === MASCOT_HOME_KEY && event.newValue) handler(event.newValue);
  };
  window.addEventListener(MASCOT_HOME_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(MASCOT_HOME_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

/** Drop every local override and follow the shipped/remote configuration again. */
export function resetMascotSettings(): void {
  localOverrides = {};
  overridesUpdatedAt = '';
  writeOverrides();
  const state = readBotState();
  persist({ ...state, mascot: materialiseMascot() });
}

export function resetBotData(): void {
  cache = null;
  if (!isBrowser()) return;
  try {
    // Aseel's reset clears Aseel data only. The 3D Bird keeps its own local
    // overrides, remote configuration and shipped configuration untouched.
    window.localStorage.removeItem(BOT_STORAGE_KEY);
    window.localStorage.removeItem(BOT_SESSION_KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(BOT_EVENT));
}

/* ------------------------------------------------------------------
 * Reporting
 * ------------------------------------------------------------------ */

export interface BotStats {
  conversations: number;
  messages: number;
  unresolved: number;
  resolved: number;
  answerRate: number;
  misses: number;
  unanswered: number;
  topEntries: Array<{ entry: BotEntry; count: number }>;
}

export function botStats(state: BotState = readBotState()): BotStats {
  const conversations = state.conversations;
  const messages = conversations.reduce((sum, conversation) => sum + conversation.messages.length, 0);
  const unresolved = conversations.filter((conversation) => conversation.needsHuman && !conversation.resolved).length;
  const resolved = conversations.filter((conversation) => conversation.resolved).length;
  const counts = new Map<string, number>();
  for (const conversation of conversations) {
    for (const id of conversation.entryIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const topEntries = [...counts.entries()]
    .map(([id, count]) => ({
      entry: state.knowledge.find((entry) => entry.id === id),
      count,
    }))
    .filter((item): item is { entry: BotEntry; count: number } => Boolean(item.entry))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const answered = conversations.filter((conversation) =>
    conversation.messages.some((message) => message.role === 'bot' && message.entryId),
  ).length;

  return {
    conversations: conversations.length,
    messages,
    unresolved,
    resolved,
    answerRate: conversations.length === 0 ? 0 : Math.round((answered / conversations.length) * 100),
    misses: state.misses.length,
    unanswered: topUnanswered(state, Number.MAX_SAFE_INTEGER).length,
    topEntries,
  };
}
