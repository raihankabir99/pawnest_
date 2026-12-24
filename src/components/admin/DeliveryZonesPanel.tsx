/**
 * Owner-only delivery zone management.
 *
 * The table `public.delivery_zones` is the only source of truth. Saves go
 * straight to Supabase with the authenticated admin session; a failed write is
 * never reported as saved. An inactive zone is never deleted.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { formatDate } from '../../lib/format';
import { recordActivity } from '../../lib/activityLog';
import {
  pullDeliveryZones,
  saveDeliveryZone,
  setDeliveryZoneActive,
  useDeliveryZoneState,
  type DeliveryZoneInput,
} from '../../lib/deliveryZones';
import {
  hasMissingArabic,
  isLastActiveZone,
  sortDeliveryZones,
  validateDeliveryZoneInput,
} from '../../lib/deliveryZoneRules.mjs';
import type { DeliveryZone } from '../../types';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';
import { localizeError } from './adminMessages';

const field = 'input-field !py-1.5 text-[11.5px]';
const smallBtn =
  'inline-flex min-h-[32px] items-center justify-center gap-1 rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold';

function formFromZone(zone: DeliveryZone): DeliveryZoneInput {
  return {
    id: zone.id,
    nameEn: zone.name.en,
    nameAr: zone.name.ar ?? '',
    etaEn: zone.eta.en,
    etaAr: zone.eta.ar ?? '',
    fee: zone.fee,
    freeOver: zone.freeOver,
    sortOrder: zone.sortOrder,
    active: zone.active,
  };
}

function emptyForm(sortOrder: number): DeliveryZoneInput {
  return {
    id: '',
    nameEn: '',
    nameAr: '',
    etaEn: '',
    etaAr: '',
    fee: 0,
    freeOver: 0,
    sortOrder,
    active: true,
  };
}

export default function DeliveryZonesPanel() {
  const { L } = useLocale();
  const state = useDeliveryZoneState();
  const zones = useMemo(() => sortDeliveryZones(state.zones), [state.zones]);
  const [form, setForm] = useState<DeliveryZoneInput | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await pullDeliveryZones();
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const replaceZone = (updated: DeliveryZone) => {
    if (!form || form.id !== updated.id) return;
    setForm({ ...form, active: updated.active });
  };

  const fieldError = (key: string): string => {
    if (!errors[key]) return '';
    return L({
      en: {
        required: 'This field is required.',
        too_long: 'Use 64 characters or fewer.',
        format: 'Use lowercase letters, numbers and single hyphens only.',
        duplicate: 'A delivery zone with this ID already exists. Choose another ID or edit the existing zone.',
        amount: 'Enter a number of 0 or more.',
        order: 'Enter a whole number of 0 or more.',
      }[errors[key]] ?? 'Check this field.',
      ar: {
        required: 'هذا الحقل مطلوب.',
        too_long: 'استخدم 64 حرفًا أو أقل.',
        format: 'استخدم حروفًا إنجليزية صغيرة وأرقامًا وشرطة واحدة فقط.',
        duplicate: 'يوجد بالفعل نطاق توصيل بهذا المعرّف. اختر معرّفًا آخر أو عدّل النطاق الحالي.',
        amount: 'أدخل رقمًا يساوي 0 أو أكثر.',
        order: 'أدخل عددًا صحيحًا يساوي 0 أو أكثر.',
      }[errors[key]] ?? 'تحقق من هذا الحقل.',
    });
  };

  const clearFeedback = () => {
    setErrors({});
    setError('');
    setNotice('');
  };

  const persist = async (draft: DeliveryZoneInput, creating: boolean) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await saveDeliveryZone(draft, { isNew: creating });
      if (!result.ok) {
        setError(
          localizeError(
            result.error,
            { en: 'The delivery zone could not be saved.', ar: 'تعذّر حفظ نطاق التوصيل.' },
            L,
          ),
        );
        return;
      }
      const zoneId = draft.id.trim().toLowerCase();
      setNotice(
        [
          creating
            ? L({ en: 'Delivery zone added to the shared database.', ar: 'أُضيف نطاق التوصيل إلى قاعدة البيانات المشتركة.' })
            : L({ en: 'Delivery zone saved to the shared database.', ar: 'حُفظ نطاق التوصيل في قاعدة البيانات المشتركة.' }),
          result.warning
            ? localizeError(
                result.warning,
                {
                  en: 'Saved, but the live zone list could not be refreshed on this device.',
                  ar: 'حُفظ التغيير، لكن تعذّر تحديث القائمة الحية على هذا الجهاز.',
                },
                L,
              )
            : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      setForm(null);
      setIsNew(false);
      setErrors({});
      void recordActivity({
        action: creating ? 'delivery_zone.create' : 'delivery_zone.update',
        targetType: 'delivery_zone',
        targetId: zoneId,
        detail: `${draft.nameEn.trim()} · fee ${draft.fee} · free over ${draft.freeOver}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const saveForm = () => {
    if (!form) return;
    const check = validateDeliveryZoneInput(form, {
      existingIds: zones.map((zone) => zone.id),
      currentId: isNew ? null : form.id.trim().toLowerCase(),
    });
    if (!check.ok) {
      setErrors(check.errors as Record<string, string>);
      setError('');
      return;
    }
    setErrors({});

    const current = zones.find((zone) => zone.id === check.zone.id);
    const deactivating = !isNew && current?.active === true && form.active === false;
    if (deactivating) {
      if (isLastActiveZone(zones, check.zone.id)) {
        setError(L({
          en: 'At least one delivery zone must stay active. Activate or add another zone first.',
          ar: 'يجب أن يبقى نطاق توصيل واحد نشطًا على الأقل. فعّل نطاقًا آخر أو أضف نطاقًا جديدًا أولًا.',
        }));
        return;
      }
      const draft = form;
      setDialog({
        title: { en: 'Deactivate this delivery zone?', ar: 'إيقاف نطاق التوصيل هذا؟' },
        body: {
          en: 'Customers will no longer see this zone in the cart or on the Visit section. New delivery checkout for this zone will be refused. Existing orders keep their saved zone, fee and total.',
          ar: 'لن يرى العملاء هذا النطاق في السلة أو قسم الزيارة. سيُرفض إتمام طلب توصيل جديد لهذا النطاق. تحتفظ الطلبات الحالية بالنطاق والرسوم والإجمالي المحفوظة.',
        },
        confirm: { en: 'Deactivate zone', ar: 'إيقاف النطاق' },
        danger: true,
        onConfirm: () => void persist(draft, false),
      });
      return;
    }
    void persist(form, isNew);
  };

  const changeActive = async (zone: DeliveryZone, active: boolean) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await setDeliveryZoneActive(zone.id, active);
      if (!result.ok) {
        setError(
          localizeError(
            result.error,
            { en: 'The delivery zone could not be updated.', ar: 'تعذّر تحديث نطاق التوصيل.' },
            L,
          ),
        );
        return;
      }
      const updated: DeliveryZone = { ...zone, active };
      replaceZone(updated);
      setNotice(
        [
          active
            ? L({ en: 'Delivery zone reactivated.', ar: 'أُعيد تفعيل نطاق التوصيل.' })
            : L({ en: 'Delivery zone deactivated. Existing orders keep their saved details.', ar: 'أُوقف نطاق التوصيل. تحتفظ الطلبات الحالية بتفاصيلها المحفوظة.' }),
          result.warning
            ? localizeError(
                result.warning,
                {
                  en: 'Saved, but the live zone list could not be refreshed on this device.',
                  ar: 'حُفظ التغيير، لكن تعذّر تحديث القائمة الحية على هذا الجهاز.',
                },
                L,
              )
            : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      void recordActivity({
        action: active ? 'delivery_zone.activate' : 'delivery_zone.deactivate',
        targetType: 'delivery_zone',
        targetId: zone.id,
        detail: zone.name.en,
      });
    } finally {
      setBusy(false);
    }
  };

  const requestDeactivate = (zone: DeliveryZone) => {
    clearFeedback();
    if (isLastActiveZone(zones, zone.id)) {
      setError(L({
        en: 'At least one delivery zone must stay active. Activate or add another zone first.',
        ar: 'يجب أن يبقى نطاق توصيل واحد نشطًا على الأقل. فعّل نطاقًا آخر أو أضف نطاقًا جديدًا أولًا.',
      }));
      return;
    }
    setDialog({
      title: { en: `Deactivate ${zone.name.en}?`, ar: `إيقاف ${zone.name.ar || zone.name.en}؟` },
      body: {
        en: 'Customers will no longer see this zone in the cart or on the Visit section. New delivery checkout for this zone will be refused. Existing orders keep their saved zone, fee and total.',
        ar: 'لن يرى العملاء هذا النطاق في السلة أو قسم الزيارة. سيُرفض إتمام طلب توصيل جديد لهذا النطاق. تحتفظ الطلبات الحالية بالنطاق والرسوم والإجمالي المحفوظة.',
      },
      confirm: { en: 'Deactivate zone', ar: 'إيقاف النطاق' },
      danger: true,
      onConfirm: () => void changeActive(zone, false),
    });
  };

  const liveStatus = state.source === 'live';
  const statusText = liveStatus
    ? L({ en: 'Live from the shared database.', ar: 'بيانات حية من قاعدة البيانات المشتركة.' })
    : state.source === 'cache'
      ? L({ en: 'Showing saved zones on this device. Refresh to load the live table before editing.', ar: 'تُعرض نطاقات محفوظة على هذا الجهاز. حدّث لتحميل الجدول الحي قبل التعديل.' })
      : L({ en: 'Showing offline fallback zones. Editing needs a live connection to the shared database.', ar: 'تُعرض نطاقات احتياطية دون اتصال. يحتاج التعديل إلى اتصال حي بقاعدة البيانات المشتركة.' });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{L({ en: 'Delivery', ar: 'التوصيل' })}</p>
          <h2 className="mt-1 text-[20px] font-bold text-emerald">
            {L({ en: 'Delivery zones, fees & ETAs', ar: 'مناطق التوصيل والرسوم ومدد التسليم' })}
          </h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">
            {L({
              en: 'These rows are the single source of truth for the cart, Visit section and server quote. Deactivate a zone instead of deleting it; existing orders keep their saved details.',
              ar: 'هذه الصفوف هي المصدر الوحيد للسلة وقسم الزيارة وتسعير الخادم. أوقف النطاق بدلًا من حذفه؛ تحتفظ الطلبات الحالية بتفاصيلها المحفوظة.',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing || busy}
            className="btn-outline px-3 py-2 text-[11px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {L({ en: 'Refresh', ar: 'تحديث' })}
          </button>
          <button
            type="button"
            onClick={() => {
              clearFeedback();
              const nextOrder = (zones.reduce((highest, zone) => Math.max(highest, zone.sortOrder || 0), 0) || 0) + 10;
              setForm(emptyForm(nextOrder));
              setIsNew(true);
            }}
            className="btn-primary px-4 py-2 text-[11px]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {L({ en: 'Add delivery zone', ar: 'إضافة نطاق توصيل' })}
          </button>
        </div>
      </div>

      <p
        role="status"
        className={`flex flex-wrap items-start gap-2 rounded-xl border px-4 py-2.5 text-[11px] leading-relaxed ${
          liveStatus
            ? 'border-emerald/25 bg-emerald-mist text-emerald'
            : 'border-gold/40 bg-sand/70 text-gold-ink'
        }`}
      >
        {liveStatus ? (
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>
          {statusText}
          {state.syncedAt ? ` ${L({ en: 'Updated', ar: 'آخر تحديث' })} ${formatDate(state.syncedAt)}.` : ''}
          {!liveStatus && state.error
            ? ` ${L({ en: 'Refresh failed: the last saved or fallback list is shown.', ar: 'فشل التحديث: تُعرض آخر قائمة محفوظة أو احتياطية.' })}`
            : ''}
        </span>
      </p>

      {error && (
        <p role="alert" className="rounded-xl border border-terracotta/35 bg-terracotta/5 px-4 py-2.5 text-[11.5px] text-terracotta">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-emerald/25 bg-emerald-mist px-4 py-2.5 text-[11.5px] text-emerald">
          {notice}
        </p>
      )}

      {form && (
        <div className="rounded-2xl border border-gold/45 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14px] font-bold text-emerald">
              {isNew
                ? L({ en: 'New delivery zone', ar: 'نطاق توصيل جديد' })
                : L({ en: `Edit: ${form.nameEn || form.id}`, ar: `تعديل: ${form.nameAr || form.nameEn || form.id}` })}
            </h3>
            <button
              type="button"
              onClick={() => {
                setForm(null);
                setIsNew(false);
                setErrors({});
              }}
              className="btn-outline px-3 py-1.5 text-[10.5px]"
            >
              {L({ en: 'Close editor', ar: 'إغلاق المحرر' })}
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">{L({ en: 'Zone ID', ar: 'معرّف النطاق' })} *</span>
              <input
                dir="ltr"
                value={form.id}
                disabled={!isNew}
                onChange={(event) => setForm({ ...form, id: event.target.value.toLowerCase() })}
                placeholder={L({ en: 'e.g. abha', ar: 'مثال: abha' })}
                className={field}
              />
              <span className="mt-1 block text-[10px] text-stone">
                {L({
                  en: 'Lowercase letters, numbers and single hyphens. The ID cannot change after creation and must be unique.',
                  ar: 'حروف إنجليزية صغيرة وأرقام وشرطة واحدة. لا يتغير المعرّف بعد الإنشاء ويجب أن يكون فريدًا.',
                })}
              </span>
              {fieldError('id') && <span className="mt-1 block text-[10px] text-terracotta">{fieldError('id')}</span>}
            </label>

            <label className="block">
              <span className="field-label">{L({ en: 'Display order', ar: 'ترتيب العرض' })}</span>
              <input
                type="number"
                min={0}
                step={1}
                value={form.sortOrder}
                onChange={(event) => setForm({ ...form, sortOrder: Number(event.target.value) })}
                className={field}
              />
              {fieldError('sortOrder') && <span className="mt-1 block text-[10px] text-terracotta">{fieldError('sortOrder')}</span>}
            </label>

            <label className="block">
              <span className="field-label">{L({ en: 'Name (English)', ar: 'الاسم (إنجليزي)' })} *</span>
              <input
                value={form.nameEn}
                onChange={(event) => setForm({ ...form, nameEn: event.target.value })}
                className={field}
              />
              {fieldError('nameEn') && <span className="mt-1 block text-[10px] text-terracotta">{fieldError('nameEn')}</span>}
            </label>

            <label className="block">
              <span className="field-label">{L({ en: 'Name (Arabic, optional)', ar: 'الاسم (عربي، اختياري)' })}</span>
              <input
                dir="rtl"
                value={form.nameAr}
                onChange={(event) => setForm({ ...form, nameAr: event.target.value })}
                className={field}
              />
            </label>

            <label className="block">
              <span className="field-label">{L({ en: 'ETA (English)', ar: 'مدة التوصيل (إنجليزي)' })} *</span>
              <input
                value={form.etaEn}
                onChange={(event) => setForm({ ...form, etaEn: event.target.value })}
                className={field}
              />
              {fieldError('etaEn') && <span className="mt-1 block text-[10px] text-terracotta">{fieldError('etaEn')}</span>}
            </label>

            <label className="block">
              <span className="field-label">{L({ en: 'ETA (Arabic, optional)', ar: 'مدة التوصيل (عربي، اختياري)' })}</span>
              <input
                dir="rtl"
                value={form.etaAr}
                onChange={(event) => setForm({ ...form, etaAr: event.target.value })}
                className={field}
              />
            </label>

            <label className="block">
              <span className="field-label">{L({ en: 'Delivery fee (SAR)', ar: 'رسوم التوصيل (ر.س)' })}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.fee}
                onChange={(event) => setForm({ ...form, fee: Number(event.target.value) })}
                className={field}
              />
              {fieldError('fee') && <span className="mt-1 block text-[10px] text-terracotta">{fieldError('fee')}</span>}
            </label>

            <label className="block">
              <span className="field-label">{L({ en: 'Free delivery over (SAR)', ar: 'توصيل مجاني فوق (ر.س)' })}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.freeOver}
                onChange={(event) => setForm({ ...form, freeOver: Number(event.target.value) })}
                className={field}
              />
              {fieldError('freeOver') && <span className="mt-1 block text-[10px] text-terracotta">{fieldError('freeOver')}</span>}
            </label>

            <label className="flex items-center gap-2 pb-1 text-[11.5px] font-medium text-ink sm:col-span-2">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(event) => setForm({ ...form, active: event.target.checked })}
                className="h-4 w-4 accent-emerald"
              />
              {L({ en: 'Active — visible at checkout and in the Visit section', ar: 'نشط — يظهر عند إتمام الطلب وفي قسم الزيارة' })}
            </label>
          </div>

          {(hasMissingArabic({
            name: { en: form.nameEn, ar: form.nameAr },
            eta: { en: form.etaEn, ar: form.etaAr },
          }) ? (
            <p className="mt-3 flex items-start gap-2 rounded-xl border border-gold/40 bg-sand/70 px-3 py-2 text-[10.5px] leading-relaxed text-gold-ink">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {L({
                en: 'Arabic name or ETA is blank. The Arabic storefront will show the English text for this zone.',
                ar: 'الاسم أو مدة التوصيل بالعربية فارغ. سيعرض المتجر بالعربية النص الإنجليزي لهذا النطاق.',
              })}
            </p>
          ) : null)}

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={saveForm}
              className="btn-primary px-4 py-1.5 text-[11px]"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
              {L({ en: 'Save zone', ar: 'حفظ النطاق' })}
            </button>
            <button
              type="button"
              onClick={() => {
                setForm(null);
                setIsNew(false);
                setErrors({});
              }}
              className="rounded-full border border-hairline px-4 py-1.5 text-[11px] font-semibold text-ink"
            >
              {L({ en: 'Cancel', ar: 'إلغاء' })}
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-hairline bg-white">
        {zones.length === 0 ? (
          <p className="p-5 text-[11.5px] text-stone">
            {L({ en: 'No delivery zones are available.', ar: 'لا توجد مناطق توصيل متاحة.' })}
          </p>
        ) : (
          <ul className="divide-y divide-hairline">
            {zones.map((zone) => (
              <li key={zone.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[12.5px] font-bold text-ink">{zone.name.en}</p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ${
                          zone.active ? 'bg-emerald-mist text-emerald' : 'bg-sand text-stone'
                        }`}
                      >
                        {zone.active
                          ? L({ en: 'Active', ar: 'نشط' })
                          : L({ en: 'Inactive', ar: 'موقوف' })}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-stone" dir="ltr">
                      {zone.id} · {L({ en: 'order', ar: 'الترتيب' })} {zone.sortOrder}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink/80">
                      {zone.name.ar ? <span dir="rtl">{zone.name.ar}</span> : <span className="text-stone">{L({ en: 'No Arabic name', ar: 'لا يوجد اسم عربي' })}</span>}
                      {' · '}
                      {zone.eta.ar ? <span dir="rtl">{zone.eta.ar}</span> : <span className="text-stone">{L({ en: 'No Arabic ETA', ar: 'لا توجد مدة توصيل عربية' })}</span>}
                    </p>
                    <p className="mt-1 text-[11px] text-stone">
                      {L({ en: 'Fee', ar: 'الرسوم' })} <strong className="font-semibold tabular-nums text-emerald">{zone.fee} {L({ en: 'SAR', ar: 'ر.س' })}</strong>
                      {' · '}
                      {L({ en: 'Free over', ar: 'مجاني فوق' })} <strong className="font-semibold tabular-nums text-emerald">{zone.freeOver} {L({ en: 'SAR', ar: 'ر.س' })}</strong>
                      {' · '}
                      {zone.eta.en}
                    </p>
                    {hasMissingArabic(zone) && (
                      <p className="mt-1.5 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-terracotta">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                        {L({
                          en: 'Arabic is missing for this zone. The Arabic storefront shows English fallback.',
                          ar: 'الترجمة العربية ناقصة لهذا النطاق. يعرض المتجر بالعربية النص الإنجليزي بدلًا منها.',
                        })}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        clearFeedback();
                        setForm(formFromZone(zone));
                        setIsNew(false);
                      }}
                      className={smallBtn}
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      {L({ en: 'Edit', ar: 'تعديل' })}
                    </button>
                    {zone.active ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => requestDeactivate(zone)}
                        className={`${smallBtn} text-terracotta`}
                      >
                        <Pause className="h-3 w-3" aria-hidden="true" />
                        {L({ en: 'Deactivate', ar: 'إيقاف' })}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          clearFeedback();
                          void changeActive(zone, true);
                        }}
                        className={smallBtn}
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        {L({ en: 'Reactivate', ar: 'إعادة التفعيل' })}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="rounded-xl border border-gold/30 bg-sand/60 p-3 text-[10.5px] leading-relaxed text-stone">
        {L({
          en: 'Deleting is not available. Deactivation keeps historical orders and snapshots intact. At least one delivery zone must stay active.',
          ar: 'الحذف غير متاح. يحافظ الإيقاف على الطلبات والسجلات التاريخية. يجب أن يبقى نطاق توصيل واحد نشطًا على الأقل.',
        })}
      </p>

      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </section>
  );
}
