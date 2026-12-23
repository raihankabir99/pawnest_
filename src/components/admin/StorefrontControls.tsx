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
import { moveBundleInclude } from '../../lib/promotions';
import { usePromoRules } from '../../lib/promoCodes';
import {
  loadRemoteStorefrontConfig,
  resetStorefrontConfigLocal,
  saveStorefrontConfig,
  useStorefrontConfig,
} from '../../lib/storefrontConfig';
import type { HeroSlide, RoyalBundleConfig, ShopCategoryConfig } from '../../types';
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
  const config = useStorefrontConfig();
  const promoRules = usePromoRules();
  const { notify } = useStore();

  const [autoplay, setAutoplay] = useState(config.heroCarousel.autoplay);
  const [intervalMs, setIntervalMs] = useState(config.heroCarousel.intervalMs);
  const [slides, setSlides] = useState<HeroSlide[]>(config.heroCarousel.slides);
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
    setShopCategories(config.shopCategories);
    setRoyalBundle(config.royalBundle);
    setOffersSectionVisible(config.offersSectionVisible !== false);
    setPromoVisible(config.promoVisible !== false);
    setBaseline(
      JSON.stringify({
        autoplay: config.heroCarousel.autoplay,
        intervalMs: config.heroCarousel.intervalMs,
        slides: config.heroCarousel.slides,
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
      setFormError('Bundle price must be a number greater than 0.');
      return;
    }
    if (!Number.isFinite(compareAt) || compareAt < 0) {
      setFormError('Compare-at price must be 0 or more.');
      return;
    }
    if (royalBundle.campaignEndsAt && !Number.isFinite(Date.parse(royalBundle.campaignEndsAt))) {
      setFormError('Campaign expiry date is invalid. Choose a valid date or clear it.');
      return;
    }
    if (royalBundle.includes.some((item) => !item.en.trim() && !(item.ar ?? '').trim())) {
      setFormError('Each included item needs English or Arabic text. Delete unused rows before saving.');
      return;
    }
    if (slides.some((slide) => slide.visible && !slide.image.trim())) {
      setFormError('Each visible hero slide needs an image. Upload one or hide the slide before saving.');
      return;
    }
    if (royalBundle.enabled && !String(royalBundle.image ?? '').trim()) {
      setFormError('The enabled Royal Starter Bundle needs an image. Upload one or disable the bundle before saving.');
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
        const text =
          result.error ??
          'Newer storefront settings were published from another device. Reload latest before publishing.';
        setStatus({ kind: 'error', text, conflict: true });
        notify('Publish blocked: newer settings exist on another device.');
        return;
      }
      if (result.synced) {
        setStatus({
          kind: 'success',
          text: 'Published globally to Supabase and active on the storefront.',
        });
        notify('Storefront configuration published.');
      } else {
        setStatus({
          kind: 'local',
          text: result.error ?? 'Saved locally on this device only. Not published globally.',
        });
        notify('Storefront configuration saved locally only.');
      }
      setBaseline(currentSnapshot);
    } catch (cause) {
      setStatus({
        kind: 'error',
        text: cause instanceof Error ? cause.message : 'The storefront settings could not be saved.',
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
      setStatus({ kind: 'success', text: 'Loaded the latest published storefront settings.' });
    } else {
      setStatus({ kind: 'local', text: 'No published settings found; local settings are unchanged.' });
    }
  };

  const handleReset = () => {
    resetStorefrontConfigLocal();
    setStatus({
      kind: 'local',
      text: 'Restored default storefront configuration locally. Save & Publish to publish globally.',
    });
    notify('Storefront defaults restored locally.');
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
          <h2 className="text-[14px] font-bold text-ink">Hero Carousel, Shop Categories & Offers CMS</h2>
          <p className="text-[11px] text-stone">
            Saving writes this device first, then publishes to Supabase. Global publish is confirmed
            only when Supabase accepts the save.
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
              {reloading ? 'Reloading…' : 'Reload latest'}
            </button>
          )}
        </div>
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
                <img
                  src={slide.image}
                  alt={slide.title.en}
                  className="h-24 w-full rounded-xl border border-hairline object-cover"
                />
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

      {/* Homepage Offers Visibility */}
      <Panel
        title="Homepage Offers Visibility"
        description="These switches only control public display. They never delete saved offers, change promo eligibility, or alter order history."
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
              <span className="block font-semibold">Offers Section Visibility</span>
              <span className="mt-0.5 block text-[10.5px] leading-relaxed text-stone">
                OFF hides the complete Offers section on the homepage. Saved bundle and promo data
                stay in Admin.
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
              <span className="block font-semibold">Promo Public Visibility</span>
              <span className="mt-0.5 block text-[10.5px] leading-relaxed text-stone">
                OFF hides public promo copy. The promo code stays managed in Marketing &amp;
                Promotions and is still validated in the cart and by the server.
              </span>
            </span>
          </label>
        </div>
      </Panel>

      {/* Royal Starter Bundle */}
      <Panel
        title="Royal Starter Bundle & Linked Promo"
        description="Bundle Enabled controls purchase. Bundle Public Visibility controls the public card. Promo eligibility is managed in Marketing & Promotions."
        action={
          <div className="flex flex-wrap items-center gap-3 text-[11.5px] font-semibold text-ink">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={royalBundle.enabled}
                onChange={(e) => setRoyalBundle((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="h-4 w-4 accent-emerald"
              />
              Bundle Enabled
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={royalBundle.visible !== false}
                onChange={(e) => setRoyalBundle((prev) => ({ ...prev, visible: e.target.checked }))}
                className="h-4 w-4 accent-emerald"
              />
              Bundle Public Visibility
            </label>
          </div>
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
                step="0.01"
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
                step="0.01"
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
            <label className="block">
              <span className="field-label">Availability Label (AR)</span>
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
              <span className="field-label">Campaign Expiry (optional)</span>
              <div className="flex gap-2">
                <input
                  type="datetime-local"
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
                    Clear
                  </button>
                )}
              </div>
            </div>
            <div>
              <span className="field-label">Linked Promo Code (public display only)</span>
              <select
                value={royalBundle.promoCode ?? ''}
                onChange={(e) =>
                  setRoyalBundle((prev) => ({ ...prev, promoCode: e.target.value || '' }))
                }
                className="input-field !py-2 text-[11.5px]"
              >
                <option value="">No linked promo code</option>
                {promoOptions.map((rule) => (
                  <option key={rule.id} value={rule.code}>
                    {rule.code} — {rule.label.en || rule.label.ar || 'Promo code'}
                    {rule.archivedAt ? ' (archived)' : !rule.active ? ' (inactive)' : ''}
                  </option>
                ))}
                {linkedPromoCode && !promoOptions.some((rule) => rule.code === linkedPromoCode) && (
                  <option value={linkedPromoCode}>{linkedPromoCode} (saved value — not in rules)</option>
                )}
              </select>
              <p className="mt-1 text-[10px] leading-relaxed text-stone">
                Eligibility, discount, dates, usage limits, minimums, and exclusions come only from
                Marketing &amp; Promotions. Public copy shows only when Promo Public Visibility is ON
                and the selected rule is active, unarchived, and in date.
              </p>
              {linkedPromoCode && !linkedPromo && (
                <p className="mt-1 text-[10px] font-medium text-terracotta">
                  This saved code has no matching rule in Marketing &amp; Promotions, so public promo
                  copy is hidden.
                </p>
              )}
            </div>
          </div>

          <div className="border-t border-hairline pt-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[13px] font-bold text-ink">Included Items</h3>
                <p className="text-[10px] text-stone">
                  Each item keeps a stable ID. Editing English never erases Arabic; editing Arabic
                  never erases English. Display order follows this list.
                </p>
              </div>
              <button
                type="button"
                onClick={addInclude}
                className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1 text-[10.5px] font-semibold text-emerald hover:border-emerald"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                Add Item
              </button>
            </div>
            {royalBundle.includes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-hairline bg-sand/30 px-3 py-3 text-[10.5px] text-stone">
                No included items are saved. An empty list stays empty on the storefront.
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
                      <span className="sr-only">Included item {index + 1} English</span>
                      <input
                        value={item.en}
                        onChange={(e) => updateInclude(index, { en: e.target.value })}
                        placeholder="English text"
                        className="input-field !py-1.5 text-[11.5px]"
                      />
                    </label>
                    <label className="block">
                      <span className="sr-only">Included item {index + 1} Arabic</span>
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
                        aria-label={`Move item ${index + 1} up`}
                        className="rounded-full border border-hairline p-1.5 text-stone disabled:opacity-35"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={index === royalBundle.includes.length - 1}
                        onClick={() => moveInclude(index, 'down')}
                        aria-label={`Move item ${index + 1} down`}
                        className="rounded-full border border-hairline p-1.5 text-stone disabled:opacity-35"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeInclude(index)}
                        aria-label={`Delete item ${index + 1}`}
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
              Bundle contents are display copy only; product IDs and pricing are validated by the
              server from the saved storefront configuration.
            </p>
          </div>
        </div>
      </Panel>
      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}