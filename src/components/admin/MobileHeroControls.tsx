import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import {
  MOBILE_HERO_DURATION_MAX,
  MOBILE_HERO_DURATION_MIN,
  MOBILE_HERO_DURATION_PRESETS,
  MOBILE_HERO_MAX_SLIDES_OPTIONS,
  MOBILE_HERO_OBJECT_POSITIONS,
  MOBILE_HERO_UPLOAD_FOLDER,
  addMobileHeroSlide,
  getActiveMobileHeroSlides,
  isValidMobileHeroDuration,
  moveMobileHeroSlide,
  normaliseMobileHeroMaxSlides,
  patchMobileHeroSlide,
  removeMobileHeroSlide,
  resolveMobileHeroObjectPosition,
  validateMobileHeroDraft,
} from '../../lib/mobileHeroRules.mjs';
import type {
  MobileHeroCarouselConfig,
  MobileHeroObjectPosition,
  MobileHeroSlide,
} from '../../types';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';
import MobileHeroImageUpload from './MobileHeroImageUpload';
import MobileHeroPreview from './MobileHeroPreview';

export const MOBILE_HERO_ERROR_COPY: Record<string, { en: string; ar: string }> = {
  invalid_max_slides: {
    en: 'Mobile Hero allows 4, 5, or 6 slides.',
    ar: 'تسمح واجهة الجوال بـ 4 أو 5 أو 6 شرائح.',
  },
  invalid_duration: {
    en: 'Mobile slide duration must be a whole number from 2 to 30 seconds.',
    ar: 'يجب أن تكون مدة شريحة الجوال عددًا صحيحًا من 2 إلى 30 ثانية.',
  },
  too_many_slides: {
    en: 'The mobile slide list is longer than the selected maximum. Remove slides or raise the maximum.',
    ar: 'قائمة شرائح الجوال أطول من الحد الأقصى المختار. احذف شرائح أو ارفع الحد الأقصى.',
  },
  missing_image: {
    en: 'Each visible mobile slide needs a mobile image. Upload one or hide the slide before saving.',
    ar: 'تحتاج كل شريحة جوال ظاهرة إلى صورة جوال. ارفع صورة أو أخفِ الشريحة قبل الحفظ.',
  },
  no_visible_slides: {
    en: 'Mobile Hero is enabled but has no visible slide image. Add a visible slide or turn Mobile Hero off.',
    ar: 'واجهة الجوال مفعّلة لكن لا توجد شريحة ظاهرة بصورة. أضف شريحة ظاهرة أو أوقف واجهة الجوال.',
  },
  invalid_config: {
    en: 'Mobile Hero settings are not valid.',
    ar: 'إعدادات واجهة الجوال غير صالحة.',
  },
};

const OBJECT_POSITION_LABELS: Record<MobileHeroObjectPosition, { en: string; ar: string }> = {
  center: { en: 'Center', ar: 'الوسط' },
  top: { en: 'Top', ar: 'الأعلى' },
  bottom: { en: 'Bottom', ar: 'الأسفل' },
  left: { en: 'Left', ar: 'اليسار' },
  right: { en: 'Right', ar: 'اليمين' },
};

function newMobileSlideId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `mobile-slide-${crypto.randomUUID()}`;
  }
  return `mobile-slide-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function MobileHeroControls({
  value,
  onChange,
  disabled = false,
  onBusyChange,
}: {
  value: MobileHeroCarouselConfig;
  onChange: (next: MobileHeroCarouselConfig) => void;
  disabled?: boolean;
  onBusyChange?: (key: string, busy: boolean) => void;
}) {
  const { L } = useLocale();
  const [showPreview, setShowPreview] = useState(false);
  const [customDuration, setCustomDuration] = useState(
    () => !MOBILE_HERO_DURATION_PRESETS.includes(value.durationSeconds),
  );
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  useEffect(() => {
    if (MOBILE_HERO_DURATION_PRESETS.includes(value.durationSeconds)) {
      setCustomDuration(false);
    }
  }, [value.durationSeconds]);

  const activeCount = getActiveMobileHeroSlides(value).length;
  const draftCheck = validateMobileHeroDraft(value);
  const durationValid = isValidMobileHeroDuration(value.durationSeconds);
  const atMaxSlides = value.slides.length >= value.maxSlides;
  const firstError = draftCheck.errors[0];

  const update = (patch: Partial<MobileHeroCarouselConfig>) => {
    onChange({ ...value, ...patch });
  };

  const updateSlide = (id: string, patch: Partial<MobileHeroSlide>) => {
    onChange({ ...value, slides: patchMobileHeroSlide(value.slides, id, patch) });
  };

  const addSlide = () => {
    const nextSlides = addMobileHeroSlide(value.slides, value.maxSlides, newMobileSlideId());
    if (nextSlides.length === value.slides.length) return;
    onChange({ ...value, slides: nextSlides });
  };

  const moveSlide = (index: number, direction: 'up' | 'down') => {
    onChange({ ...value, slides: moveMobileHeroSlide(value.slides, index, direction) });
  };

  const requestRemoveSlide = (slide: MobileHeroSlide, index: number) => {
    setDialog({
      title: {
        en: `Remove mobile slide ${index + 1}?`,
        ar: `حذف شريحة الجوال ${index + 1}؟`,
      },
      body: {
        en: 'The slide is removed from this draft. Nothing changes on the storefront until you Save & Publish. The uploaded image file stays untouched.',
        ar: 'تُزال الشريحة من هذه المسودة. لا يتغير شيء في المتجر حتى تضغط حفظ ونشر. يبقى ملف الصورة المرفوع دون تغيير.',
      },
      confirm: { en: 'Remove slide', ar: 'إزالة الشريحة' },
      danger: true,
      onConfirm: () => {
        onChange({ ...value, slides: removeMobileHeroSlide(value.slides, slide.id) });
      },
    });
  };

  return (
    <div className="space-y-4 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-hairline bg-sand/30 p-3 text-[11.5px] text-ink">
          <input
            type="checkbox"
            checked={value.enabled}
            disabled={disabled}
            onChange={(event) => update({ enabled: event.target.checked })}
            className="mt-0.5 h-4 w-4 accent-emerald"
          />
          <span>
            <span className="block font-semibold">
              {L({ en: 'Enable Mobile Hero on phones', ar: 'تفعيل واجهة الجوال على الهواتف' })}
            </span>
            <span className="mt-0.5 block text-[10.5px] leading-relaxed text-stone">
              {L({
                en: 'Phones only (below 768px). Tablet, laptop, and desktop hero stay unchanged.',
                ar: 'للهواتف فقط (أقل من 768 بكسل). تبقى واجهة الجهاز اللوحي واللابتوب والكمبيوتر دون تغيير.',
              })}
            </span>
          </span>
        </label>

        <label className="block rounded-xl border border-hairline bg-sand/30 p-3">
          <span className="field-label">
            {L({ en: 'Maximum slides', ar: 'الحد الأقصى للشرائح' })}
          </span>
          <select
            value={value.maxSlides}
            disabled={disabled}
            onChange={(event) => update({ maxSlides: normaliseMobileHeroMaxSlides(event.target.value) })}
            className="input-field mt-1 w-full !py-1.5 text-[11.5px]"
            aria-label={L({ en: 'Maximum slides', ar: 'الحد الأقصى للشرائح' })}
          >
            {MOBILE_HERO_MAX_SLIDES_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {L({ en: `${option} slides`, ar: `${option} شرائح` })}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[10px] leading-relaxed text-stone">
            {L({
              en: `${value.slides.length} of ${value.maxSlides} draft slides · ${activeCount} active`,
              ar: `${value.slides.length} من ${value.maxSlides} شرائح في المسودة · ${activeCount} نشطة`,
            })}
          </span>
        </label>

        <div className="rounded-xl border border-hairline bg-sand/30 p-3">
          <label className="block">
            <span className="field-label">
              {L({ en: 'Slide duration', ar: 'مدة الشريحة' })}
            </span>
            <select
              value={customDuration ? 'custom' : String(value.durationSeconds)}
              disabled={disabled}
              onChange={(event) => {
                const next = event.target.value;
                if (next === 'custom') {
                  setCustomDuration(true);
                  return;
                }
                setCustomDuration(false);
                update({ durationSeconds: Number(next) });
              }}
              className="input-field mt-1 w-full !py-1.5 text-[11.5px]"
              aria-label={L({ en: 'Slide duration', ar: 'مدة الشريحة' })}
            >
              {MOBILE_HERO_DURATION_PRESETS.map((seconds) => (
                <option key={seconds} value={String(seconds)}>
                  {L({ en: `${seconds} seconds`, ar: `${seconds} ثوانٍ` })}
                </option>
              ))}
              <option value="custom">{L({ en: 'Custom', ar: 'مخصص' })}</option>
            </select>
          </label>
          {customDuration && (
            <label className="mt-2 block">
              <span className="field-label">
                {L({ en: 'Custom duration (seconds)', ar: 'المدة المخصصة (ثوانٍ)' })}
              </span>
              <input
                type="number"
                dir="ltr"
                min={MOBILE_HERO_DURATION_MIN}
                max={MOBILE_HERO_DURATION_MAX}
                step={1}
                value={value.durationSeconds}
                disabled={disabled}
                onChange={(event) => update({ durationSeconds: Number(event.target.value) })}
                className="input-field mt-1 w-full !py-1.5 text-[11.5px]"
                aria-label={L({ en: 'Custom duration in seconds', ar: 'المدة المخصصة بالثواني' })}
              />
              <span
                className={`mt-1 block text-[10px] leading-relaxed ${
                  durationValid ? 'text-stone' : 'text-terracotta'
                }`}
              >
                {L({
                  en: 'Use whole seconds from 2 to 30.',
                  ar: 'استخدم ثوانٍ كاملة من 2 إلى 30.',
                })}
              </span>
            </label>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10.5px] leading-relaxed text-stone">
          {L({
            en: 'Manual navigation resets the full duration. The timer pauses on hidden tabs and stops for reduced motion or one slide.',
            ar: 'تُعيد التنقل اليدوي بدء المدة كاملة. يتوقف المؤقت عند إخفاء التبويب وعند تقليل الحركة أو مع شريحة واحدة.',
          })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPreview((open) => !open)}
            aria-expanded={showPreview}
            className="inline-flex items-center gap-1.5 rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-semibold text-emerald hover:border-emerald"
          >
            {showPreview
              ? L({ en: 'Hide preview', ar: 'إخفاء المعاينة' })
              : L({ en: 'Preview', ar: 'معاينة' })}
          </button>
          <button
            type="button"
            disabled={disabled || atMaxSlides}
            onClick={addSlide}
            className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-semibold text-emerald hover:border-emerald disabled:opacity-40"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            {L({ en: 'Add Slide', ar: 'إضافة شريحة' })}
          </button>
        </div>
      </div>

      {showPreview && <MobileHeroPreview config={value} />}

      {!draftCheck.ok && firstError && (
        <p
          role="status"
          className="rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-[10.5px] leading-relaxed text-gold-ink"
        >
          {L(MOBILE_HERO_ERROR_COPY[firstError] ?? MOBILE_HERO_ERROR_COPY.invalid_config)}
        </p>
      )}

      {value.slides.length === 0 ? (
        <p className="rounded-xl border border-dashed border-hairline bg-sand/30 px-3 py-3 text-[10.5px] text-stone">
          {L({
            en: 'No mobile slides are saved. Add a slide with a mobile image before enabling Mobile Hero.',
            ar: 'لا توجد شرائح جوال محفوظة. أضف شريحة بصورة جوال قبل تفعيل واجهة الجوال.',
          })}
        </p>
      ) : (
        <div className="space-y-3">
          {value.slides.map((slide, index) => (
            <div key={slide.id} className="rounded-xl border border-hairline bg-sand/30 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold text-ink">
                  {L({
                    en: `Mobile slide ${index + 1}`,
                    ar: `شريحة الجوال ${index + 1}`,
                  })}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="flex cursor-pointer items-center gap-1 text-[10.5px] font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={slide.visible}
                      disabled={disabled}
                      onChange={(event) => updateSlide(slide.id, { visible: event.target.checked })}
                      className="h-3.5 w-3.5 accent-emerald"
                    />
                    {L({ en: 'Visible on phones', ar: 'ظاهر على الهواتف' })}
                  </label>
                  <button
                    type="button"
                    disabled={disabled || index === 0}
                    onClick={() => moveSlide(index, 'up')}
                    aria-label={L({
                      en: `Move mobile slide ${index + 1} up`,
                      ar: `نقل شريحة الجوال ${index + 1} للأعلى`,
                    })}
                    className="rounded-full border border-hairline p-1.5 text-stone disabled:opacity-35"
                  >
                    <ArrowUp className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || index === value.slides.length - 1}
                    onClick={() => moveSlide(index, 'down')}
                    aria-label={L({
                      en: `Move mobile slide ${index + 1} down`,
                      ar: `نقل شريحة الجوال ${index + 1} للأسفل`,
                    })}
                    className="rounded-full border border-hairline p-1.5 text-stone disabled:opacity-35"
                  >
                    <ArrowDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => requestRemoveSlide(slide, index)}
                    aria-label={L({
                      en: `Remove mobile slide ${index + 1}`,
                      ar: `حذف شريحة الجوال ${index + 1}`,
                    })}
                    className="rounded-full border border-hairline p-1.5 text-terracotta disabled:opacity-35"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
                <div className="space-y-2.5">
                  <MobileHeroImageUpload
                    label={L({ en: 'Mobile Slide Image', ar: 'صورة شريحة الجوال' })}
                    value={slide.image}
                    onChange={(url) => updateSlide(slide.id, { image: url })}
                    folder={MOBILE_HERO_UPLOAD_FOLDER}
                    alt={slide.alt?.en || slide.alt?.ar || ''}
                    objectPosition={resolveMobileHeroObjectPosition(slide.objectPosition)}
                    disabled={disabled}
                    onBusyChange={(busy) => onBusyChange?.(`mobile:${slide.id}`, busy)}
                    hint={L({
                      en: 'Shown only in the phone Mobile Hero. It does not need a Desktop image or a Desktop slide.',
                      ar: 'تظهر فقط في واجهة الجوال. لا تحتاج إلى صورة كمبيوتر أو شريحة كمبيوتر.',
                    })}
                  />
                  <label className="block">
                    <span className="field-label">
                      {L({ en: 'Image focal point', ar: 'نقطة تركيز الصورة' })}
                    </span>
                    <select
                      value={slide.objectPosition ?? 'center'}
                      disabled={disabled}
                      onChange={(event) =>
                        updateSlide(slide.id, {
                          objectPosition: event.target.value as MobileHeroObjectPosition,
                        })
                      }
                      className="input-field mt-1 w-full !py-1.5 text-[11.5px]"
                      aria-label={L({
                        en: `Image focal point for mobile slide ${index + 1}`,
                        ar: `نقطة تركيز الصورة لشريحة الجوال ${index + 1}`,
                      })}
                    >
                      {MOBILE_HERO_OBJECT_POSITIONS.map((position) => (
                        <option key={position} value={position}>
                          {L(OBJECT_POSITION_LABELS[position])}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid content-start gap-2.5 sm:grid-cols-2">
                  <label className="block">
                    <span className="field-label">
                      {L({ en: 'Alt text (EN, optional)', ar: 'النص البديل (بالإنجليزية، اختياري)' })}
                    </span>
                    <input
                      dir="ltr"
                      value={slide.alt?.en ?? ''}
                      disabled={disabled}
                      onChange={(event) =>
                        updateSlide(slide.id, {
                          alt: { en: event.target.value, ar: slide.alt?.ar ?? '' },
                        })
                      }
                      placeholder={L({
                        en: 'Describe the mobile image for visitors',
                        ar: 'صف صورة الجوال للزوار',
                      })}
                      className="input-field !py-1.5 text-[11.5px]"
                      aria-label={L({
                        en: `Mobile slide ${index + 1} alt text in English`,
                        ar: `النص البديل لشريحة الجوال ${index + 1} بالإنجليزية`,
                      })}
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">
                      {L({ en: 'Alt text (AR, optional)', ar: 'النص البديل (بالعربية، اختياري)' })}
                    </span>
                    <input
                      dir="rtl"
                      value={slide.alt?.ar ?? ''}
                      disabled={disabled}
                      onChange={(event) =>
                        updateSlide(slide.id, {
                          alt: { en: slide.alt?.en ?? '', ar: event.target.value },
                        })
                      }
                      placeholder={L({
                        en: 'Arabic alt text',
                        ar: 'النص البديل بالعربية',
                      })}
                      className="input-field !py-1.5 text-[11.5px]"
                      aria-label={L({
                        en: `Mobile slide ${index + 1} alt text in Arabic`,
                        ar: `النص البديل لشريحة الجوال ${index + 1} بالعربية`,
                      })}
                    />
                  </label>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-stone">
        {L({
          en: 'Mobile Hero slides, images, timing, and focal points are saved separately from the Desktop Hero Carousel. Saving preserves every Desktop setting.',
          ar: 'تُحفظ شرائح واجهة الجوال وصورها وتوقيتها ونقاط تركيزها بشكل منفصل عن واجهة الكمبيوتر. يحافظ الحفظ على جميع إعدادات الكمبيوتر.',
        })}
      </p>

      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
