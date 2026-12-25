/**
 * Phone-only Mobile Hero image field.
 * Reuses the existing Admin upload infrastructure (`catalog-images` bucket),
 * adds mobile-only type/size/dimension checks (3 MB, WebP/JPG/PNG, 750×1000
 * recommendation) and keeps the previous image if a replacement fails.
 */
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { uploadAdminImage } from '../../lib/adminImages';
import { readImageDimensions } from '../../lib/mobileHeroImage';
import {
  MOBILE_HERO_IMAGE_MAX_BYTES,
  MOBILE_HERO_INFO,
  evaluateMobileHeroImageDimensions,
  validateMobileHeroImageFile,
} from '../../lib/mobileHeroRules.mjs';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';
import { localizeError } from './adminMessages';

const uploadInputId = () => `mobile-hero-image-${Math.random().toString(36).slice(2, 10)}`;

const IMAGE_ERROR_COPY: Record<string, { en: string; ar: string }> = {
  no_file: { en: 'No image file was selected.', ar: 'لم يتم اختيار ملف صورة.' },
  type: {
    en: 'Use a WebP, JPG, or PNG image for the mobile hero.',
    ar: 'استخدم صورة WebP أو JPG أو PNG لواجهة الجوال.',
  },
  empty: {
    en: 'The image file is empty or unreadable.',
    ar: 'ملف الصورة فارغ أو غير قابل للقراءة.',
  },
  size: {
    en: 'The mobile hero image must be 3 MB or smaller.',
    ar: 'يجب ألا يزيد حجم صورة واجهة الجوال على 3 ميغابايت.',
  },
  unreadable: {
    en: 'The image dimensions could not be read. Try another WebP, JPG, or PNG image.',
    ar: 'تعذّرت قراءة أبعاد الصورة. جرّب صورة أخرى بصيغة WebP أو JPG أو PNG.',
  },
};

export default function MobileHeroImageUpload({
  label,
  value,
  onChange,
  folder,
  alt,
  objectPosition = '50% 50%',
  disabled = false,
  onBusyChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  folder: string;
  alt?: string;
  objectPosition?: string;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  hint?: string;
}) {
  const { L } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useRef(uploadInputId()).current;
  const [uploading, setUploading] = useState(false);
  const [broken, setBroken] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  const busy = uploading || disabled;

  useEffect(() => {
    setBroken(false);
  }, [value]);

  const errorText = (raw: string | undefined) =>
    localizeError(raw, { en: 'Image upload failed.', ar: 'فشل رفع الصورة.' }, L);

  const copyFor = (code: string | undefined) =>
    L(
      IMAGE_ERROR_COPY[code ?? ''] ?? {
        en: 'Image upload failed.',
        ar: 'فشل رفع الصورة.',
      },
    );

  const handleFile = async (file: File | null) => {
    if (!file || busy) return;
    setMessage('');
    setError('');
    setWarning('');
    const check = validateMobileHeroImageFile(file);
    if (!check.ok) {
      setError(copyFor(check.code));
      return;
    }
    setUploading(true);
    onBusyChange?.(true);
    try {
      let width = 0;
      let height = 0;
      try {
        const dimensions = await readImageDimensions(file);
        width = dimensions.width;
        height = dimensions.height;
      } catch {
        setError(copyFor('unreadable'));
        return;
      }
      const dimensionsCheck = evaluateMobileHeroImageDimensions(width, height);
      if (!dimensionsCheck.ok) {
        setError(copyFor(dimensionsCheck.code));
        return;
      }
      let warningText = '';
      if (dimensionsCheck.warning === 'aspect_ratio') {
        warningText = L({
          en: `Image is ${width}×${height} px. Recommended 750 × 1000 px (3:4). The phone hero will crop it to fill the slide.`,
          ar: `أبعاد الصورة ${width}×${height} بكسل. المقاس الموصى به 750 × 1000 بكسل (3:4). ستُقص الصورة لملء شريحة الجوال.`,
        });
      } else if (dimensionsCheck.warning === 'recommended_size') {
        warningText = L({
          en: `Image is ${width}×${height} px. Recommended size is 750 × 1000 px (3:4).`,
          ar: `أبعاد الصورة ${width}×${height} بكسل. المقاس الموصى به 750 × 1000 بكسل (3:4).`,
        });
      }
      const url = await uploadAdminImage(file, folder);
      onChange(url);
      setBroken(false);
      setWarning(warningText);
      setMessage(
        L({
          en: 'Mobile image uploaded. Save to apply the change.',
          ar: 'تم رفع صورة الجوال. احفظ لتطبيق التغيير.',
        }),
      );
    } catch (cause) {
      setError(errorText(cause instanceof Error ? cause.message : undefined));
    } finally {
      setUploading(false);
      onBusyChange?.(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const requestRemove = () => {
    if (busy) return;
    setDialog({
      title: { en: 'Remove this mobile image?', ar: 'إزالة صورة الجوال؟' },
      body: {
        en: 'The image will be removed from this mobile slide after you save. The file and other records that use it stay untouched.',
        ar: 'ستُزال الصورة من شريحة الجوال بعد الحفظ. يبقى الملف والسجلات الأخرى التي تستخدمه دون تغيير.',
      },
      confirm: { en: 'Remove image', ar: 'إزالة الصورة' },
      danger: true,
      onConfirm: () => {
        onChange('');
        setBroken(false);
        setError('');
        setWarning('');
        setMessage(
          L({
            en: 'Mobile image removed from this slide. Save to apply the change.',
            ar: 'أُزيلت صورة الجوال من هذه الشريحة. احفظ لتطبيق التغيير.',
          }),
        );
      },
    });
  };

  const maxMegabytes = MOBILE_HERO_IMAGE_MAX_BYTES / (1024 * 1024);

  return (
    <div className="block min-w-0">
      <span className="field-label">{label}</span>
      {hint && <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">{hint}</p>}

      <div className="mt-1.5 flex flex-col gap-2.5">
        <div className="flex h-[190px] w-[142px] max-w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border border-hairline bg-ivory">
          {value && !broken ? (
            <img
              src={value}
              alt={alt || L({ en: 'Mobile image preview', ar: 'معاينة صورة الجوال' })}
              className="h-full w-full object-cover"
              style={{ objectPosition }}
              onError={() => setBroken(true)}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1 px-3 text-center text-stone">
              {value ? (
                <AlertTriangle className="h-4 w-4 text-gold-ink" aria-hidden="true" />
              ) : (
                <ImageIcon className="h-5 w-5" aria-hidden="true" />
              )}
              <span className="text-[10px] leading-snug">
                {value
                  ? L({ en: 'Preview unavailable', ar: 'المعاينة غير متاحة' })
                  : L({ en: 'No mobile image yet', ar: 'لا توجد صورة جوال بعد' })}
              </span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={inputId}
              className={`inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-emerald px-3.5 py-1.5 text-[10.5px] font-semibold text-ivory hover:bg-emerald-deep ${
                busy ? 'pointer-events-none opacity-60' : ''
              }`}
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {uploading
                ? L({ en: 'Uploading…', ar: 'جارٍ الرفع…' })
                : value
                  ? L({ en: 'Replace Image', ar: 'استبدال الصورة' })
                  : L({ en: 'Upload Image', ar: 'رفع صورة' })}
            </label>
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
              aria-label={
                value
                  ? L({ en: 'Replace mobile hero image', ar: 'استبدال صورة واجهة الجوال' })
                  : L({ en: 'Upload mobile hero image', ar: 'رفع صورة واجهة الجوال' })
              }
              className="sr-only"
            />
            {value && (
              <button
                type="button"
                disabled={busy}
                onClick={requestRemove}
                className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full border border-terracotta/30 px-3.5 py-1.5 text-[10.5px] font-semibold text-terracotta hover:bg-terracotta/10 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {L({ en: 'Remove Image', ar: 'إزالة الصورة' })}
              </button>
            )}
          </div>

          {uploading && (
            <div className="space-y-1" aria-live="polite">
              <div
                role="progressbar"
                aria-label={L({ en: 'Uploading mobile image', ar: 'رفع صورة الجوال' })}
                className="h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-sand"
              >
                <span className="block h-full w-1/2 animate-pulse rounded-full bg-emerald" />
              </div>
              <p className="text-[10px] text-stone">
                {L({ en: 'Uploading image…', ar: 'جارٍ رفع الصورة…' })}
              </p>
            </div>
          )}

          {message && (
            <p
              role="status"
              className="flex items-start gap-1.5 rounded-xl border border-emerald/25 bg-emerald-mist px-3 py-2 text-[10.5px] leading-relaxed text-emerald"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{message}</span>
            </p>
          )}
          {warning && (
            <p
              role="status"
              className="flex items-start gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-[10.5px] leading-relaxed text-gold-ink"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{warning}</span>
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-xl border border-terracotta/30 bg-terracotta/5 px-3 py-2 text-[10.5px] leading-relaxed text-terracotta"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          <p className="text-[10px] leading-relaxed text-stone">
            {L({
              en: `WebP, JPG or PNG · up to ${maxMegabytes} MB · recommended ${MOBILE_HERO_INFO.recommendedWidth} × ${MOBILE_HERO_INFO.recommendedHeight} px (3:4)`,
              ar: `WebP أو JPG أو PNG · حتى ${maxMegabytes} ميغابايت · الموصى به ${MOBILE_HERO_INFO.recommendedWidth} × ${MOBILE_HERO_INFO.recommendedHeight} بكسل (3:4)`,
            })}
          </p>
        </div>
      </div>

      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
