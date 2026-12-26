/**
 * Mobile / Tablet Hero multi-image editor nested inside each slide of
 * StorefrontControls. Reuses AdminImageUpload (`storefront/hero`), follows the
 * GalleryHeroControls add/reorder/remove pattern, and never deletes storage objects.
 */
import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import {
  MOBILE_HERO_FOCAL_OPTIONS,
  appendMobileImage,
  getEditableMobileImages,
  moveMobileImage,
  removeMobileImageAt,
  resolveMobileImageTone,
} from '../../lib/mobileHeroImages.mjs';
import type { HeroSlide, MobileHeroFocalPreset, MobileHeroImageMeta, MobileHeroTone } from '../../types';
import AdminImageUpload from './AdminImageUpload';

interface Props {
  slide: HeroSlide;
  disabled?: boolean;
  onChange: (patch: Partial<HeroSlide>) => void;
  onBusyChange: (key: string, busy: boolean) => void;
}

export default function MobileHeroImagesEditor({ slide, disabled = false, onChange, onBusyChange }: Props) {
  const { L } = useLocale();
  const [newImageUrl, setNewImageUrl] = useState('');
  const [feedback, setFeedback] = useState('');

  const items = getEditableMobileImages(slide);
  const metaMap: Record<string, MobileHeroImageMeta> = slide.mobileImageMeta ?? {};
  const isLegacySingleOnly = !Array.isArray(slide.mobileImages) && Boolean((slide.mobileImage ?? '').trim());

  const commitList = (nextList: string[], nextMeta: Record<string, MobileHeroImageMeta> = metaMap) => {
    const patch: Partial<HeroSlide> = {
      mobileImages: nextList,
      mobileImage: nextList[0] ?? '',
    };
    if (Object.keys(nextMeta).length > 0) {
      patch.mobileImageMeta = nextMeta;
    } else if (slide.mobileImageMeta) {
      patch.mobileImageMeta = undefined;
    }
    onChange(patch);
  };

  const handleAddUrl = (url: string) => {
    const trimmed = url.trim();
    if (!trimmed) {
      setNewImageUrl('');
      return;
    }
    const result = appendMobileImage(items, trimmed);
    if (result.duplicate) {
      setFeedback(
        L({
          en: 'This image is already in the list.',
          ar: 'هذه الصورة موجودة بالفعل في القائمة.',
        }),
      );
      setNewImageUrl('');
      return;
    }
    if (result.added) {
      setFeedback(
        L({
          en: 'Added portrait image. Save & Publish to apply.',
          ar: 'تمت إضافة الصورة العمودية. اضغط حفظ ونشر للتطبيق.',
        }),
      );
      commitList(result.list);
    }
    setNewImageUrl('');
  };

  const handleReplaceAt = (index: number, url: string) => {
    const trimmed = url.trim();
    if (!trimmed) {
      handleRemoveAt(index);
      return;
    }
    const oldSrc = items[index];
    if (trimmed === oldSrc) return;
    if (items.some((existing, idx) => idx !== index && existing === trimmed)) {
      setFeedback(
        L({
          en: 'That image is already included in another slot on this slide.',
          ar: 'هذه الصورة مستخدمة بالفعل في موضع آخر ضمن هذه الشريحة.',
        }),
      );
      return;
    }
    const nextList = items.map((src, idx) => (idx === index ? trimmed : src));
    const nextMeta = { ...metaMap };
    if (oldSrc && nextMeta[oldSrc]) {
      nextMeta[trimmed] = nextMeta[oldSrc];
      delete nextMeta[oldSrc];
    }
    setFeedback('');
    commitList(nextList, nextMeta);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    setFeedback('');
    commitList(moveMobileImage(items, index, direction));
  };

  const handleRemoveAt = (index: number) => {
    const removedSrc = items[index];
    const nextList = removeMobileImageAt(items, index);
    const nextMeta = { ...metaMap };
    if (removedSrc && nextMeta[removedSrc]) {
      delete nextMeta[removedSrc];
    }
    setFeedback(
      L({
        en: 'Removed from this slide (storage file stays intact). Save & Publish to apply.',
        ar: 'أُزيلت من هذه الشريحة (يبقى ملف التخزين محفوظًا). اضغط حفظ ونشر للتطبيق.',
      }),
    );
    commitList(nextList, nextMeta);
  };

  const updateMeta = (src: string, patch: Partial<MobileHeroImageMeta>) => {
    const prev = metaMap[src] ?? {};
    const merged: MobileHeroImageMeta = { ...prev, ...patch };
    const nextMeta = { ...metaMap };
    if (!merged.tone && !merged.focal) {
      delete nextMeta[src];
    } else {
      nextMeta[src] = merged;
    }
    commitList(items, nextMeta);
  };

  return (
    <div className="space-y-3 rounded-xl border border-hairline bg-ivory/60 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="field-label !text-ink">
            {L({
              en: 'Mobile / Tablet Portrait Images (< 1024px)',
              ar: 'صور الجوال والأجهزة اللوحية العمودية (أقل من 1024px)',
            })}
          </p>
          <p className="mt-0.5 text-[10px] leading-relaxed text-stone">
            {L({
              en: 'Portrait 9:16 or 3:4 recommended. Images rotate on each slide visit below 1024px without changing desktop.',
              ar: 'يُفضّل قياس عمودي 9:16 أو 3:4. تتبدل الصور عند كل زيارة للشريحة أسفل 1024px دون تغيير سطح المكتب.',
            })}
          </p>
        </div>
        <span className="rounded-full border border-hairline bg-white px-2.5 py-0.5 text-[10px] font-semibold tabular-nums text-stone">
          {items.length}{' '}
          {L({
            en: items.length === 1 ? 'image' : 'images',
            ar: items.length === 1 ? 'صورة' : 'صور',
          })}
        </span>
      </div>

      {isLegacySingleOnly && (
        <p className="rounded-lg border border-hairline bg-white px-2.5 py-1.5 text-[10px] leading-snug text-stone">
          {L({
            en: 'Using legacy single mobile image. Add another image or reorder to save a custom list.',
            ar: 'تُستخدم الصورة الفردية القديمة للجوال. أضف صورة أخرى أو أعد الترتيب لحفظ قائمة مخصصة.',
          })}
        </p>
      )}

      {items.length === 0 && (
        <p className="rounded-lg border border-gold/35 bg-gold/10 px-2.5 py-1.5 text-[10px] leading-snug text-gold-ink">
          {L({
            en: 'No separate mobile images — currently falling back to the desktop/default image.',
            ar: 'لا توجد صور مخصصة للجوال — تُستخدم حاليًا الصورة الافتراضية / سطح المكتب.',
          })}
        </p>
      )}

      <div className="space-y-2.5">
        {items.map((src, index) => {
          const effectiveTone = resolveMobileImageTone(src, slide);
          const explicitTone = metaMap[src]?.tone ?? '';
          const explicitFocal = metaMap[src]?.focal ?? '';
          return (
            <div
              key={`${slide.id}-mobile-item-${src}`}
              className="rounded-xl border border-hairline bg-white p-3"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-sand px-1.5 text-[10px] font-semibold tabular-nums text-ink">
                    {index + 1}
                  </span>
                  {index === 0 && (
                    <span className="rounded-full border border-emerald/25 bg-emerald-mist px-2 py-0.5 text-[9.5px] font-semibold text-emerald">
                      {L({ en: 'Primary / Default', ar: 'الأساسية / الافتراضية' })}
                    </span>
                  )}
                  <span className="rounded-full border border-hairline bg-ivory px-2 py-0.5 text-[9.5px] text-stone">
                    {effectiveTone === 'light'
                      ? L({ en: 'Light ivory veil', ar: 'غطاء عاجي فاتح' })
                      : L({ en: 'Dark emerald veil', ar: 'غطاء زمردي داكن' })}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={disabled || index === 0}
                    onClick={() => handleMove(index, -1)}
                    className="btn-icon h-7 w-7 disabled:opacity-40"
                    aria-label={L({ en: 'Move image up', ar: 'تحريك الصورة لأعلى' })}
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || index === items.length - 1}
                    onClick={() => handleMove(index, 1)}
                    className="btn-icon h-7 w-7 disabled:opacity-40"
                    aria-label={L({ en: 'Move image down', ar: 'تحريك الصورة لأسفل' })}
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveAt(index)}
                    className="btn-icon h-7 w-7 text-terracotta disabled:opacity-40"
                    aria-label={L({ en: 'Remove image from slide', ar: 'إزالة الصورة من الشريحة' })}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-[1fr_190px]">
                <AdminImageUpload
                  label={L({ en: `Mobile image ${index + 1}`, ar: `صورة الجوال ${index + 1}` })}
                  value={src}
                  onChange={(url) => handleReplaceAt(index, url)}
                  folder="storefront/hero"
                  alt={`${slide.alt.en || slide.title.en} — mobile ${index + 1}`}
                  disabled={disabled}
                  previewClassName="h-36 w-[96px]"
                  onBusyChange={(busy) => onBusyChange(`${slide.id}-mobile-${index}`, busy)}
                />

                <div className="space-y-2">
                  <label className="block">
                    <span className="field-label">
                      {L({ en: 'Overlay tone', ar: 'نمط الغطاء' })}
                    </span>
                    <select
                      value={explicitTone}
                      disabled={disabled}
                      onChange={(e) =>
                        updateMeta(src, {
                          tone: (e.target.value || undefined) as MobileHeroTone | undefined,
                        })
                      }
                      className="input-field !py-1.5 text-[11px]"
                    >
                      <option value="">
                        {L({
                          en: `Auto (${effectiveTone === 'light' ? 'Light ivory' : 'Dark emerald'})`,
                          ar: `تلقائي (${effectiveTone === 'light' ? 'عاجي فاتح' : 'زمردي داكن'})`,
                        })}
                      </option>
                      <option value="light">{L({ en: 'Light ivory', ar: 'عاجي فاتح' })}</option>
                      <option value="dark">{L({ en: 'Dark emerald', ar: 'زمردي داكن' })}</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="field-label">
                      {L({ en: 'Focal position', ar: 'موضع التركيز' })}
                    </span>
                    <select
                      value={explicitFocal}
                      disabled={disabled}
                      onChange={(e) =>
                        updateMeta(src, {
                          focal: (e.target.value || undefined) as MobileHeroFocalPreset | undefined,
                        })
                      }
                      className="input-field !py-1.5 text-[11px]"
                    >
                      {MOBILE_HERO_FOCAL_OPTIONS.map((option) => (
                        <option key={option.value || 'auto'} value={option.value}>
                          {L({ en: option.en, ar: option.ar })}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add another portrait image via existing AdminImageUpload */}
      <div className="rounded-xl border border-dashed border-emerald/30 bg-white p-3">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{L({ en: 'Add another mobile/tablet image', ar: 'إضافة صورة أخرى للجوال واللوحي' })}</span>
        </div>
        <AdminImageUpload
          label={L({ en: 'Upload new portrait', ar: 'رفع صورة عمودية جديدة' })}
          value={newImageUrl}
          onChange={handleAddUrl}
          folder="storefront/hero"
          alt={`${slide.alt.en || slide.title.en} — new mobile image`}
          disabled={disabled}
          previewClassName="h-24 w-[68px]"
          onBusyChange={(busy) => onBusyChange(`${slide.id}-mobile-new`, busy)}
        />
      </div>

      {feedback && (
        <p role="status" className="text-[10.5px] leading-snug text-emerald">
          {feedback}
        </p>
      )}
    </div>
  );
}
