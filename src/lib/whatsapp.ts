/**
 * PawNest showroom line and WhatsApp helpers.
 *
 * Numbers, email and map URL are re-exported from `showroom.ts` — the single
 * source of truth — so a change there reaches the header, footer, forms, chat
 * handoff and structured data at once.
 */
import { SHOWROOM } from './showroom';
import { readStoreSettings } from './storeSettings';
import { isValidSaudiPhone, normalisePhone } from './orderWorkflow.mjs';

export const WHATSAPP_NUMBER = SHOWROOM.whatsapp.number;
export const WHATSAPP_DISPLAY = SHOWROOM.whatsapp.display;
export const SHOWROOM_PHONE = SHOWROOM.phone.e164;
export const SHOWROOM_PHONE_DISPLAY = SHOWROOM.phone.local;
export const SHOWROOM_EMAIL = SHOWROOM.email;
export const SHOWROOM_MAPS = SHOWROOM.mapsUrl;

export function waLink(message: string): string {
  const number = toWhatsAppNumber(readStoreSettings().whatsapp) || WHATSAPP_NUMBER;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/**
 * A link to any Saudi mobile number, used by the desk to reply to the customer
 * who left it. `05X…`, `+9665…` and `9665…` all resolve to the same digits.
 */
export function toWhatsAppNumber(phone: string): string {
  const canonical = normalisePhone(phone);
  if (isValidSaudiPhone(canonical)) return canonical.slice(1);
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('9665') && digits.length === 12) return digits;
  if (digits.startsWith('05') && digits.length === 10) return `966${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `966${digits}`;
  return digits;
}

export function waLinkTo(phone: string, message: string): string {
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(message)}`;
}

/**
 * The fallback handoff: what a specialist needs in order to answer without
 * making the visitor retype the conversation. Kept short enough for a wa.me
 * URL, but carries the question, the last few messages and the page.
 */
export function conciergeHandoff(question: string, transcript: string, path?: string): string {
  const lines = [
    'Hello PawNest — Aseel could not answer this and I would like a specialist to help.',
    `My question: ${question.trim()}`,
  ];
  const recent = transcript.trim();
  if (recent) lines.push(`Recent chat:\n${recent}`);
  if (path) lines.push(`Page: ${path}`);
  return lines.join('\n\n');
}

/** The message the desk sends back to a customer from the admin view. */
export function staffReply(name: string, reference?: string): string {
  return [
    `Hello ${name || 'there'} — this is PawNest, replying to your ${reference ? `enquiry ${reference}` : 'enquiry'}.`,
    'When would suit you for a visit or a call? Our showroom hours are:',
  ].join('\n');
}

export const waMessages = {
  general: () =>
    'Hello, I would like a consultation on parrots and supplies from PawNest — Al Hofuf.',
  product: (
    name: string,
    sku: string,
    price: string,
    details: {
      lang?: 'en' | 'ar';
      quantity?: number;
      sizes?: string[];
      /** The option the customer picked, e.g. the chosen size. */
      selected?: string;
      compatibleSpecies?: string[];
      total?: string;
    } = {},
  ) => {
    const quantity = Math.max(1, details.quantity ?? 1);
    const lines =
      details.lang === 'ar'
        ? [
            'مرحبًا PawNest، أرغب في طلب المنتج التالي:',
            `المنتج: ${name}`,
            `رمز المنتج: ${sku}`,
            `السعر: ${price}`,
            ...(details.selected ? [`المقاس المختار: ${details.selected}`] : []),
            ...(quantity > 1 ? [`الكمية: ${quantity}`] : []),
            ...(details.total ? [`الإجمالي: ${details.total}`] : []),
            ...(details.sizes?.length ? [`المقاسات المتاحة: ${details.sizes.join('، ')}`] : []),
            ...(details.compatibleSpecies?.length ? [`الأنواع المتوافقة: ${details.compatibleSpecies.join('، ')}`] : []),
            'يرجى تأكيد التوفر وإمكانية التوصيل إلى منطقتي.',
          ]
        : [
            'Hello PawNest, I would like to order this product:',
            `Product: ${name}`,
            `SKU: ${sku}`,
            `Price: ${price}`,
            ...(details.selected ? [`Selected size: ${details.selected}`] : []),
            ...(quantity > 1 ? [`Quantity: ${quantity}`] : []),
            ...(details.total ? [`Total: ${details.total}`] : []),
            ...(details.sizes?.length ? [`Available sizes: ${details.sizes.join(', ')}`] : []),
            ...(details.compatibleSpecies?.length ? [`Compatible species: ${details.compatibleSpecies.join(', ')}`] : []),
            'Please confirm availability and delivery to my area.',
          ];
    return lines.join('\n');
  },
  bird: (name: string, details: { lang?: 'en' | 'ar'; size?: string; age?: string } = {}) =>
    details.lang === 'ar'
      ? [
          'مرحبًا PawNest، أرغب في الاستفسار عن الطائر التالي:',
          `الطائر: ${name}`,
          ...(details.size ? [`الحجم: ${details.size}`] : []),
          ...(details.age ? [`العمر: ${details.age}`] : []),
          'يرجى تأكيد التوفر وإمكانية ترتيب زيارة تعريفية في معرض الهفوف.',
        ].join('\n')
      : [
          'Hello PawNest, I would like to enquire about this bird:',
          `Bird: ${name}`,
          ...(details.size ? [`Size: ${details.size}`] : []),
          ...(details.age ? [`Age: ${details.age}`] : []),
          'Please confirm availability and whether an introduction visit can be arranged at the Al Hofuf showroom.',
        ].join('\n'),
  /**
   * The bag handoff. The reference, name and mobile go at the top so the
   * WhatsApp thread and the desk's order record quote the same number.
   */
  cart: (
    summary: string,
    details: { reference?: string; name?: string; phone?: string } = {},
  ) => {
    const header = [
      details.reference ? `Reference: ${details.reference}` : '',
      details.name ? `Name: ${details.name}` : '',
      details.phone ? `Mobile: ${details.phone}` : '',
    ].filter(Boolean);
    return [
      'Hello, I would like to complete this PawNest order.',
      ...(header.length > 0 ? ['', ...header] : []),
      '',
      summary,
      '',
      'Please confirm delivery and payment method.',
    ].join('\n');
  },
  bundles: (name: string) =>
    `Hello, I would like to ask about the “${name}” bundle, its contents and delivery.`,
  visit: () => 'Hello, I would like to book a private visit to the PawNest showroom in Al Hofuf.',
  /** A form inquiry that could not be delivered to an endpoint, or optional WhatsApp confirmation. */
  inquiry: (summary: string, reference?: string, lang: 'en' | 'ar' = 'en') =>
    lang === 'ar'
      ? `مرحبًا PawNest — أرسلت طلب زيارة/استفسار خاص${reference ? ` (${reference})` : ''} وأود تأكيده هنا:\n\n${summary}\n\nيرجى الرد عند تفرغكم.`
      : `Hello PawNest — I have sent ${reference ? `private enquiry ${reference}` : 'a private enquiry'} and would like to confirm it here:\n\n${summary}\n\nPlease reply when you have a moment.`,
  order: (reference: string, summary: string) =>
    `Hello PawNest — I would like to confirm order ${reference}:\n\n${summary}\n\nPlease confirm stock, delivery and the payment method.`,
};
