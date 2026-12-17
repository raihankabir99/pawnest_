/**
 * Catalogue-backed answers for Aseel.
 *
 * Price, cost and availability questions are answered from the storefront's
 * own data (`data/birds.ts`, `data/birdMeta.ts`, `data/products.ts`) instead of
 * a hardcoded sentence, so an edit in the catalogue is reflected in the chat
 * immediately. Nothing here promises live stock: birds are inquiry-only, and a
 * product count is always framed as "confirm with a specialist".
 */
import { birds } from '../data/birds';
import { birdMeta } from '../data/birdMeta';
import { products } from '../data/products';
import type { Lang } from '../types';
import { pickText } from '../i18n/localize';
import { formatSAR } from './format';
import { botTokens } from './botText';

export type CatalogIntent = 'price' | 'stock';
export type CatalogSubjectKind = 'bird' | 'product';

export interface CatalogAnswer {
  text: string;
  /** Synthetic id recorded on the transcript so it is credited as answered. */
  entryId: string;
  intent: CatalogIntent;
  subjectKind: CatalogSubjectKind;
  subjects: string[];
}

const PRICE_INTENT =
  /(\bprice\b|\bprices\b|\bpricing\b|\bcost\b|\bcosts\b|how much|\bsar\b|\briyal|\bbudget\b|\bexpensive\b|\bcheaper\b|سعر|بكم|تكلفة|أسعار)/i;
const STOCK_INTENT =
  /(\bstock\b|\bstocks\b|\bavailable\b|availability|in stock|sold out|soldout|\bsupply\b|ready to (ship|order)|pre-?order|متوفر|مخزون|متاحة|موجود)/i;
/** Words that mean "the object around the bird", i.e. a shop product. */
const PRODUCT_HINTS =
  /(\bcage|\bcages|habitat|\baviary|\btower|\btoy|\btoys|\bfood\b|\bpellets?\b|\bseeds?\b|\bbundle|\bperch|\bbowl|\blamp|\bsku\b|قفص|قفصين|طعام|لعبة)/i;
/** Only enclosure words turn a question into a bird ↔ habitat compatibility one. */
const HABITAT_HINTS = /(\bcage|\bcages|habitat|\baviary|\btower|\bperch|قفص|قفصين|أقفاص|اقفاص)/i;

const lowerFirst = (value: string): string =>
  value ? `${value.charAt(0).toLowerCase()}${value.slice(1)}` : value;

interface Subject {
  kind: CatalogSubjectKind;
  id: string;
  label: string;
  /** Tokens from the display name — the strongest signal. */
  nameTokens: Set<string>;
  /** Tokens from latin names, SKUs and ids. */
  extraTokens: Set<string>;
  price?: number;
  compareAt?: number;
  stock?: number;
}

let index: Subject[] | null = null;

function buildIndex(): Subject[] {
  const birdSubjects: Subject[] = birds.map((bird) => {
    const meta = birdMeta[bird.id];
    return {
      kind: 'bird',
      id: bird.id,
      label: bird.name.en,
      nameTokens: new Set([
        ...botTokens(bird.name.en),
        ...botTokens(pickText(bird.name, 'ar')),
      ]),
      extraTokens: new Set(botTokens(`${bird.latinName} ${bird.id} ${bird.family}`)),
      price: meta?.priceFrom,
    };
  });
  const productSubjects: Subject[] = products.map((product) => ({
    kind: 'product',
    id: product.id,
    label: product.name.en,
    nameTokens: new Set([
      ...botTokens(product.name.en),
      ...botTokens(pickText(product.name, 'ar')),
    ]),
    extraTokens: new Set(botTokens(`${product.sku} ${product.id}`)),
    price: product.price,
    compareAt: product.compareAt,
    stock: product.stock,
  }));
  return [...birdSubjects, ...productSubjects];
}

function subjects(): Subject[] {
  if (!index) index = buildIndex();
  return index;
}

function score(query: string[], subject: Subject): number {
  let total = 0;
  for (const token of query) {
    if (subject.nameTokens.has(token)) total += 2;
    else if (subject.extraTokens.has(token)) total += 1;
  }
  return total;
}

function listLabels(items: Subject[]): string {
  const labels = items.map((item) => item.label);
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

function subjectLabel(subject: Subject, lang: Lang = 'en'): string {
  if (lang !== 'ar') return subject.label;
  if (subject.kind === 'product') {
    const product = products.find((item) => item.id === subject.id);
    return product ? pickText(product.name, 'ar') : subject.label;
  }
  const bird = birds.find((item) => item.id === subject.id);
  return bird ? pickText(bird.name, 'ar') : subject.label;
}

function joinLabels(labels: string[], lang: Lang = 'en'): string {
  if (labels.length === 1) return labels[0];
  if (lang === 'ar') return `${labels.slice(0, -1).join('، ')} و ${labels[labels.length - 1]}`;
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

function birdPriceAnswer(items: Subject[], lang: Lang = 'en'): string {
  const ar = lang === 'ar';
  const priced = items.filter((item) => typeof item.price === 'number');
  const allLabels = items.map((item) => subjectLabel(item, lang));
  const pricedLabels = priced.map((item) => subjectLabel(item, lang));
  const lead =
    priced.length > 0
      ? ar
        ? `${joinLabels(pricedLabels, lang)} ${priced.length === 1 ? 'يبدأ' : 'يبدأان'} من ${priced
            .map((item) => formatSAR(item.price as number))
            .join(' و ')}.`
        : `${listLabels(priced)} ${priced.length === 1 ? 'starts' : 'start'} at ${priced
            .map((item) => formatSAR(item.price as number))
            .join(' and ')}.`
      : ar
        ? `${joinLabels(allLabels, lang)} ${items.length === 1 ? 'يُسعَّر' : 'يُسعَّران'} عند الاستفسار.`
        : `${listLabels(items)} ${items.length === 1 ? 'is' : 'are'} priced by private inquiry.`;

  if (ar) {
    return `${lead} كل طائر للاستفسار الخاص، ويُؤكَّد السعر في المعرض: التسليم يشمل فحصًا بيطريًا وتحليل دم وريش وتقريرًا صحيًا مكتوبًا ومجموعة تغذية بداية. التوفر يتغير مع حجز الطيور، لذا تعامل مع هذا كسعر بداية وأكّد الطيور المتوفرة اليوم مع أخصائي على واتساب أو خلال زيارة خاصة.`;
  }
  return `${lead} Every bird is inquiry-only, and the figure is confirmed at the showroom: the handover includes a veterinary exam, blood and feather analysis, a written health report and a starter nutrition pack. Availability changes as birds are reserved, so please treat this as a starting price and confirm the birds on the floor today with a specialist on WhatsApp or during a private visit.`;
}

function birdStockAnswer(items: Subject[], lang: Lang = 'en'): string {
  const ar = lang === 'ar';
  const labels = items.map((item) => subjectLabel(item, lang));
  if (ar) {
    return `PawNest لا يبيع الطيور من مخزون حي على الموقع — ${joinLabels(
      labels,
      lang,
    )} مُدرجة للاستفسار الخاص حتى نلتقي بك ونطابق المزاج أولًا. لا أستطيع وعدًا بأن طائرًا محددًا في المعرض اليوم؛ راسل المكتب على واتساب ويؤكّد أخصائي أي الطيور متوفرة وملفها الصحي ومتى يمكنك لقاؤها.`;
  }
  return `PawNest does not sell birds from live stock on the site — ${listLabels(
    items,
  )} is listed for private inquiry so we can meet you and match temperament first. I cannot promise a specific bird is in the showroom today; message the desk on WhatsApp and a specialist will confirm which birds are available, their health file and when you can meet them.`;
}

function productPriceAnswer(items: Subject[], lang: Lang = 'en'): string {
  const ar = lang === 'ar';
  const parts = items.map((item) => {
    const label = subjectLabel(item, lang);
    const base = ar
      ? `${label} بسعر ${item.price !== undefined ? formatSAR(item.price) : 'يُسعَّر في المتجر'}`
      : `${item.label} is ${item.price !== undefined ? formatSAR(item.price) : 'priced in store'}`;
    const withCompare =
      item.compareAt && item.price !== undefined && item.compareAt > item.price
        ? ar
          ? `${base} (كان ${formatSAR(item.compareAt)})`
          : `${base} (was ${formatSAR(item.compareAt)})`
        : base;
    return item.stock !== undefined && item.stock <= 0
      ? ar
        ? `${withCompare} ومدرجة حاليًا كغير متوفرة على الموقع`
        : `${withCompare} and is currently listed as out of stock online`
      : withCompare;
  });
  if (ar) {
    return `${parts.join('؛ ')}. تتحرك الكميات على الموقع مع مغادرة القطع للمعرض، لذا أكّد قبل السفر — أخصائي على واتساب يمكنه حجز قطعة لك وعرض التوصيل.`;
  }
  return `${parts.join('; ')}. Online counts move as pieces leave the showroom, so please confirm before travelling — a specialist on WhatsApp can hold a piece for you and quote delivery.`;
}

function productStockAnswer(items: Subject[], lang: Lang = 'en'): string {
  const ar = lang === 'ar';
  const parts = items.map((item) => {
    const label = subjectLabel(item, lang);
    if (item.stock === undefined) return ar ? `${label}: يُؤكَّد التوفر من أخصائي` : `${item.label}: availability is confirmed by a specialist`;
    if (item.stock <= 0) {
      return ar
        ? `${label} غير متوفرة حاليًا على الموقع — راسل المكتب وسنخبرك متى تصل الدفعة التالية أو نقترح قطعة مشابهة`
        : `${item.label} is currently out of stock online — message the desk and we will tell you when the next delivery lands or suggest a similar piece`;
    }
    return ar ? `يُظهر الموقع ${item.stock} من ${label} متوفرة` : `the site shows ${item.stock} of ${item.label} in stock`;
  });
  if (ar) {
    return `في التوفر: ${parts.join('؛ ')}. أرقام المخزون هنا إرشادية وليست حجزًا — المعرض والموقع يشاركان نفس الرف، لذا أكّد على واتساب أو عند الكاونتر قبل السفر، وسيحجز أخصائي القطعة لك.`;
  }
  return `On availability: ${parts.join('; ')}. Stock numbers here are a guide, not a reservation — the showroom and the site share the same shelf, so please confirm on WhatsApp or at the counter before you travel, and a specialist will hold the piece for you.`;
}

/**
 * Answers a price / stock question from catalogue data.
 * Returns null for anything else so the knowledge base keeps handling it.
 */
export function answerFromCatalog(text: string, lang: Lang = 'en'): CatalogAnswer | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const intent: CatalogIntent | null = STOCK_INTENT.test(trimmed)
    ? 'stock'
    : PRICE_INTENT.test(trimmed)
      ? 'price'
      : null;
  if (!intent) return null;

  const query = botTokens(trimmed);
  if (query.length === 0) return null;

  const scored = subjects()
    .map((subject) => ({ subject, value: score(query, subject) }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  if (scored.length === 0) return null;

  const productHint = PRODUCT_HINTS.test(trimmed);
  const speciesMatch = scored.find((item) => item.subject.kind === 'bird');

  // "A cage for a macaw" is a compatibility question, not a product lookup:
  // answer with the habitats the catalogue says are sized for that species.
  if (HABITAT_HINTS.test(trimmed) && speciesMatch) {
    const bird = birds.find((item) => item.id === speciesMatch.subject.id);
    const meta = bird ? birdMeta[bird.id] : undefined;
    const habitats = bird
      ? products.filter(
          (product) =>
            product.category === 'cages-habitats' &&
            (product.fitsSpecies?.includes(bird.family) ?? false),
        )
      : [];
    if (bird && habitats.length > 0) {
      const birdName = lang === 'ar' ? pickText(bird.name, 'ar') : bird.name.en;
      const minHabitat =
        lang === 'ar'
          ? pickText(meta?.minHabitat ?? { en: 'a species-sized habitat' }, 'ar')
          : (meta?.minHabitat.en ?? 'a species-sized habitat');
      const list = habitats
        .map(
          (habitat) =>
            `${lang === 'ar' ? pickText(habitat.name, 'ar') : habitat.name.en} (${formatSAR(habitat.price)}${
              habitat.stock <= 0
                ? lang === 'ar'
                  ? '، غير متوفرة على الموقع'
                  : ', out of stock online'
                : ''
            })`,
        )
        .join(lang === 'ar' ? '؛ ' : '; ');
      const text =
        lang === 'ar'
          ? `لـ ${birdName}، نوصي بـ ${minHabitat}. القطع المُقاسة له في المجموعة الحالية هي ${list}. أكّد مخزون اليوم على واتساب أو في المعرض قبل السفر — نفضل أيضًا التحقق من المقاس مقابل الطائر والغرفة التي سيعيش فيها.`
          : `For the ${bird.name.en}, we recommend ${lowerFirst(meta?.minHabitat.en ?? 'a species-sized habitat')}. The pieces sized for it in the current collection are ${list}. Please confirm today's stock on WhatsApp or at the showroom before travelling — we also prefer to check the size against the bird and the room it will live in.`;
      return {
        text,
        entryId: `catalog:habitat:${bird.id}`,
        intent,
        subjectKind: 'product',
        subjects: habitats.map((habitat) => habitat.name.en),
      };
    }
  }

  let best = scored.filter((item) => item.value === scored[0].value);
  if (best.length > 1) {
    // A species question should not be answered with a product that merely
    // mentions the species ("African Grey Formula" pellets), and a product
    // question should not be answered with the bird.
    const preferred = best.filter((item) =>
      productHint ? item.subject.kind === 'product' : item.subject.kind === 'bird',
    );
    if (preferred.length > 0) best = preferred;
  }

  const winners = best.slice(0, 3).map((item) => item.subject);
  const kind = winners[0].kind;

  const body =
    kind === 'bird'
      ? intent === 'price'
        ? birdPriceAnswer(winners, lang)
        : birdStockAnswer(winners, lang)
      : intent === 'price'
        ? productPriceAnswer(winners, lang)
        : productStockAnswer(winners, lang);

  return {
    text: body,
    entryId: `catalog:${kind}:${winners.map((item) => item.id).join('+')}`,
    intent,
    subjectKind: kind,
    subjects: winners.map((item) => item.label),
  };
}
