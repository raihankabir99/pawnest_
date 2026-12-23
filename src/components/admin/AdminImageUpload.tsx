/**
 * Reusable simple image field for Admin screens.
 *
 * Preview + native file picker + Upload/Replace/Remove. It keeps the old image
 * in place until a new upload succeeds, validates type/size first, and never
 * deletes storage objects (record references only). An optional Advanced
 * disclosure keeps legacy URL/path compatibility without exposing it by default.
 */
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { validateImageFile } from '../../lib/catalogRules.mjs';
import { uploadAdminImage } from '../../lib/adminImages';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';

const uploadInputId = () => `admin-image-${Math.random().toString(36).slice(2, 10)}`;

export default function AdminImageUpload({
  label,
  value,
  onChange,
  folder,
  alt,
  disabled = false,
  onBusyChange,
  previewClassName = 'h-36 w-full max-w-[260px]',
  fit = 'cover',
  hint,
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  folder: string;
  alt?: string;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  previewClassName?: string;
  fit?: 'cover' | 'contain';
  hint?: string;
}) {
  const { L } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useRef(uploadInputId()).current;
  const [uploading, setUploading] = useState(false);
  const [broken, setBroken] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  const busy = uploading || disabled;

  useEffect(() => {
    setBroken(false);
  }, [value]);

  const errorText = (raw: string) => {
    if (/JPEG|PNG|WebP|AVIF/i.test(raw)) {
      return L({
        en: raw,
        ar: 'الصور المسموحة: JPEG أو PNG أو WebP أو AVIF فقط.',
      });
    }
    if (/5 MB/i.test(raw)) {
      return L({ en: raw, ar: 'حجم الصورة أكبر من 5 ميغابايت.' });
    }
    if (/empty|unreadable/i.test(raw)) {
      return L({ en: raw, ar: 'ملف الصورة فارغ أو غير قابل للقراءة.' });
    }
    if (/Sign in/i.test(raw)) {
      return L({ en: raw, ar: 'سجّل الدخول بحساب مدير أولًا.' });
    }
    return raw;
  };

  const handleFile = async (file: File | null) => {
    if (!file || busy) return;
    setMessage('');
    setError('');
    const check = validateImageFile(file);
    if (!check.ok) {
      setError(errorText(check.error));
      return;
    }
    setUploading(true);
    onBusyChange?.(true);
    try {
      const url = await uploadAdminImage(file, folder);
      onChange(url);
      setBroken(false);
      setMessage(
        L({
          en: 'Image uploaded. Save to apply the change.',
          ar: 'تم رفع الصورة. احفظ لتطبيق التغيير.',
        }),
      );
    } catch (cause) {
      setError(errorText(cause instanceof Error ? cause.message : 'Image upload failed.'));
    } finally {
      setUploading(false);
      onBusyChange?.(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const requestRemove = () => {
    if (busy) return;
    setDialog({
      title: { en: 'Remove this image?', ar: 'إزالة هذه الصورة؟' },
      body: {
        en: 'The image will be removed from this record after you save. The file and other records that use it stay untouched.',
        ar: 'ستُزال الصورة من هذا السجل بعد الحفظ. يبقى الملف والسجلات الأخرى التي تستخدمه دون تغيير.',
      },
      confirm: { en: 'Remove image', ar: 'إزالة الصورة' },
      danger: true,
      onConfirm: () => {
        onChange('');
        setBroken(false);
        setError('');
        setMessage(
          L({
            en: 'Image removed from this record. Save to apply the change.',
            ar: 'أُزيلت الصورة من هذا السجل. احفظ لتطبيق التغيير.',
          }),
        );
      },
    });
  };

  return (
    <div className="block min-w-0">
      <span className="field-label">{label}</span>
      {hint && <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">{hint}</p>}

      <div className="mt-1.5 flex flex-col gap-2.5 sm:flex-row sm:items-start">
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-hairline bg-ivory ${previewClassName}`}
        >
          {value && !broken ? (
            <img
              src={value}
              alt={alt || L({ en: 'Image preview', ar: 'معاينة الصورة' })}
              className={`h-full w-full ${fit === 'contain' ? 'object-contain p-2' : 'object-cover'}`}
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
                  : L({ en: 'No image yet', ar: 'لا توجد صورة بعد' })}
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
              accept="image/jpeg,image/png,image/webp,image/avif"
              disabled={busy}
              onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
              aria-label={
                value
                  ? L({ en: 'Replace image', ar: 'استبدال الصورة' })
                  : L({ en: 'Upload image', ar: 'رفع صورة' })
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
                aria-label={L({ en: 'Uploading image', ar: 'رفع الصورة' })}
                className="h-1.5 w-full max-w-[260px] overflow-hidden rounded-full bg-sand"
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
              en: 'JPEG, PNG, WebP or AVIF · up to 5 MB',
              ar: 'JPEG أو PNG أو WebP أو AVIF · حتى 5 ميغابايت',
            })}
          </p>

          <details className="text-[10.5px] text-stone">
            <summary className="cursor-pointer select-none font-semibold text-stone hover:text-emerald">
              {L({ en: 'Advanced: existing image link', ar: 'متقدم: رابط صورة موجودة' })}
            </summary>
            <p className="mt-1 leading-relaxed">
              {L({
                en: 'For legacy records only. Normal updates should use Upload or Replace Image.',
                ar: 'للسجلات القديمة فقط. استخدم رفع الصورة أو استبدالها للتحديثات العادية.',
              })}
            </p>
            <input
              dir="ltr"
              value={value}
              disabled={busy}
              onChange={(event) => {
                onChange(event.target.value);
                setError('');
              }}
              aria-label={L({ en: 'Existing image link', ar: 'رابط الصورة الحالي' })}
              placeholder="/images/... or https://..."
              className="input-field mt-1.5 !py-1.5 text-[11px]"
            />
          </details>
        </div>
      </div>

      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
