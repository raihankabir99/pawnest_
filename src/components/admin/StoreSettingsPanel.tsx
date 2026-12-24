/**
 * Phase 5 store settings. The owner edits the shop's public facts here; the
 * shipped showroom table stays the default for any field left empty.
 */
import { useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import type { StoreSettings } from '../../types/system';
import {
  resetStoreSettingsLocal,
  saveStoreSettings,
  useStoreSettings,
} from '../../lib/storeSettings';
import { recordActivity } from '../../lib/activityLog';
import { useLocale } from '../../context/LocaleContext';
import { Panel } from './ui';
import AdminImageUpload from './AdminImageUpload';
import { localizeError } from './adminMessages';

const textField = 'input-field !py-1.5 text-[11.5px]';

export default function StoreSettingsPanel() {
  const { L } = useLocale();
  const settings = useStoreSettings();
  const [draft, setDraft] = useState<StoreSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const savingRef = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  useEffect(() => setDraft(settings), [settings]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const save = async () => {
    if (savingRef.current) return;
    setError('');
    setStatus('');
    if (uploadingLogo) {
      setError(L({ en: 'Wait for the logo upload to finish before saving.', ar: 'انتظر انتهاء رفع الشعار قبل الحفظ.' }));
      return;
    }
    if (!draft.phone.trim() || !draft.whatsapp.trim()) {
      setError(L({ en: 'Phone and WhatsApp are required.', ar: 'رقم الهاتف ورقم واتساب مطلوبان.' }));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await saveStoreSettings({
        storeName: draft.storeName,
        logoUrl: draft.logoUrl,
        whatsapp: draft.whatsapp,
        phone: draft.phone,
        email: draft.email,
        address: draft.address,
        openingHours: draft.openingHours,
        socialLinks: draft.socialLinks,
        seoTitle: draft.seoTitle,
        seoDescription: draft.seoDescription,
      });
      if (result.synced) {
        setStatus(L({ en: 'Published to Supabase.', ar: 'تم النشر إلى Supabase.' }));
      } else if (result.error) {
        setError(
          localizeError(
            result.error,
            { en: 'The store settings could not be saved.', ar: 'تعذّر حفظ إعدادات المتجر.' },
            L,
          ),
        );
      } else {
        setStatus(L({ en: 'Saved on this device only.', ar: 'تم الحفظ على هذا الجهاز فقط.' }));
      }
      void recordActivity({ action: 'settings.save', targetType: 'store_settings', targetId: 'global' });
    } catch (cause) {
      setError(
        localizeError(
          cause instanceof Error ? cause.message : undefined,
          { en: 'The store settings could not be saved.', ar: 'تعذّر حفظ إعدادات المتجر.' },
          L,
        ),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const reset = () => {
    if (saving || uploadingLogo) return;
    if (
      !window.confirm(
        L({
          en: 'Restore the shipped store defaults on this device? Publish again to apply them everywhere.',
          ar: 'استعادة الإعدادات الافتراضية للمتجر على هذا الجهاز؟ انشر مرة أخرى لتطبيقها في كل مكان.',
        }),
      )
    )
      return;
    const next = resetStoreSettingsLocal();
    setDraft(next);
    setError('');
    setStatus(
      L({
        en: 'Shipped defaults restored on this device. Publish to apply them everywhere.',
        ar: 'تمت استعادة الإعدادات الافتراضية على هذا الجهاز. انشر لتطبيقها في كل مكان.',
      }),
    );
    void recordActivity({ action: 'settings.reset', targetType: 'store_settings', targetId: 'global' });
  };

  const cancel = () => {
    if (saving || uploadingLogo || !dirty) return;
    if (
      !window.confirm(
        L({
          en: 'Discard unsaved store settings changes?',
          ar: 'تجاهل التغييرات غير المحفوظة في إعدادات المتجر؟',
        }),
      )
    )
      return;
    setDraft(settings);
    setError('');
    setStatus(L({ en: 'Changes discarded. Nothing was saved.', ar: 'تم تجاهل التغييرات. لم يُحفظ شيء.' }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-white px-5 py-4">
        <div>
          <h2 className="text-[14px] font-bold text-ink">{L({ en: 'Store settings', ar: 'إعدادات المتجر' })}</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-stone">
            {L({
              en: 'Store name, logo, contact details, hours and SEO copy. Delivery zones are managed in Delivery zones.',
              ar: 'اسم المتجر والشعار وبيانات التواصل وساعات العمل ونص محركات البحث. تُدار مناطق التوصيل من صفحة مناطق التوصيل.',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={saving || uploadingLogo} onClick={reset} className="btn-outline px-4 py-2 text-[11px] disabled:opacity-60">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {L({ en: 'Reset', ar: 'إعادة تعيين' })}
          </button>
          <button type="button" disabled={saving || uploadingLogo || !dirty} onClick={cancel} className="btn-outline px-4 py-2 text-[11px] disabled:opacity-60">
            {L({ en: 'Cancel', ar: 'إلغاء' })}
          </button>
          <button type="button" disabled={saving || uploadingLogo} onClick={() => void save()} className="btn-primary px-4 py-2 text-[11px] disabled:opacity-60">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
            {saving
              ? L({ en: 'Saving…', ar: 'جارٍ الحفظ…' })
              : uploadingLogo
                ? L({ en: 'Uploading…', ar: 'جارٍ الرفع…' })
                : L({ en: 'Save & publish', ar: 'حفظ ونشر' })}
          </button>
        </div>
      </div>

      {dirty && (
        <p className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-2 text-[11px] text-gold-ink">
          {L({
            en: 'Unsaved changes — use Save & publish to apply them or Cancel to discard them.',
            ar: 'توجد تغييرات غير محفوظة — استخدم «حفظ ونشر» لتطبيقها أو «إلغاء» لتجاهلها.',
          })}
        </p>
      )}

      {status && (
        <p role="status" className="rounded-xl border border-emerald/25 bg-emerald-mist px-4 py-2.5 text-[11.5px] text-emerald">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-terracotta/30 bg-terracotta/5 px-4 py-2.5 text-[11.5px] text-terracotta">
          {error}
        </p>
      )}

      <Panel
        title={L({ en: 'Store identity and contact', ar: 'هوية المتجر وبيانات التواصل' })}
        description={L({
          en: 'Used on invoices, the footer and the storefront contact points.',
          ar: 'تُستخدم في الفواتير وتذييل الصفحة ونقاط التواصل في المتجر.',
        })}
      >
        <div className="grid gap-2.5 p-4 sm:grid-cols-2">
          <label className="block">
            <span className="field-label">{L({ en: 'Store name', ar: 'اسم المتجر' })}</span>
            <input
              value={draft.storeName}
              onChange={(event) => setDraft({ ...draft, storeName: event.target.value })}
              className={textField}
            />
          </label>
          <div className="sm:col-span-2">
            <AdminImageUpload
              label={L({ en: 'Store logo', ar: 'شعار المتجر' })}
              value={draft.logoUrl}
              onChange={(url) => setDraft({ ...draft, logoUrl: url })}
              folder="site/brand"
              fit="contain"
              previewClassName="h-24 w-36"
              disabled={saving}
              onBusyChange={setUploadingLogo}
              hint={L({
                en: "Shown as the store's brand image. PNG, WebP or AVIF with a transparent background works best.",
                ar: 'يظهر كصورة العلامة للمتجر. يُفضّل PNG أو WebP أو AVIF بخلفية شفافة.',
              })}
            />
          </div>
          <label className="block">
            <span className="field-label">{L({ en: 'WhatsApp', ar: 'واتساب' })}</span>
            <input
              dir="ltr"
              value={draft.whatsapp}
              onChange={(event) => setDraft({ ...draft, whatsapp: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">{L({ en: 'Phone', ar: 'الهاتف' })}</span>
            <input
              dir="ltr"
              value={draft.phone}
              onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">{L({ en: 'Email', ar: 'البريد الإلكتروني' })}</span>
            <input
              dir="ltr"
              type="email"
              value={draft.email}
              onChange={(event) => setDraft({ ...draft, email: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">{L({ en: 'Address', ar: 'العنوان' })}</span>
            <input
              value={draft.address}
              onChange={(event) => setDraft({ ...draft, address: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="field-label">{L({ en: 'Opening hours', ar: 'ساعات العمل' })}</span>
            <input
              value={draft.openingHours}
              onChange={(event) => setDraft({ ...draft, openingHours: event.target.value })}
              className={textField}
            />
          </label>
        </div>
      </Panel>

      <Panel
        title={L({ en: 'Social links', ar: 'روابط التواصل الاجتماعي' })}
        description={L({ en: 'Public profile links. Leave any field empty to hide it.', ar: 'روابط الحسابات العامة. اترك أي حقل فارغًا لإخفائه.' })}
      >
        <div className="grid gap-2.5 p-4 sm:grid-cols-2">
          {([
            ['instagram', 'Instagram'],
            ['tiktok', 'TikTok'],
            ['x', 'X / Twitter'],
            ['facebook', 'Facebook'],
            ['snapchat', 'Snapchat'],
          ] as const).map(([key, label]) => (
            <label key={key} className="block">
              <span className="field-label">{label}</span>
              <input
                dir="ltr"
                type="url"
                value={draft.socialLinks[key]}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    socialLinks: { ...draft.socialLinks, [key]: event.target.value },
                  })
                }
                placeholder={`https://${key === 'x' ? 'x.com' : `${key}.com`}/...`}
                className={textField}
              />
            </label>
          ))}
        </div>
      </Panel>

      <Panel
        title={L({ en: 'Search engine title and description', ar: 'عنوان ووصف محركات البحث' })}
        description={L({ en: 'Default storefront SEO copy for the home page.', ar: 'النص الافتراضي لمحركات البحث في الصفحة الرئيسية.' })}
      >
        <div className="grid gap-2.5 p-4">
          <label className="block">
            <span className="field-label">{L({ en: 'SEO title', ar: 'عنوان SEO' })}</span>
            <input
              value={draft.seoTitle}
              maxLength={200}
              onChange={(event) => setDraft({ ...draft, seoTitle: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">{L({ en: 'SEO description', ar: 'وصف SEO' })}</span>
            <textarea
              value={draft.seoDescription}
              maxLength={500}
              rows={3}
              onChange={(event) => setDraft({ ...draft, seoDescription: event.target.value })}
              className={textField}
            />
          </label>
        </div>
      </Panel>

      <p className="text-[10px] leading-relaxed text-stone">
        {L({
          en: 'Saving writes to Supabase when a staff session exists. Without a session the edit stays on this device and the status line says so.',
          ar: 'يُحفظ التغيير في Supabase عند وجود جلسة لفريق العمل. وبدون جلسة يبقى التعديل على هذا الجهاز، وتوضح لك رسالة الحالة ذلك.',
        })}
      </p>
    </div>
  );
}
