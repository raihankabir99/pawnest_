import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { cx } from '../../lib/format';
import {
  ANNOUNCEMENT_APPEARANCE_OPTIONS,
  ANNOUNCEMENT_ACCENT_STYLES,
  ANNOUNCEMENT_BACKGROUNDS,
  ANNOUNCEMENT_TEXT_THEMES,
  clampAnnouncementInterval,
  getVisibleAnnouncementMessages,
  moveAnnouncementMessage,
  normaliseAnnouncementAppearance,
  normaliseAnnouncementBanner,
  reorderAnnouncementMessage,
} from '../../lib/announcementRules.mjs';
import type {
  AnnouncementAccentStyle,
  AnnouncementBackgroundTheme,
  AnnouncementBannerConfig,
  AnnouncementBannerMessage,
  AnnouncementTextTheme,
  Bilingual,
  Lang,
} from '../../types';
import AnnouncementBannerSurface from '../layout/AnnouncementBannerSurface';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';

const BACKGROUND_LABELS: Record<AnnouncementBackgroundTheme, Bilingual> = {
  emerald: { en: 'Emerald', ar: 'زمردي' },
  gold: { en: 'Gold', ar: 'ذهبي' },
  ivory: { en: 'Ivory', ar: 'عاجي' },
  sand: { en: 'Sand', ar: 'رملي' },
};

const TEXT_LABELS: Record<AnnouncementTextTheme, Bilingual> = {
  ivory: { en: 'Ivory', ar: 'عاجي' },
  gold: { en: 'Gold', ar: 'ذهبي' },
  emerald: { en: 'Emerald', ar: 'زمردي' },
  ink: { en: 'Charcoal', ar: 'فحمي' },
};

const ACCENT_LABELS: Record<AnnouncementAccentStyle, Bilingual> = {
  gold: { en: 'Gold accent', ar: 'لمسة ذهبية' },
  emerald: { en: 'Emerald accent', ar: 'لمسة زمردية' },
  none: { en: 'No accent', ar: 'بلا لمسة' },
};

export const ANNOUNCEMENT_ERROR_COPY: Record<string, Bilingual> = {
  invalid_config: {
    en: 'Announcement banner settings are not valid.',
    ar: 'إعدادات شريط الإعلانات غير صالحة.',
  },
  empty_message: {
    en: 'Each announcement message needs English or Arabic text. Delete unused rows before saving.',
    ar: 'تحتاج كل رسالة إعلان إلى نص بالإنجليزية أو العربية. احذف الصفوف غير المستخدمة قبل الحفظ.',
  },
  text_too_long: {
    en: 'Announcement text must be 200 characters or fewer.',
    ar: 'يجب ألا يتجاوز نص الإعلان 200 حرف.',
  },
  label_too_long: {
    en: 'Link labels must be 40 characters or fewer.',
    ar: 'يجب ألا تتجاوز تسمية الرابط 40 حرفًا.',
  },
  label_without_url: {
    en: 'Link labels need a valid destination URL, or clear the labels.',
    ar: 'تحتاج تسميات الرابط إلى رابط وجهة صالح، أو امسح التسميات.',
  },
  invalid_link: {
    en: 'Each announcement link must be an internal path starting with /, a valid https:// URL, or a safe WhatsApp link.',
    ar: 'يجب أن يكون رابط الإعلان مسارًا داخليًا يبدأ بـ /، أو رابط https:// صالحًا، أو رابط واتساب آمنًا.',
  },
};

function newAnnouncementId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `announcement-${crypto.randomUUID()}`;
  }
  return `announcement-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

interface Props {
  value: AnnouncementBannerConfig;
  onChange: Dispatch<SetStateAction<AnnouncementBannerConfig>>;
  disabled?: boolean;
}

export default function AnnouncementBannerManager({ value, onChange, disabled = false }: Props) {
  const { L } = useLocale();
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [previewLang, setPreviewLang] = useState<Lang>('en');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  const previewBanner = useMemo(() => normaliseAnnouncementBanner(value), [value]);
  const previewMessages = useMemo(
    () => getVisibleAnnouncementMessages(previewBanner, previewLang),
    [previewBanner, previewLang],
  );

  const appearanceOptions = ANNOUNCEMENT_APPEARANCE_OPTIONS[value.backgroundTheme];
  const textOptions = ANNOUNCEMENT_TEXT_THEMES.filter((id) =>
    appearanceOptions.textThemes.includes(id),
  );
  const accentOptions = ANNOUNCEMENT_ACCENT_STYLES.filter((id) =>
    appearanceOptions.accentStyles.includes(id),
  );

  const updateMessage = (id: string, patch: Partial<AnnouncementBannerMessage>) => {
    onChange((prev) => ({
      ...prev,
      messages: prev.messages.map((message) =>
        message.id === id ? { ...message, ...patch } : message,
      ),
    }));
  };

  const addMessage = () => {
    onChange((prev) => {
      const order = prev.messages.reduce((max, message) => Math.max(max, message.order), 0) + 1;
      return {
        ...prev,
        messages: [
          ...prev.messages,
          {
            id: newAnnouncementId(),
            en: '',
            ar: '',
            linkUrl: '',
            linkLabelEn: '',
            linkLabelAr: '',
            visible: true,
            order,
          },
        ],
      };
    });
  };

  const requestDelete = (message: AnnouncementBannerMessage) => {
    setDialog({
      title: { en: 'Delete this announcement message?', ar: 'حذف رسالة الإعلان هذه؟' },
      body: {
        en: 'The message is removed from the draft. Publish to apply the change.',
        ar: 'تُحذف الرسالة من المسودة. انشر لتطبيق التغيير.',
      },
      confirm: { en: 'Delete message', ar: 'حذف الرسالة' },
      danger: true,
      onConfirm: () =>
        onChange((prev) => ({
          ...prev,
          messages: prev.messages
            .filter((item) => item.id !== message.id)
            .map((item, position) => ({ ...item, order: position + 1 })),
        })),
    });
  };

  const moveMessage = (index: number, direction: 'up' | 'down') => {
    onChange((prev) => ({
      ...prev,
      messages: moveAnnouncementMessage(prev.messages, index, direction),
    }));
  };

  const changeBackground = (backgroundTheme: AnnouncementBackgroundTheme) => {
    onChange((prev) => ({
      ...prev,
      ...normaliseAnnouncementAppearance({
        backgroundTheme,
        textTheme: prev.textTheme,
        accentStyle: prev.accentStyle,
      }),
    }));
  };

  const orderOf = (message: AnnouncementBannerMessage, index: number) =>
    Number.isFinite(Number(message.order)) && Number(message.order) > 0
      ? Number(message.order)
      : index + 1;

  return (
    <div className="space-y-5 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-hairline bg-sand/30 p-3 text-[11.5px] text-ink">
          <input
            type="checkbox"
            checked={value.enabled}
            disabled={disabled}
            onChange={(e) => onChange((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="mt-0.5 h-4 w-4 accent-emerald"
          />
          <span>
            <span className="block font-semibold">
              {L({ en: 'Enable announcement banner', ar: 'تفعيل شريط الإعلانات' })}
            </span>
            <span className="mt-0.5 block text-[10.5px] leading-relaxed text-stone">
              {L({
                en: 'OFF hides the complete bar above the header with no empty space.',
                ar: 'عند الإيقاف يُخفى الشريط كاملًا فوق الترويسة دون مساحة فارغة.',
              })}
            </span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-hairline bg-sand/30 p-3 text-[11.5px] text-ink">
          <input
            type="checkbox"
            checked={value.rotationEnabled}
            disabled={disabled}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, rotationEnabled: e.target.checked }))
            }
            className="mt-0.5 h-4 w-4 accent-emerald"
          />
          <span>
            <span className="block font-semibold">
              {L({ en: 'Rotate messages automatically', ar: 'تدوير الرسائل تلقائيًا' })}
            </span>
            <span className="mt-0.5 block text-[10.5px] leading-relaxed text-stone">
              {L({
                en: 'OFF shows one visible message. Reduced-motion preferences also pause rotation.',
                ar: 'عند الإيقاف تُعرض رسالة ظاهرة واحدة. كما يوقف تفضيل تقليل الحركة التدوير.',
              })}
            </span>
          </span>
        </label>
        <label className="block rounded-xl border border-hairline bg-sand/30 p-3">
          <span className="field-label">
            {L({ en: 'Rotation interval (ms)', ar: 'فاصل التدوير (مللي ثانية)' })}
          </span>
          <input
            type="number"
            dir="ltr"
            min={4000}
            max={15000}
            step={500}
            value={value.intervalMs}
            disabled={disabled || !value.rotationEnabled}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              if (Number.isFinite(parsed)) onChange((prev) => ({ ...prev, intervalMs: parsed }));
            }}
            onBlur={(e) =>
              onChange((prev) => ({
                ...prev,
                intervalMs: clampAnnouncementInterval(e.target.value),
              }))
            }
            className="input-field !py-1.5 text-[11.5px] disabled:opacity-60"
          />
          <span className="mt-1 block text-[10px] text-stone">
            {L({
              en: 'Safe range: 4,000–15,000 ms (4–15 seconds).',
              ar: 'النطاق الآمن: 4,000–15,000 مللي ثانية (4–15 ثانية).',
            })}
          </span>
        </label>
      </div>

      <div className="rounded-xl border border-hairline bg-white p-3">
        <div className="mb-3">
          <h3 className="text-[12.5px] font-bold text-ink">
            {L({ en: 'Appearance', ar: 'المظهر' })}
          </h3>
          <p className="text-[10px] leading-relaxed text-stone">
            {L({
              en: 'Safe PawNest palette presets only. Low-contrast combinations are blocked.',
              ar: 'أنماط ألوان باونست الآمنة فقط. وتُمنع التركيبات منخفضة التباين.',
            })}
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="field-label">
              {L({ en: 'Background theme', ar: 'نمط الخلفية' })}
            </span>
            <select
              value={value.backgroundTheme}
              disabled={disabled}
              onChange={(e) => changeBackground(e.target.value as AnnouncementBackgroundTheme)}
              className="input-field !py-1.5 text-[11.5px]"
            >
              {ANNOUNCEMENT_BACKGROUNDS.map((id) => (
                <option key={id} value={id}>
                  {L(BACKGROUND_LABELS[id])}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="field-label">
              {L({ en: 'Text color theme', ar: 'نمط لون النص' })}
            </span>
            <select
              value={value.textTheme}
              disabled={disabled}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  textTheme: e.target.value as AnnouncementTextTheme,
                }))
              }
              className="input-field !py-1.5 text-[11.5px]"
            >
              {textOptions.map((id) => (
                <option key={id} value={id}>
                  {L(TEXT_LABELS[id])}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="field-label">
              {L({ en: 'Accent style', ar: 'نمط اللمسة اللونية' })}
            </span>
            <select
              value={value.accentStyle}
              disabled={disabled}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  accentStyle: e.target.value as AnnouncementAccentStyle,
                }))
              }
              className="input-field !py-1.5 text-[11.5px]"
            >
              {accentOptions.map((id) => (
                <option key={id} value={id}>
                  {L(ACCENT_LABELS[id])}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="rounded-2xl border border-hairline bg-sand/20 p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-[12.5px] font-bold text-ink">
              {L({ en: 'Live preview', ar: 'معاينة مباشرة' })}
            </h3>
            <p className="text-[10px] leading-relaxed text-stone">
              {L({
                en: 'Updates as you type. Nothing is published until Save & Publish.',
                ar: 'تتحدث أثناء الكتابة. ولا يُنشر شيء حتى تضغط حفظ ونشر.',
              })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label={L({ en: 'Preview language', ar: 'لغة المعاينة' })}
              className="flex items-center gap-0.5 rounded-full border border-hairline bg-white p-0.5"
            >
              {(['en', 'ar'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={previewLang === code}
                  onClick={() => setPreviewLang(code)}
                  className={cx(
                    'rounded-full px-2.5 py-1 text-[10px] font-semibold',
                    previewLang === code
                      ? 'bg-emerald text-ivory'
                      : 'text-stone hover:text-emerald',
                  )}
                >
                  {code === 'en'
                    ? L({ en: 'English', ar: 'الإنجليزية' })
                    : L({ en: 'Arabic', ar: 'العربية' })}
                </button>
              ))}
            </div>
            <div
              role="group"
              aria-label={L({ en: 'Preview width', ar: 'عرض المعاينة' })}
              className="flex items-center gap-0.5 rounded-full border border-hairline bg-white p-0.5"
            >
              {(['desktop', 'mobile'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={previewViewport === mode}
                  onClick={() => setPreviewViewport(mode)}
                  className={cx(
                    'rounded-full px-2.5 py-1 text-[10px] font-semibold',
                    previewViewport === mode
                      ? 'bg-emerald text-ivory'
                      : 'text-stone hover:text-emerald',
                  )}
                >
                  {mode === 'desktop'
                    ? L({ en: 'Desktop', ar: 'سطح المكتب' })
                    : L({ en: 'Mobile', ar: 'الجوال' })}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div
          className={cx(
            'mx-auto w-full overflow-hidden rounded-xl border border-hairline bg-ivory shadow-sm',
            previewViewport === 'mobile' ? 'max-w-[390px]' : 'max-w-none',
          )}
        >
          {!previewBanner.enabled || previewMessages.length === 0 ? (
            <p className="flex min-h-[46px] items-center justify-center px-3 py-2 text-center text-[10.5px] leading-relaxed text-stone">
              {L({
                en: 'The banner is hidden because it is disabled or no visible message has text.',
                ar: 'يُخفى الشريط لأنه معطّل أو لا توجد رسالة ظاهرة تحتوي على نص.',
              })}
            </p>
          ) : (
            <AnnouncementBannerSurface
              banner={previewBanner}
              lang={previewLang}
              dir={previewLang === 'ar' ? 'rtl' : 'ltr'}
              preview
              trailing={
                <span
                  aria-hidden="true"
                  className="flex h-6 shrink-0 items-center rounded-full border border-current px-2 text-[10px] font-semibold opacity-80"
                >
                  {previewLang === 'ar' ? 'AR' : 'EN'}
                </span>
              }
            />
          )}
        </div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[12.5px] font-bold text-ink">
              {L({ en: 'Messages', ar: 'الرسائل' })}
            </h3>
            <p className="text-[10px] leading-relaxed text-stone">
              {L({
                en: 'Only enabled messages appear, in this display order. Bilingual fields keep their own text direction.',
                ar: 'تظهر الرسائل المفعّلة فقط، بهذا ترتيب العرض. وتحتفظ الحقول ثنائية اللغة باتجاه النص الخاص بها.',
              })}
            </p>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={addMessage}
            className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-semibold text-emerald hover:border-emerald disabled:opacity-50"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            {L({ en: 'Add announcement message', ar: 'إضافة رسالة إعلان' })}
          </button>
        </div>

        {value.messages.length === 0 ? (
          <p className="rounded-xl border border-dashed border-hairline bg-sand/30 px-3 py-3 text-[10.5px] leading-relaxed text-stone">
            {L({
              en: 'No announcement messages are saved. The banner stays hidden until you add a visible message.',
              ar: 'لا توجد رسائل إعلان محفوظة. يبقى الشريط مخفيًا حتى تضيف رسالة ظاهرة.',
            })}
          </p>
        ) : (
          <div className="space-y-3">
            {value.messages.map((message, index) => {
              const order = orderOf(message, index);
              return (
                <section
                  key={message.id}
                  className="rounded-xl border border-hairline bg-white p-3"
                  aria-label={L({
                    en: `Announcement message ${index + 1}`,
                    ar: `رسالة الإعلان ${index + 1}`,
                  })}
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sand text-[10px] font-bold tabular-nums text-gold-ink">
                        {order}
                      </span>
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-ink">
                        <input
                          type="checkbox"
                          checked={message.visible !== false}
                          disabled={disabled}
                          onChange={(e) => updateMessage(message.id, { visible: e.target.checked })}
                          className="h-3.5 w-3.5 accent-emerald"
                        />
                        {L({ en: 'Visible', ar: 'ظاهرة' })}
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="flex items-center gap-1 text-[10px] text-stone">
                        {L({ en: 'Order', ar: 'الترتيب' })}
                        <input
                          type="number"
                          dir="ltr"
                          min={1}
                          max={Math.max(1, value.messages.length)}
                          value={order}
                          disabled={disabled}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            if (!Number.isFinite(next) || next < 1) return;
                            onChange((prev) => ({
                              ...prev,
                              messages: reorderAnnouncementMessage(prev.messages, message.id, next),
                            }));
                          }}
                          aria-label={L({
                            en: `Announcement ${index + 1} display order`,
                            ar: `ترتيب الإعلان ${index + 1}`,
                          })}
                          className="input-field !w-14 !py-1 text-center text-[11px]"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={disabled || index === 0}
                        onClick={() => moveMessage(index, 'up')}
                        aria-label={L({
                          en: `Move announcement ${index + 1} up`,
                          ar: `نقل الإعلان ${index + 1} للأعلى`,
                        })}
                        className="rounded-full border border-hairline p-1.5 text-stone disabled:opacity-35"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={disabled || index === value.messages.length - 1}
                        onClick={() => moveMessage(index, 'down')}
                        aria-label={L({
                          en: `Move announcement ${index + 1} down`,
                          ar: `نقل الإعلان ${index + 1} للأسفل`,
                        })}
                        className="rounded-full border border-hairline p-1.5 text-stone disabled:opacity-35"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => requestDelete(message)}
                        aria-label={L({
                          en: `Delete announcement ${index + 1}`,
                          ar: `حذف الإعلان ${index + 1}`,
                        })}
                        className="rounded-full border border-hairline p-1.5 text-terracotta disabled:opacity-35"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <label className="block">
                      <span className="field-label">
                        {L({ en: 'English text', ar: 'النص الإنجليزي' })}
                      </span>
                      <textarea
                        dir="ltr"
                        rows={2}
                        maxLength={200}
                        value={message.en}
                        disabled={disabled}
                        onChange={(e) => updateMessage(message.id, { en: e.target.value })}
                        placeholder={L({
                          en: 'Announcement text in English',
                          ar: 'نص الإعلان بالإنجليزية',
                        })}
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </label>
                    <label className="block">
                      <span className="field-label">
                        {L({ en: 'Arabic text', ar: 'النص العربي' })}
                      </span>
                      <textarea
                        dir="rtl"
                        rows={2}
                        maxLength={200}
                        value={message.ar}
                        disabled={disabled}
                        onChange={(e) => updateMessage(message.id, { ar: e.target.value })}
                        placeholder={L({
                          en: 'Announcement text in Arabic',
                          ar: 'نص الإعلان بالعربية',
                        })}
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </label>
                    <label className="block">
                      <span className="field-label">
                        {L({
                          en: 'English link label (optional)',
                          ar: 'تسمية الرابط بالإنجليزية (اختياري)',
                        })}
                      </span>
                      <input
                        dir="ltr"
                        maxLength={40}
                        value={message.linkLabelEn ?? ''}
                        disabled={disabled}
                        onChange={(e) =>
                          updateMessage(message.id, { linkLabelEn: e.target.value })
                        }
                        placeholder={L({ en: 'Shop now', ar: 'تسوّق الآن' })}
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </label>
                    <label className="block">
                      <span className="field-label">
                        {L({
                          en: 'Arabic link label (optional)',
                          ar: 'تسمية الرابط بالعربية (اختياري)',
                        })}
                      </span>
                      <input
                        dir="rtl"
                        maxLength={40}
                        value={message.linkLabelAr ?? ''}
                        disabled={disabled}
                        onChange={(e) =>
                          updateMessage(message.id, { linkLabelAr: e.target.value })
                        }
                        placeholder={L({ en: 'Plan a visit', ar: 'خطّط لزيارتك' })}
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="field-label">
                        {L({
                          en: 'Destination URL (optional)',
                          ar: 'رابط الوجهة (اختياري)',
                        })}
                      </span>
                      <input
                        dir="ltr"
                        maxLength={500}
                        value={message.linkUrl ?? ''}
                        disabled={disabled}
                        onChange={(e) => updateMessage(message.id, { linkUrl: e.target.value })}
                        placeholder={L({
                          en: '/shop or https://… or https://wa.me/…',
                          ar: '/shop أو https://… أو https://wa.me/…',
                        })}
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </label>
                    <p className="text-[10px] leading-relaxed text-stone sm:col-span-2">
                      {L({
                        en: 'Use a same-site path like /shop, a valid https:// URL, or a safe wa.me / api.whatsapp.com link. Leave empty for a message without a link. Unsafe schemes and malformed links are blocked on save.',
                        ar: 'استخدم مسارًا داخليًا مثل /shop، أو رابط https:// صالحًا، أو رابط wa.me / api.whatsapp.com آمنًا. اتركه فارغًا لرسالة بلا رابط. وتُمنع المخططات غير الآمنة والروابط غير الصالحة عند الحفظ.',
                      })}
                    </p>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
