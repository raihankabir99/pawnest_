import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { useLocale } from '../../context/LocaleContext';
import { moveBundleInclude } from '../../lib/promotions';
import { usePromoRules } from '../../lib/promoCodes';
import {
  loadRemoteStorefrontConfig,
  resetStorefrontConfigLocal,
  saveStorefrontConfig,
  useStorefrontConfig,
} from '../../lib/storefrontConfig';
import type { GalleryHeroConfig, HeroSlide, RoyalBundleConfig, ShopCategoryConfig } from '../../types';
import { Panel, Pill } from './ui';
import AdminImageUpload from './AdminImageUpload';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';
import { localizeCause, localizeError } from './adminMessages';
import GalleryHeroControls from './GalleryHeroControls';

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function newIncludeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `bundle-include-${crypto.randomUUID()}`;
  }
  return `bundle-include-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

type StatusKind = 'success' | 'local' | 'error';

interface StatusState {
  kind: StatusKind;
  text: string;
  conflict?: boolean;
}

export default function StorefrontControls() {
  const { L } = useLocale();
  const config = useStorefrontConfig();
  const promoRules = usePromoRules();
  const { notify } = useStore();

  const [autoplay, setAutoplay] = useState(config.heroCarousel.autoplay);
  const [intervalMs, setIntervalMs] = useState(config.heroCarousel.intervalMs);
  const [slides, setSlides] = useState<HeroSlide[]>(config.heroCarousel.slides);
  const [galleryHero, setGalleryHero] = useState<GalleryHeroConfig>(config.galleryHero);
  const [shopCategories, setShopCategories] = useState<ShopCategoryConfig[]>(config.shopCategories);
  const [royalBundle, setRoyalBundle] = useState<RoyalBundleConfig>(config.royalBundle);
  const [offersSectionVisible, setOffersSectionVisible] = useState(
    config.offersSectionVisible !== false,
  );
  const [promoVisible, setPromoVisible] = useState(config.promoVisible !== false);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [status, setStatus] = useState<StatusState | null>(null);
  const [formError, setFormError] = useState('');
  const [uploadingFields, setUploadingFields] = useState<Record<string, boolean>>({});
  const [baseline, setBaseline] = useState('');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const savingRef = useRef(false);
  const anyUploading = Object.values(uploadingFields).some(Boolean);

  const currentSnapshot = JSON.stringify({
    autoplay,
    intervalMs,
    slides,
    galleryHero,
    shopCategories,
    royalBundle,
    offersSectionVisible,
    promoVisible,
  });
  const dirty = baseline !== '' && currentSnapshot !== baseline;

  useEffect(() => {
    setAutoplay(config.heroCarousel.autoplay);
    setIntervalMs(config.heroCarousel.intervalMs);
    setSlides(config.heroCarousel.slides);
    setGalleryHero(config.galleryHero);
    setShopCategories(config.shopCategories);
    setRoyalBundle(config.royalBundle);
    setOffersSectionVisible(config.offersSectionVisible !== false);
    setPromoVisible(config.promoVisible !== false);
    setBaseline(
      JSON.stringify({
        autoplay: config.heroCarousel.autoplay,
        intervalMs: config.heroCarousel.intervalMs,
        slides: config.heroCarousel.slides,
        galleryHero: config.galleryHero,
        shopCategories: config.shopCategories,
        royalBundle: config.royalBundle,
        offersSectionVisible: config.offersSectionVisible !== false,
        promoVisible: config.promoVisible !== false,
      }),
    );
  }, [config]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const setSlideUploading = (id: string, busy: boolean) =>
    setUploadingFields((prev) => ({ ...prev, [id]: busy }));

  const updateSlide = (index: number, patch: Partial<HeroSlide>) => {
    setSlides((prev) => prev.map((slide, idx) => (idx === index ? { ...slide, ...patch } : slide)));
  };

  const updateCategory = (index: number, patch: Partial<ShopCategoryConfig>) => {
    setShopCategories((prev) => prev.map((cat, idx) => (idx === index ? { ...cat, ...patch } : cat)));
  };

  const updateInclude = (index: number, patch: Partial<RoyalBundleConfig['includes'][number]>) => {
    setRoyalBundle((prev) => ({
      ...prev,
      includes: prev.includes.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    }));
  };

  const addInclude = () => {
    setRoyalBundle((prev) => ({
      ...prev,
      includes: [...prev.includes, { id: newIncludeId(), en: '', ar: '' }],
    }));
  };

  const removeInclude = (index: number) => {
    setRoyalBundle((prev) => ({
      ...prev,
      includes: prev.includes.filter((_, idx) => idx !== index),
    }));
  };

  const moveInclude = (index: number, direction: 'up' | 'down') => {
    setRoyalBundle((prev) => ({
      ...prev,
      includes: moveBundleInclude(prev.includes, index, direction),
    }));
  };

  const handleSave = async () => {
    if (savingRef.current || anyUploading) return;
    setFormError('');
    setStatus(null);

    const price = Number(royalBundle.price);
    const compareAt = Number(royalBundle.compareAt);
    if (!Number.isFinite(price) || price <= 0) {
      setFormError(L({ en: 'Bundle price must be a number greater than 0.', ar: 'يجب أن يكون سعر الباقة رقمًا أكبر من 0.' }));
      return;
    }
    if (!Number.isFinite(compareAt) || compareAt < 0) {
      setFormError(L({ en: 'Compare-at price must be 0 or more.', ar: 'يجب أن يكون السعر قبل الخصم 0 أو أكثر.' }));
      return;
    }
    if (royalBundle.campaignEndsAt && !Number.isFinite(Date.parse(royalBundle.campaignEndsAt))) {
      setFormError(
        L({
          en: 'Campaign expiry date is invalid. Choose a valid date or clear it.',
          ar: 'تاريخ انتهاء الحملة غير صالح. اختر تاريخًا صحيحًا أو امسحه.',
        }),
      );
      return;
    }
    if (royalBundle.includes.some((item) => !item.en.trim() && !(item.ar ?? '').trim())) {
      setFormError(
        L({
          en: 'Each included item needs English or Arabic text. Delete unused rows before saving.',
          ar: 'يحتاج كل عنصر مضمن إلى نص بالإنجليزية أو العربية. احذف الصفوف غير المستخدمة قبل الحفظ.',
        }),
      );
      return;
    }
    if (slides.some((slide) => slide.visible && !slide.image.trim())) {
      setFormError(
        L({
          en: 'Each visible hero slide needs an image. Upload one or hide the slide before saving.',
          ar: 'تحتاج كل شريحة ظاهرة في الواجهة إلى صورة. ارفع صورة أو أخفِ الشريحة قبل الحفظ.',
        }),
      );
      return;
    }
    if (royalBundle.enabled && !String(royalBundle.image ?? '').trim()) {
      setFormError(
        L({
          en: 'The enabled Royal Starter Bundle needs an image. Upload one or disable the bundle before saving.',
          ar: 'تحتاج «باقة البداية الملكية» المفعّلة إلى صورة. ارفع صورة أو عطّل الباقة قبل الحفظ.',
        }),
      );
      return;
    }

    const nextIncludes = royalBundle.includes.map((item) => ({
      ...item,
      en: item.en.trim(),
      ar: (item.ar ?? '').trim(),
    }));

    savingRef.current = true;
    setSaving(true);
    try {
      const result = await saveStorefrontConfig({
        heroCarousel: {
          autoplay,
          intervalMs: Math.max(2500, Math.min(15000, Number(intervalMs) || 5500)),
          slides: [...slides].sort((a, b) => a.order - b.order),
        },
        galleryHero: {
          ...galleryHero,
          images: galleryHero.images
            .filter((item) => item.image.trim())
            .map((item, index) => ({ ...item, order: index + 1 })),
        },
        shopCategories: [...shopCategories].sort((a, b) => a.order - b.order),
        royalBundle: {
          ...royalBundle,
          price,
          compareAt,
          includes: nextIncludes,
        },
        offersSectionVisible,
        promoVisible,
      });

      if (result.conflict) {
        const text = localizeError(
          result.error,
          {
            en: 'Newer storefront settings were published from another device. Reload latest before publishing.',
            ar: 'نُشرت إعدادات أحدث للمتجر من جهاز آخر. أعد تحميل الأحدث قبل النشر.',
          },
          L,
        );
        setStatus({ kind: 'error', text, conflict: true });
        notify(
          L({
            en: 'Publish blocked: newer settings exist on another device.',
            ar: 'تم إيقاف النشر: توجد إعدادات أحدث على جهاز آخر.',
          }),
        );
        return;
      }
      if (result.synced) {
        setStatus({
          kind: 'success',
          text: L({
            en: 'Published globally to Supabase and active on the storefront.',
            ar: 'نُشرت في Supabase للجميع وأصبحت فعّالة في المتجر.',
          }),
        });
        notify(
          L({
            en: 'Storefront configuration published.',
            ar: 'تم نشر إعدادات واجهة المتجر.',
          }),
        );
      } else {
        setStatus({
          kind: 'local',
          text: localizeError(
            result.error,
            {
              en: 'Saved locally on this device only. Not published globally.',
              ar: 'حُفظت على هذا الجهاز فقط. لم تُنشر للجميع.',
            },
            L,
          ),
        });
        notify(
          L({
            en: 'Storefront configuration saved locally only.',
            ar: 'حُفظت إعدادات واجهة المتجر على هذا الجهاز فقط.',
          }),
        );
      }
      setBaseline(currentSnapshot);
    } catch (cause) {
      setStatus({
        kind: 'error',
        text: localizeCause(cause, {
          en: 'The storefront settings could not be saved.',
          ar: 'تعذّر حفظ إعدادات واجهة المتجر.',
        }, L),
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleReloadLatest = async () => {
    setReloading(true);
    const latest = await loadRemoteStorefrontConfig();
    setReloading(false);
    if (latest.updatedAt) {
      setStatus({
        kind: 'success',
        text: L({
          en: 'Loaded the latest published storefront settings.',
          ar: 'تم تحميل أحدث إعدادات منشورة لواجهة المتجر.',
        }),
      });
    } else {
      setStatus({
        kind: 'local',
        text: L({
          en: 'No published settings found; local settings are unchanged.',
          ar: 'لم توجد إعدادات منشورة؛ لم تتغير الإعدادات المحلية.',
        }),
      });
    }
  };

  const handleReset = () => {
    resetStorefrontConfigLocal();
    setStatus({
      kind: 'local',
      text: L({
        en: 'Restored default storefront configuration locally. Save & Publish to publish globally.',
        ar: 'تمت استعادة إعدادات واجهة المتجر الافتراضية محليًا. اضغط حفظ ونشر للنشر للجميع.',
      }),
    });
    notify(
      L({
        en: 'Storefront defaults restored locally.',
        ar: 'تمت استعادة الإعدادات الافتراضية للمتجر محليًا.',
      }),
    );
  };

  const requestReset = () => {
    if (saving || anyUploading) return;
    setDialog({
      title: { en: 'Restore default homepage settings?', ar: 'استعادة إعدادات الصفحة الرئيسية الافتراضية؟' },
      body: {
        en: 'This device will use the shipped defaults. Nothing changes for visitors until you Save & Publish.',
        ar: 'سيستخدم هذا الجهاز الإعدادات الافتراضية. لن يتغير شيء للزوار حتى تضغط حفظ ونشر.',
      },
      confirm: { en: 'Reset defaults', ar: 'استعادة الافتراضي' },
      danger: true,
      onConfirm: handleReset,
    });
  };

  const discardChanges = () => {
    setAutoplay(config.heroCarousel.autoplay);
    setIntervalMs(config.heroCarousel.intervalMs);
    setSlides(config.heroCarousel.slides);
    setGalleryHero(config.galleryHero);
    setShopCategories(config.shopCategories);
    setRoyalBundle(config.royalBundle);
    setOffersSectionVisible(config.offersSectionVisible !== false);
    setPromoVisible(config.promoVisible !== false);
    setStatus(null);
    setFormError('');
  };

  const requestDiscard = () => {
    if (saving || anyUploading || !dirty) return;
    setDialog({
      title: { en: 'Discard unsaved changes?', ar: 'تجاهل التغييرات غير المحفوظة؟' },
      body: {
        en: 'The homepage settings will return to the last saved version.',
        ar: 'ستعود إعدادات الصفحة الرئيسية إلى آخر نسخة محفوظة.',
      },
      confirm: { en: 'Discard changes', ar: 'تجاهل التغييرات' },
      danger: true,
      onConfirm: discardChanges,
    });
  };

  const linkedPromoCode = String(royalBundle.promoCode ?? '').trim().toUpperCase();
  const linkedPromo = promoRules.find((rule) => rule.code === linkedPromoCode);
  const promoOptions = promoRules.filter(
    (rule) => !rule.archivedAt || rule.code === linkedPromoCode,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-white px-5 py-4">
        <div>
          <h2 className="text-[14px] font-bold text-ink">
            {L({ en: 'Hero Carousel, Shop Categories & Offers CMS', ar: 'إدارة الواجهة الرئيسية وفئات المتجر والعروض' })}
          </h2>
          <p className="text-[11px] text-stone">
            {L({
              en: 'Saving writes this device first, then publishes to Supabase. Global publish is confirmed only when Supabase accepts the save.',
              ar: 'يحفظ أولًا على هذا الجهاز، ثم ينشر في Supabase. ولا يُعد النشر للجميع مؤكدًا إلا عندما تقبل Supabase الحفظ.',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving || anyUploading}
            onClick={requestReset}
            className="btn-outline px-4 py-2 text-[11px] disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {L({ en: 'Reset Defaults', ar: 'استعادة الافتراضي' })}
          </button>
          <button
            type="button"
            disabled={saving || anyUploading || !dirty}
            onClick={requestDiscard}
            className="btn-outline px-4 py-2 text-[11px] disabled:opacity-60"
          >
            {L({ en: 'Cancel', ar: 'إلغاء' })}
          </button>
          <button
            type="button"
            disabled={saving || anyUploading}
            onClick={() => void handleSave()}
            className="btn-primary px-4 py-2 text-[11px] disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving
              ? L({ en: 'Saving…', ar: 'جارٍ الحفظ…' })
              : anyUploading
                ? L({ en: 'Uploading…', ar: 'جارٍ الرفع…' })
                : L({ en: 'Save & Publish', ar: 'حفظ ونشر' })}
          </button>
        </div>
      </div>

      {dirty && (
        <p className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-2 text-[11px] text-gold-ink">
          {L({
            en: 'Unsaved changes — use Save & Publish to apply them or Cancel to discard them.',
            ar: 'توجد تغييرات غير محفوظة — استخدم حفظ ونشر لتطبيقها أو إلغاء لتجاهلها.',
          })}
        </p>
      )}

      {formError && (
        <p
          role="alert"
          className="rounded-xl border border-terracotta/40 bg-terracotta/10 px-4 py-2.5 text-[11.5px] text-terracotta"
        >
          {formError}
        </p>
      )}

      {status && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-[11.5px] ${
            status.kind === 'success'
              ? 'border-emerald/25 bg-emerald-mist text-emerald'
              : status.kind === 'local'
                ? 'border-gold/40 bg-gold/10 text-gold-ink'
                : 'border-terracotta/40 bg-terracotta/10 text-terracotta'
          }`}
        >
          <span>{status.text}</span>
          {status.conflict && (
            <button
              type="button"
              disabled={reloading}
              onClick={() => void handleReloadLatest()}
              className="inline-flex items-center gap-1.5 rounded-full border border-current px-3 py-1 text-[10.5px] font-semibold"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {reloading
                ? L({ en: 'Reloading…', ar: 'جارٍ إعادة التحميل…' })
                : L({ en: 'Reload latest', ar: 'إعادة تحميل الأحدث' })}
            </button>
          )}
        </div>
      )}

      <GalleryHeroControls
        value={galleryHero}
        onChange={setGalleryHero}
        disabled={saving}
        onBusyChange={(busy) => setSlideUploading('gallery-hero', busy)}
      />

      {/* Hero Carousel Settings */}
      <Panel
        title={L({ en: 'Homepage Hero Carousel (4 Slides)', ar: 'واجهة الصفحة الرئيسية (4 شرائح)' })}
        description={L({
          en: 'Control slide copy, imagery, order, visibility, and autoplay timing.',
          ar: 'تحكم في نصوص الشرائح وصورها وترتيبها وظهورها وتوقيت التشغيل التلقائي.',
        })}
        action={
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-ink">
              <input
                type="checkbox"
                checked={autoplay}
                onChange={(e) => setAutoplay(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald"
              />
              {L({ en: 'Autoplay', ar: 'تشغيل تلقائي' })}
            </label>
            <label className="flex items-center gap-1.5 text-stone">
              {L({ en: 'Interval (ms)', ar: 'الفاصل الزمني (مللي ثانية)' })}
              <input
                type="number"
                dir="ltr"
                min={2500}
                max={15000}
                step={500}
                value={intervalMs}
                onChange={(e) => setIntervalMs(Number(e.target.value))}
                className="input-field !w-24 !py-1 text-[11px]"
              />
            </label>
          </div>
        }
      >
        <div className="divide-y divide-hairline">
          {slides.map((slide, index) => (
            <div key={slide.id} className="grid gap-3 p-4 lg:grid-cols-[120px_1fr]">
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                  <div>
                    <p className="mb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-stone">
                      {L({ en: 'Desktop', ar: 'سطح المكتب' })}
                    </p>
                    <img
                      src={slide.image}
                      alt={slide.title.en}
                      className="h-20 w-full rounded-xl border border-hairline object-cover"
                    />
                  </div>
                  <div>
                    <p className="mb-1 flex items-center justify-between gap-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-stone">
                      <span>{L({ en: 'Mobile', ar: 'الجوال' })}</span>
                      {!(slide.mobileImage ?? '').trim() && (
                        <span className="rounded bg-sand px-1 py-0.5 text-[8.5px] font-semibold tracking-normal text-gold-ink">
                          {L({ en: 'Fallback', ar: 'احتياطي' })}
                        </span>
                      )}
                    </p>
                    <img
                      src={(slide.mobileImage ?? '').trim() || slide.image}
                      alt={`${slide.title.en} — mobile preview`}
                      className={`h-24 w-full rounded-xl border object-cover ${
                        (slide.mobileImage ?? '').trim() ? 'border-emerald/35' : 'border-dashed border-hairline opacity-85'
                      }`}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <label className="flex cursor-pointer items-center gap-1 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={slide.visible}
                      onChange={(e) => updateSlide(index, { visible: e.target.checked })}
                      className="h-3.5 w-3.5 accent-emerald"
                    />
                    {L({ en: 'Visible', ar: 'ظاهر' })}
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    min={1}
                    max={10}
                    aria-label={L({ en: 'Slide order', ar: 'ترتيب الشريحة' })}
                    value={slide.order}
                    onChange={(e) => updateSlide(index, { order: Number(e.target.value) || 1 })}
                    className="input-field !w-14 !py-1 text-center text-[11px]"
                  />
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="block">
                  <span className="field-label">{L({ en: 'Title (EN)', ar: 'العنوان (بالإنجليزية)' })}</span>
                  <input
                    dir="ltr"
                    value={slide.title.en}
                    onChange={(e) => updateSlide(index, { title: { ...slide.title, en: e.target.value } })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <label className="block">
                  <span className="field-label">{L({ en: 'Title (AR)', ar: 'العنوان (بالعربية)' })}</span>
                  <input
                    dir="rtl"
                    value={slide.title.ar ?? ''}
                    onChange={(e) => updateSlide(index, { title: { ...slide.title, ar: e.target.value } })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <label className="block">
                  <span className="field-label">{L({ en: 'Badge (EN)', ar: 'الشارة (بالإنجليزية)' })}</span>
                  <input
                    dir="ltr"
                    value={slide.badge.en}
                    onChange={(e) => updateSlide(index, { badge: { ...slide.badge, en: e.target.value } })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <label className="block">
                  <span className="field-label">{L({ en: 'CTA Link', ar: 'رابط زر الإجراء' })}</span>
                  <input
                    dir="ltr"
                    value={slide.ctaHref}
                    onChange={(e) => updateSlide(index, { ctaHref: e.target.value })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <div className="sm:col-span-2 grid gap-4 md:grid-cols-2">
                  <AdminImageUpload
                    label={L({ en: 'Desktop / default hero image', ar: 'صورة الواجهة الافتراضية / سطح المكتب' })}
                    value={slide.image}
                    onChange={(url) => updateSlide(index, { image: url })}
                    folder="storefront/hero"
                    alt={slide.alt.en || slide.title.en}
                    disabled={saving}
                    onBusyChange={(busy) => setSlideUploading(slide.id, busy)}
                    hint={L({
                      en: 'Shown on desktop (>= 1024px) and as the mobile fallback.',
                      ar: 'تظهر على سطح المكتب (≥ 1024px) وكصورة احتياطية للجوال.',
                    })}
                  />
                  <div className="space-y-1.5">
                    <AdminImageUpload
                      label={L({ en: 'Mobile / tablet hero image (optional)', ar: 'صورة الواجهة للجوال والأجهزة اللوحية (اختياري)' })}
                      value={slide.mobileImage ?? ''}
                      onChange={(url) => updateSlide(index, { mobileImage: url })}
                      folder="storefront/hero"
                      alt={`${slide.alt.en || slide.title.en} (mobile)`}
                      disabled={saving}
                      previewClassName="h-36 w-[112px]"
                      onBusyChange={(busy) => setSlideUploading(`${slide.id}-mobile`, busy)}
                      hint={L({
                        en: 'Portrait 3:4 recommended for viewports below 1024px.',
                        ar: 'يُفضّل قياس عمودي 3:4 للشاشات الأصغر من 1024px.',
                      })}
                    />
                    {!(slide.mobileImage ?? '').trim() && (
                      <p className="rounded-lg border border-gold/35 bg-gold/10 px-2.5 py-1.5 text-[10px] leading-snug text-gold-ink">
                        {L({
                          en: 'No separate mobile image — currently falling back to the desktop/default image.',
                          ar: 'لا توجد صورة مخصصة للجوال — تُستخدم حاليًا الصورة الافتراضية / سطح المكتب.',
                        })}
                      </p>
                    )}
                  </div>
                </div>
                <label className="block">
                  <span className="field-label">{L({ en: 'Alt text (EN)', ar: 'النص البديل (بالإنجليزية)' })}</span>
                  <input
                    dir="ltr"
                    value={slide.alt.en}
                    onChange={(e) => updateSlide(index, { alt: { ...slide.alt, en: e.target.value } })}
                    placeholder={L({ en: 'Describe the image for visitors', ar: 'صف الصورة للزوار' })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <label className="block">
                  <span className="field-label">{L({ en: 'Alt text (AR)', ar: 'النص البديل (بالعربية)' })}</span>
                  <input
                    dir="rtl"
                    value={slide.alt.ar ?? ''}
                    onChange={(e) => updateSlide(index, { alt: { ...slide.alt, ar: e.target.value } })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {/* Unified Shop Category Tabs */}
      <Panel
        title={L({ en: 'Unified Shop Species Tabs', ar: 'تبويبات فئات المتجر الموحدة' })}
        description={L({
          en: 'Toggle visibility and display order for /shop top tabs.',
          ar: 'تحكم في ظهور وترتيب التبويبات العلوية في صفحة المتجر.',
        })}
      >
        <div className="divide-y divide-hairline">
          {shopCategories.map((cat, index) => (
            <div key={cat.id} className="grid items-center gap-3 p-4 sm:grid-cols-[120px_1fr_1fr_80px_90px]">
              <Pill tone="sand">{cat.id}</Pill>
              <input
                dir="ltr"
                value={cat.label.en}
                onChange={(e) => updateCategory(index, { label: { ...cat.label, en: e.target.value } })}
                aria-label={`${cat.id} ${L({ en: 'English label', ar: 'التسمية الإنجليزية' })}`}
                className="input-field !py-1.5 text-[11.5px]"
              />
              <input
                dir="rtl"
                value={cat.label.ar ?? ''}
                onChange={(e) => updateCategory(index, { label: { ...cat.label, ar: e.target.value } })}
                aria-label={`${cat.id} ${L({ en: 'Arabic label', ar: 'التسمية العربية' })}`}
                className="input-field !py-1.5 text-[11.5px]"
              />
              <input
                type="number"
                dir="ltr"
                min={1}
                max={10}
                value={cat.order}
                onChange={(e) => updateCategory(index, { order: Number(e.target.value) || 1 })}
                aria-label={`${cat.id} ${L({ en: 'order', ar: 'الترتيب' })}`}
                className="input-field !py-1.5 text-center text-[11.5px]"
              />
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={cat.visible}
                  onChange={(e) => updateCategory(index, { visible: e.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald"
                />
                {L({ en: 'Visible', ar: 'ظاهر' })}
              </label>
            </div>
          ))}
        </div>
      </Panel>

      {/* Homepage Offers Visibility */}
      <Panel
        title={L({ en: 'Homepage Offers Visibility', ar: 'ظهور العروض في الصفحة الرئيسية' })}
        description={L({
          en: 'These switches only control public display. They never delete saved offers, change promo eligibility, or alter order history.',
          ar: 'تتحكم هذه المفاتيح في العرض العام فقط. ولا تحذف العروض المحفوظة ولا تغيّر أهلية الخصومات ولا تعدّل سجل الطلبات.',
        })}
      >
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-hairline bg-sand/30 p-3 text-[11.5px] text-ink">
            <input
              type="checkbox"
              checked={offersSectionVisible}
              onChange={(e) => setOffersSectionVisible(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald"
            />
            <span>
              <span className="block font-semibold">{L({ en: 'Offers Section Visibility', ar: 'ظهور قسم العروض' })}</span>
              <span className="mt-0.5 block text-[10.5px] leading-relaxed text-stone">
                {L({
                  en: 'OFF hides the complete Offers section on the homepage. Saved bundle and promo data stay in Admin.',
                  ar: 'عند الإيقاف يُخفى قسم العروض كاملًا من الصفحة الرئيسية. تبقى بيانات الباقات والخصومات المحفوظة في لوحة التحكم.',
                })}
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-hairline bg-sand/30 p-3 text-[11.5px] text-ink">
            <input
              type="checkbox"
              checked={promoVisible}
              onChange={(e) => setPromoVisible(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald"
            />
            <span>
              <span className="block font-semibold">{L({ en: 'Promo Public Visibility', ar: 'ظهور الخصومات للجمهور' })}</span>
              <span className="mt-0.5 block text-[10.5px] leading-relaxed text-stone">
                {L({
                  en: 'OFF hides public promo copy. The promo code stays managed in Marketing & Promotions and is still validated in the cart and by the server.',
                  ar: 'عند الإيقاف يُخفى نص الخصم العام. يبقى كود الخصم مُدارًا في «التسويق والعروض»، ويظل يُتحقق منه في السلة وعلى الخادم.',
                })}
              </span>
            </span>
          </label>
        </div>
      </Panel>

      {/* Royal Starter Bundle */}
      <Panel
        title={L({ en: 'Royal Starter Bundle & Linked Promo', ar: 'باقة البداية الملكية والخصم المرتبط' })}
        description={L({
          en: 'Bundle Enabled controls purchase. Bundle Public Visibility controls the public card. Promo eligibility is managed in Marketing & Promotions.',
          ar: '«الباقة مفعّلة» تتحكم في الشراء. و«ظهور الباقة للجمهور» يتحكم في البطاقة العامة. وتُدار أهلية الخصم في «التسويق والعروض».',
        })}
        action={
          <div className="flex flex-wrap items-center gap-3 text-[11.5px] font-semibold text-ink">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={royalBundle.enabled}
                onChange={(e) => setRoyalBundle((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="h-4 w-4 accent-emerald"
              />
              {L({ en: 'Bundle Enabled', ar: 'الباقة مفعّلة' })}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={royalBundle.visible !== false}
                onChange={(e) => setRoyalBundle((prev) => ({ ...prev, visible: e.target.checked }))}
                className="h-4 w-4 accent-emerald"
              />
              {L({ en: 'Bundle Public Visibility', ar: 'ظهور الباقة للجمهور' })}
            </label>
          </div>
        }
      >
        <div className="space-y-5 p-4">
          <AdminImageUpload
            label={L({ en: 'Bundle image', ar: 'صورة الباقة' })}
            value={royalBundle.image}
            onChange={(url) => setRoyalBundle((prev) => ({ ...prev, image: url }))}
            folder="storefront/bundle"
            alt={royalBundle.title.en}
            disabled={saving}
            onBusyChange={(busy) => setSlideUploading('royal-bundle', busy)}
            hint={L({
              en: 'Shown in the Royal Starter Bundle offer on the homepage.',
              ar: 'تظهر في عرض «باقة البداية الملكية» في الصفحة الرئيسية.',
            })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">{L({ en: 'Bundle Title (EN)', ar: 'عنوان الباقة (بالإنجليزية)' })}</span>
              <input
                dir="ltr"
                value={royalBundle.title.en}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, title: { ...prev.title, en: e.target.value } }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Bundle Title (AR)', ar: 'عنوان الباقة (بالعربية)' })}</span>
              <input
                dir="rtl"
                value={royalBundle.title.ar ?? ''}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, title: { ...prev.title, ar: e.target.value } }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Bundle Price (SAR)', ar: 'سعر الباقة (ريال)' })}</span>
              <input
                type="number"
                dir="ltr"
                min={1}
                step="0.01"
                value={royalBundle.price}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, price: Number(e.target.value) || 0 }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Compare-At Price (SAR)', ar: 'السعر قبل الخصم (ريال)' })}</span>
              <input
                type="number"
                dir="ltr"
                min={0}
                step="0.01"
                value={royalBundle.compareAt}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, compareAt: Number(e.target.value) || 0 }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <label className="block">
              <span className="field-label">
                {L({ en: 'Availability Label (EN)', ar: 'عبارة التوفر (بالإنجليزية)' })}
              </span>
              <input
                dir="ltr"
                value={royalBundle.availabilityLabel.en}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({
                    ...prev,
                    availabilityLabel: { ...prev.availabilityLabel, en: e.target.value },
                  }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <label className="block">
              <span className="field-label">
                {L({ en: 'Availability Label (AR)', ar: 'عبارة التوفر (بالعربية)' })}
              </span>
              <input
                dir="rtl"
                value={royalBundle.availabilityLabel.ar ?? ''}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({
                    ...prev,
                    availabilityLabel: { ...prev.availabilityLabel, ar: e.target.value },
                  }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <div>
              <span className="field-label">
                {L({ en: 'Campaign Expiry (optional)', ar: 'انتهاء الحملة (اختياري)' })}
              </span>
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  dir="ltr"
                  value={toLocalDateTimeInput(royalBundle.campaignEndsAt)}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (!value) {
                      setRoyalBundle((prev) => ({ ...prev, campaignEndsAt: null }));
                      return;
                    }
                    const parsed = new Date(value);
                    if (Number.isNaN(parsed.getTime())) return;
                    setRoyalBundle((prev) => ({ ...prev, campaignEndsAt: parsed.toISOString() }));
                  }}
                  className="input-field flex-1 !py-2 text-[11.5px]"
                />
                {royalBundle.campaignEndsAt && (
                  <button
                    type="button"
                    onClick={() => setRoyalBundle((prev) => ({ ...prev, campaignEndsAt: null }))}
                    className="rounded-full border border-hairline px-3 text-[10.5px] text-stone hover:text-ink"
                  >
                    {L({ en: 'Clear', ar: 'مسح' })}
                  </button>
                )}
              </div>
            </div>
            <div>
              <span className="field-label">
                {L({ en: 'Linked Promo Code (public display only)', ar: 'كود الخصم المرتبط (للعرض العام فقط)' })}
              </span>
              <select
                dir="ltr"
                value={royalBundle.promoCode ?? ''}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, promoCode: e.target.value || '' }))
                }
                className="input-field !py-2 text-[11.5px]"
              >
                <option value="">{L({ en: 'No linked promo code', ar: 'لا يوجد كود خصم مرتبط' })}</option>
                {promoOptions.map((rule) => (
                  <option key={rule.id} value={rule.code}>
                    {rule.code} — {rule.label.en || rule.label.ar || L({ en: 'Promo code', ar: 'كود خصم' })}
                    {rule.archivedAt
                      ? ` ${L({ en: '(archived)', ar: '(مؤرشف)' })}`
                      : !rule.active
                        ? ` ${L({ en: '(inactive)', ar: '(غير مفعّل)' })}`
                        : ''}
                  </option>
                ))}
                {linkedPromoCode && !promoOptions.some((rule) => rule.code === linkedPromoCode) && (
                  <option value={linkedPromoCode}>
                    {linkedPromoCode} {L({ en: '(saved value — not in rules)', ar: '(قيمة محفوظة — غير موجودة في القواعد)' })}
                  </option>
                )}
              </select>
              <p className="mt-1 text-[10px] leading-relaxed text-stone">
                {L({
                  en: 'Eligibility, discount, dates, usage limits, minimums, and exclusions come only from Marketing & Promotions. Public copy shows only when Promo Public Visibility is ON and the selected rule is active, unarchived, and in date.',
                  ar: 'الأهلية والخصم والتواريخ وحدود الاستخدام والحد الأدنى والاستثناءات تأتي من «التسويق والعروض» فقط. ولا يظهر النص العام إلا عندما يكون «ظهور الخصومات للجمهور» مفعّلًا وتكون القاعدة المختارة نشطة وغير مؤرشفة وضمن مدتها.',
                })}
              </p>
              {linkedPromoCode && !linkedPromo && (
                <p className="mt-1 text-[10px] font-medium text-terracotta">
                  {L({
                    en: 'This saved code has no matching rule in Marketing & Promotions, so public promo copy is hidden.',
                    ar: 'لا توجد قاعدة مطابقة لهذا الكود المحفوظ في «التسويق والعروض»، لذلك يُخفى نص الخصم العام.',
                  })}
                </p>
              )}
            </div>
          </div>

          <div className="border-t border-hairline pt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[13px] font-bold text-ink">
                  {L({ en: 'Included Items', ar: 'العناصر المضمنة' })}
                </h3>
                <p className="text-[10px] text-stone">
                  {L({
                    en: 'Each item keeps a stable ID. Editing English never erases Arabic; editing Arabic never erases English. Display order follows this list.',
                    ar: 'يحتفظ كل عنصر بمعرّف ثابت. تعديل الإنجليزية لا يمحو العربية، وتعديل العربية لا يمحو الإنجليزية. ويتبع ترتيب العرض هذا الترتيب.',
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={addInclude}
                className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1 text-[10.5px] font-semibold text-emerald hover:border-emerald"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                {L({ en: 'Add Item', ar: 'إضافة عنصر' })}
              </button>
            </div>
            {royalBundle.includes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-hairline bg-sand/30 px-3 py-3 text-[10.5px] text-stone">
                {L({
                  en: 'No included items are saved. An empty list stays empty on the storefront.',
                  ar: 'لا توجد عناصر مضمنة محفوظة. تبقى القائمة الفارغة فارغة في المتجر.',
                })}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {royalBundle.includes.map((item, index) => (
                  <li
                    key={item.id}
                    className="grid gap-2 rounded-xl border border-hairline bg-sand/30 p-3 sm:grid-cols-[28px_1fr_1fr_auto]"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[10.5px] font-bold tabular-nums text-stone">
                      {index + 1}
                    </span>
                    <label className="block">
                      <span className="sr-only">
                        {L({ en: `Included item ${index + 1} English`, ar: `العنصر المضمن ${index + 1} بالإنجليزية` })}
                      </span>
                      <input
                        dir="ltr"
                        value={item.en}
                        onChange={(e) => updateInclude(index, { en: e.target.value })}
                        placeholder={L({ en: 'English text', ar: 'النص الإنجليزي' })}
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </label>
                    <label className="block">
                      <span className="sr-only">
                        {L({ en: `Included item ${index + 1} Arabic`, ar: `العنصر المضمن ${index + 1} بالعربية` })}
                      </span>
                      <input
                        dir="rtl"
                        value={item.ar ?? ''}
                        onChange={(e) => updateInclude(index, { ar: e.target.value })}
                        placeholder="النص العربي"
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => moveInclude(index, 'up')}
                        aria-label={L({ en: `Move item ${index + 1} up`, ar: `نقل العنصر ${index + 1} للأعلى` })}
                        className="rounded-full border border-hairline p-1.5 text-stone disabled:opacity-35"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={index === royalBundle.includes.length - 1}
                        onClick={() => moveInclude(index, 'down')}
                        aria-label={L({ en: `Move item ${index + 1} down`, ar: `نقل العنصر ${index + 1} للأسفل` })}
                        className="rounded-full border border-hairline p-1.5 text-stone disabled:opacity-35"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeInclude(index)}
                        aria-label={L({ en: `Delete item ${index + 1}`, ar: `حذف العنصر ${index + 1}` })}
                        className="rounded-full border border-hairline p-1.5 text-terracotta"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[10px] text-stone">
              {L({
                en: 'Bundle contents are display copy only; product IDs and pricing are validated by the server from the saved storefront configuration.',
                ar: 'محتويات الباقة نص للعرض فقط؛ ويتحقق الخادم من معرّفات المنتجات والأسعار من إعدادات المتجر المحفوظة.',
              })}
            </p>
          </div>
        </div>
      </Panel>
      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
