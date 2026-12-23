import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Save, Sparkles, Tag } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  resetStorefrontConfigLocal,
  saveStorefrontConfig,
  useStorefrontConfig,
} from '../../lib/storefrontConfig';
import type { HeroSlide, PromoCodeRule, RoyalBundleConfig, ShopCategoryConfig } from '../../types';
import { Panel, Pill } from './ui';
import AdminImageUpload from './AdminImageUpload';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function StorefrontControls() {
  const config = useStorefrontConfig();
  const { notify } = useStore();

  const [autoplay, setAutoplay] = useState(config.heroCarousel.autoplay);
  const [intervalMs, setIntervalMs] = useState(config.heroCarousel.intervalMs);
  const [slides, setSlides] = useState<HeroSlide[]>(config.heroCarousel.slides);
  const [shopCategories, setShopCategories] = useState<ShopCategoryConfig[]>(config.shopCategories);
  const [royalBundle, setRoyalBundle] = useState<RoyalBundleConfig>(config.royalBundle);
  const [promoCodes, setPromoCodes] = useState<PromoCodeRule[]>(config.promoCodes);
  const [includesText, setIncludesText] = useState(
    config.royalBundle.includes.map((item) => item.en).join('\n'),
  );
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusTone, setStatusTone] = useState<'success' | 'error'>('success');
  const [uploadingSlides, setUploadingSlides] = useState<Record<string, boolean>>({});
  const [baseline, setBaseline] = useState('');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const savingRef = useRef(false);
  const anyUploading = Object.values(uploadingSlides).some(Boolean);
  const currentSnapshot = JSON.stringify({
    autoplay,
    intervalMs,
    slides,
    shopCategories,
    royalBundle,
    promoCodes,
    includesText,
  });
  const dirty = baseline !== '' && currentSnapshot !== baseline;

  useEffect(() => {
    const includes = config.royalBundle.includes.map((item) => item.en).join('\n');
    setAutoplay(config.heroCarousel.autoplay);
    setIntervalMs(config.heroCarousel.intervalMs);
    setSlides(config.heroCarousel.slides);
    setShopCategories(config.shopCategories);
    setRoyalBundle(config.royalBundle);
    setPromoCodes(config.promoCodes);
    setIncludesText(includes);
    setBaseline(
      JSON.stringify({
        autoplay: config.heroCarousel.autoplay,
        intervalMs: config.heroCarousel.intervalMs,
        slides: config.heroCarousel.slides,
        shopCategories: config.shopCategories,
        royalBundle: config.royalBundle,
        promoCodes: config.promoCodes,
        includesText: includes,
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
    setUploadingSlides((prev) => ({ ...prev, [id]: busy }));

  const updateSlide = (index: number, patch: Partial<HeroSlide>) => {
    setSlides((prev) => prev.map((slide, idx) => (idx === index ? { ...slide, ...patch } : slide)));
  };

  const updateCategory = (index: number, patch: Partial<ShopCategoryConfig>) => {
    setShopCategories((prev) => prev.map((cat, idx) => (idx === index ? { ...cat, ...patch } : cat)));
  };

  const updatePromo = (index: number, patch: Partial<PromoCodeRule>) => {
    setPromoCodes((prev) => prev.map((rule, idx) => (idx === index ? { ...rule, ...patch } : rule)));
  };

  const handleSave = async () => {
    if (savingRef.current || anyUploading) return;
    const missingImage = slides.find((slide) => slide.visible && !slide.image.trim());
    if (missingImage) {
      setStatusTone('error');
      setStatusMessage('Each visible hero slide needs an image. Upload one or hide the slide before saving.');
      return;
    }
    if (royalBundle.enabled && !royalBundle.image.trim()) {
      setStatusTone('error');
      setStatusMessage('The enabled Royal Starter Bundle needs an image. Upload one or disable the bundle before saving.');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setStatusMessage('');
    const nextIncludes = includesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((en) => {
        const existing = royalBundle.includes.find((item) => item.en === en);
        return existing ?? { en };
      });

    try {
      const result = await saveStorefrontConfig({
        heroCarousel: {
          autoplay,
          intervalMs: Math.max(2500, Math.min(15000, Number(intervalMs) || 5500)),
          slides: [...slides].sort((a, b) => a.order - b.order),
        },
        shopCategories: [...shopCategories].sort((a, b) => a.order - b.order),
        royalBundle: {
          ...royalBundle,
          includes: nextIncludes.length > 0 ? nextIncludes : config.royalBundle.includes,
        },
        promoCodes,
      });

      setStatusTone(result.synced ? 'success' : 'error');
      setStatusMessage(
        result.synced
          ? 'Published to Supabase & active storefront.'
          : result.error ?? 'Saved locally on this device.',
      );
      notify(result.synced ? 'Storefront configuration published.' : 'Storefront configuration saved locally.');
    } catch (cause) {
      setStatusTone('error');
      setStatusMessage(cause instanceof Error ? cause.message : 'The storefront settings could not be saved.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const discardChanges = () => {
    setAutoplay(config.heroCarousel.autoplay);
    setIntervalMs(config.heroCarousel.intervalMs);
    setSlides(config.heroCarousel.slides);
    setShopCategories(config.shopCategories);
    setRoyalBundle(config.royalBundle);
    setPromoCodes(config.promoCodes);
    setIncludesText(config.royalBundle.includes.map((item) => item.en).join('\n'));
    setStatusTone('success');
    setStatusMessage('Changes discarded. Nothing was saved.');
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

  const handleReset = () => {
    resetStorefrontConfigLocal();
    setStatusTone('success');
    setStatusMessage('Restored default storefront configuration locally.');
    notify('Storefront defaults restored.');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-white px-5 py-4">
        <div>
          <h2 className="text-[14px] font-bold text-ink">Hero Carousel, Shop Categories & Offers CMS</h2>
          <p className="text-[11px] text-stone">
            Changes update the Hero Carousel, Unified Shop tabs, Royal Starter Bundle, and Promo Codes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={saving || anyUploading} onClick={requestReset} className="btn-outline px-4 py-2 text-[11px] disabled:opacity-60">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset Defaults
          </button>
          <button
            type="button"
            disabled={saving || anyUploading || !dirty}
            onClick={requestDiscard}
            className="btn-outline px-4 py-2 text-[11px] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || anyUploading}
            onClick={() => void handleSave()}
            className="btn-primary px-4 py-2 text-[11px] disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? 'Saving…' : anyUploading ? 'Uploading…' : 'Save & Publish'}
          </button>
        </div>
      </div>

      {dirty && (
        <p className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-2 text-[11px] text-gold-ink">
          Unsaved changes — use Save & Publish to apply them or Cancel to discard them.
        </p>
      )}

      {statusMessage && (
        <p
          role={statusTone === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-2.5 text-[11.5px] ${
            statusTone === 'error'
              ? 'border-terracotta/30 bg-terracotta/5 text-terracotta'
              : 'border-emerald/25 bg-emerald-mist text-emerald'
          }`}
        >
          {statusMessage}
        </p>
      )}

      {/* Hero Carousel Settings */}
      <Panel
        title="Homepage Hero Carousel (4 Slides)"
        description="Control slide copy, imagery, order, visibility, and autoplay timing."
        action={
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-ink">
              <input
                type="checkbox"
                checked={autoplay}
                onChange={(e) => setAutoplay(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald"
              />
              Autoplay
            </label>
            <label className="flex items-center gap-1.5 text-stone">
              Interval (ms)
              <input
                type="number"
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
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone">
                  Slide {index + 1}
                </p>
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <label className="flex cursor-pointer items-center gap-1 font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={slide.visible}
                      onChange={(e) => updateSlide(index, { visible: e.target.checked })}
                      className="h-3.5 w-3.5 accent-emerald"
                    />
                    Visible
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    aria-label="Slide order"
                    value={slide.order}
                    onChange={(e) => updateSlide(index, { order: Number(e.target.value) || 1 })}
                    className="input-field !w-14 !py-1 text-center text-[11px]"
                  />
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="block">
                  <span className="field-label">Title (EN)</span>
                  <input
                    value={slide.title.en}
                    onChange={(e) => updateSlide(index, { title: { ...slide.title, en: e.target.value } })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <label className="block">
                  <span className="field-label">Title (AR)</span>
                  <input
                    dir="rtl"
                    value={slide.title.ar ?? ''}
                    onChange={(e) => updateSlide(index, { title: { ...slide.title, ar: e.target.value } })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <label className="block">
                  <span className="field-label">Badge (EN)</span>
                  <input
                    value={slide.badge.en}
                    onChange={(e) => updateSlide(index, { badge: { ...slide.badge, en: e.target.value } })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <label className="block">
                  <span className="field-label">CTA Link</span>
                  <input
                    dir="ltr"
                    value={slide.ctaHref}
                    onChange={(e) => updateSlide(index, { ctaHref: e.target.value })}
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <div className="sm:col-span-2">
                  <AdminImageUpload
                    label="Hero slide image"
                    value={slide.image}
                    onChange={(url) => updateSlide(index, { image: url })}
                    folder="storefront/hero"
                    alt={slide.alt.en || slide.title.en}
                    disabled={saving}
                    onBusyChange={(busy) => setSlideUploading(slide.id, busy)}
                    hint="Shown in the homepage hero carousel."
                  />
                </div>
                <label className="block">
                  <span className="field-label">Alt text (EN)</span>
                  <input
                    value={slide.alt.en}
                    onChange={(e) => updateSlide(index, { alt: { ...slide.alt, en: e.target.value } })}
                    placeholder="Describe the image for visitors"
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                </label>
                <label className="block">
                  <span className="field-label">Alt text (AR)</span>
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
        title="Unified Shop Species Tabs"
        description="Toggle visibility and display order for /shop top tabs."
      >
        <div className="divide-y divide-hairline">
          {shopCategories.map((cat, index) => (
            <div key={cat.id} className="grid items-center gap-3 p-4 sm:grid-cols-[120px_1fr_1fr_80px_90px]">
              <Pill tone="sand">{cat.id}</Pill>
              <input
                value={cat.label.en}
                onChange={(e) => updateCategory(index, { label: { ...cat.label, en: e.target.value } })}
                aria-label={`${cat.id} English label`}
                className="input-field !py-1.5 text-[11.5px]"
              />
              <input
                dir="rtl"
                value={cat.label.ar ?? ''}
                onChange={(e) => updateCategory(index, { label: { ...cat.label, ar: e.target.value } })}
                aria-label={`${cat.id} Arabic label`}
                className="input-field !py-1.5 text-[11.5px]"
              />
              <input
                type="number"
                min={1}
                max={10}
                value={cat.order}
                onChange={(e) => updateCategory(index, { order: Number(e.target.value) || 1 })}
                aria-label={`${cat.id} order`}
                className="input-field !py-1.5 text-center text-[11.5px]"
              />
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={cat.visible}
                  onChange={(e) => updateCategory(index, { visible: e.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald"
                />
                Visible
              </label>
            </div>
          ))}
        </div>
      </Panel>

      {/* Royal Starter Bundle & Promo Codes */}
      <Panel
        title="Royal Starter Bundle & Promo Codes"
        description="Keep offer pricing, expiry date, inclusions, and AHSA25 promo rules strictly accurate."
        action={
          <label className="flex cursor-pointer items-center gap-1.5 text-[11.5px] font-semibold text-ink">
            <input
              type="checkbox"
              checked={royalBundle.enabled}
              onChange={(e) => setRoyalBundle((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="h-4 w-4 accent-emerald"
            />
            Bundle Enabled
          </label>
        }
      >
        <div className="space-y-5 p-4">
          <AdminImageUpload
            label="Bundle image"
            value={royalBundle.image}
            onChange={(url) => setRoyalBundle((prev) => ({ ...prev, image: url }))}
            folder="storefront/bundle"
            alt={royalBundle.title.en}
            disabled={saving}
            onBusyChange={(busy) => setSlideUploading('royal-bundle', busy)}
            hint="Shown in the Royal Starter Bundle offer on the homepage."
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">Bundle Title (EN)</span>
              <input
                value={royalBundle.title.en}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, title: { ...prev.title, en: e.target.value } }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <label className="block">
              <span className="field-label">Bundle Title (AR)</span>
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
              <span className="field-label">Bundle Price (SAR)</span>
              <input
                type="number"
                min={1}
                value={royalBundle.price}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, price: Number(e.target.value) || 0 }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <label className="block">
              <span className="field-label">Compare-At Price (SAR)</span>
              <input
                type="number"
                min={0}
                value={royalBundle.compareAt}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, compareAt: Number(e.target.value) || 0 }))
                }
                className="input-field !py-2 text-[12px]"
              />
            </label>
            <label className="block">
              <span className="field-label">Availability Label (EN)</span>
              <input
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
            <div>
              <span className="field-label">Campaign Expiry (optional)</span>
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  value={toLocalDateTimeInput(royalBundle.campaignEndsAt)}
                  onChange={(e) =>
                    setRoyalBundle((prev) => ({
                      ...prev,
                      campaignEndsAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                    }))
                  }
                  className="input-field flex-1 !py-2 text-[11.5px]"
                />
                {royalBundle.campaignEndsAt && (
                  <button
                    type="button"
                    onClick={() => setRoyalBundle((prev) => ({ ...prev, campaignEndsAt: null }))}
                    className="rounded-full border border-hairline px-3 text-[10.5px] text-stone hover:text-ink"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <label className="block sm:col-span-2">
              <span className="field-label">Included Items (one per line)</span>
              <textarea
                rows={4}
                value={includesText}
                onChange={(e) => setIncludesText(e.target.value)}
                className="input-field resize-none text-[12px]"
              />
            </label>
          </div>

          <div className="border-t border-hairline pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
                <Tag className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
                Promo Codes
              </h3>
              <button
                type="button"
                onClick={() =>
                  setPromoCodes((prev) => [
                    ...prev,
                    {
                      code: `PAWNEST${prev.length + 1}`,
                      label: { en: 'Seasonal Promo', ar: 'عرض موسمي' },
                      type: 'percent',
                      value: 10,
                      minSubtotal: 100,
                      active: true,
                      expiresAt: null,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1 text-[10.5px] font-semibold text-emerald hover:border-emerald"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Add Promo Code
              </button>
            </div>

            <div className="space-y-2.5">
              {promoCodes.map((rule, idx) => (
                <div
                  key={`${rule.code}-${idx}`}
                  className="grid items-center gap-2 rounded-xl border border-hairline bg-sand/30 p-3 sm:grid-cols-[120px_1fr_90px_80px_100px_75px]"
                >
                  <input
                    dir="ltr"
                    value={rule.code}
                    onChange={(e) => updatePromo(idx, { code: e.target.value.toUpperCase() })}
                    aria-label="Promo code"
                    className="input-field !py-1.5 font-mono text-[11.5px] uppercase"
                  />
                  <input
                    value={rule.label.en}
                    onChange={(e) => updatePromo(idx, { label: { ...rule.label, en: e.target.value } })}
                    aria-label="Promo label"
                    className="input-field !py-1.5 text-[11.5px]"
                  />
                  <select
                    value={rule.type}
                    onChange={(e) =>
                      updatePromo(idx, { type: e.target.value === 'fixed' ? 'fixed' : 'percent' })
                    }
                    aria-label="Discount type"
                    className="input-field !py-1.5 text-[11px]"
                  >
                    <option value="percent">% off</option>
                    <option value="fixed">SAR off</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={rule.value}
                    onChange={(e) => updatePromo(idx, { value: Number(e.target.value) || 0 })}
                    aria-label="Discount value"
                    className="input-field !py-1.5 text-center text-[11.5px]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={rule.minSubtotal ?? 0}
                    onChange={(e) => updatePromo(idx, { minSubtotal: Number(e.target.value) || 0 })}
                    aria-label="Min subtotal"
                    className="input-field !py-1.5 text-center text-[11.5px]"
                  />
                  <label className="flex cursor-pointer items-center gap-1 text-[10.5px] font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={rule.active}
                      onChange={(e) => updatePromo(idx, { active: e.target.checked })}
                      className="h-3.5 w-3.5 accent-emerald"
                    />
                    Active
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Panel>
      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
