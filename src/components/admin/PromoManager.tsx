import { useMemo, useState } from 'react';
import { Archive, Check, Copy, Pause, Play, Plus, Tag, Trash2 } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { products } from '../../data/products';
import {
  archivePromoRule,
  deletePromoRule,
  duplicatePromoRule,
  emptyPromoRule,
  readRedemptions,
  savePromoRule,
  setPromoActive,
  usedCountFor,
  usePromoRules,
} from '../../lib/promoCodes';
import { usePriceSync } from '../../lib/productDiscounts';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';
import { localizeError } from './adminMessages';
import { formatSAR } from '../../lib/format';
import { MAX_PERCENT } from '../../lib/promoRules.mjs';
import type { CategoryId, PromoRule } from '../../types';

const CATEGORY_IDS: CategoryId[] = [
  'rare-parrots',
  'cages-habitats',
  'food-nutrition',
  'toys-enrichment',
  'care-grooming',
  'aquarium-fish',
  'tortoises',
  'accessories',
];

const field = 'input-field !py-1.5 text-[11.5px]';

export default function PromoManager() {
  const { L } = useLocale();
  const rules = usePromoRules();
  const redemptions = readRedemptions();
  const prices = usePriceSync();
  const [editing, setEditing] = useState<PromoRule | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showHistory, setShowHistory] = useState<string | null>(null);
  const [productQuery, setProductQuery] = useState('');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ kind: 'success' | 'local' | 'error'; text: string } | null>(
    null,
  );

  const errorText = (key: string) =>
    errors[key]
      ? L({
          en: {
            code: 'Use 3–24 letters or numbers, no spaces.',
            percent: `Enter a percentage between 1 and ${MAX_PERCENT}.`,
            maxDiscount: 'Enter a cap of 0 or more.',
            minSubtotal: 'Enter a minimum of 0 or more.',
            minQuantity: 'Enter at least 1 piece.',
            usageLimit: 'Enter a limit of 0 or more.',
            startsAt: 'Enter a valid start date.',
            endsAt: 'Enter a valid end date after the start.',
            eligibility: 'Choose all products, or pick at least one product or category.',
            labelEn: 'Add the English label.',
            labelAr: 'Add the Arabic label.',
          }[key] ?? 'Check this field.',
          ar: {
            code: 'استخدم 3 إلى 24 حرفًا أو رقمًا بدون مسافات.',
            percent: `أدخل نسبة بين 1 و${MAX_PERCENT}.`,
            maxDiscount: 'أدخل حدًا أقصى 0 أو أكثر.',
            minSubtotal: 'أدخل حدًا أدنى 0 أو أكثر.',
            minQuantity: 'أدخل قطعة واحدة على الأقل.',
            usageLimit: 'أدخل حدًا 0 أو أكثر.',
            startsAt: 'أدخل تاريخ بداية صالحًا.',
            endsAt: 'أدخل تاريخ انتهاء صالحًا بعد البداية.',
            eligibility: 'اختر جميع المنتجات أو منتجًا أو فئة واحدة على الأقل.',
            labelEn: 'أضف الاسم بالإنجليزية.',
            labelAr: 'أضف الاسم بالعربية.',
          }[key] ?? 'تحقق من هذا الحقل.',
        })
      : null;

  const totals = useMemo(() => {
    const active = rules.filter((rule) => rule.active && !rule.archivedAt).length;
    const archived = rules.filter((rule) => rule.archivedAt).length;
    return { active, archived };
  }, [rules]);

  const save = async (force = false) => {
    if (!editing || saving) return;
    setSaving(true);
    const result = await savePromoRule(editing, { force });
    setSaving(false);
    if (!result.ok) {
      if (result.conflict) {
        setDialog({
          title: { en: 'This code changed on another device', ar: 'تغيّر هذا الرمز على جهاز آخر' },
          body: {
            en: 'Your copy is older than the saved rule. Overwrite it with your changes?',
            ar: 'نسختك أقدم من الرمز المحفوظ. هل تريد استبداله بتغييراتك؟',
          },
          confirm: { en: 'Overwrite', ar: 'استبدال' },
          danger: true,
          onConfirm: () => {
            void save(true);
          },
        });
        return;
      }
      setErrors(result.errors ?? {});
      return;
    }
    setErrors({});
    if (result.rule) setEditing(result.rule);
    if (result.synced) {
      setSyncMessage({
        kind: 'success',
        text: L({ en: 'Published globally to Supabase.', ar: 'نُشر للجميع في Supabase.' }),
      });
      setEditing(null);
    } else {
      setSyncMessage({
        kind: 'local',
        text: localizeError(
          result.error,
          {
            en: 'Saved locally on this device only. Click Save code to retry publishing.',
            ar: 'حُفظ على هذا الجهاز فقط. اضغط حفظ الرمز لإعادة محاولة النشر.',
          },
          L,
        ),
      });
    }
  };

  const patch = (values: Partial<PromoRule>) =>
    setEditing((prev) => (prev ? { ...prev, ...values } : prev));

  /** Every product is selectable; the search only narrows the visible list. */
  const visibleProducts = useMemo(() => {
    const query = productQuery.trim().toLowerCase();
    if (!query) return products;
    return products.filter(
      (product) =>
        product.name.en.toLowerCase().includes(query) ||
        product.sku.toLowerCase().includes(query),
    );
  }, [productQuery]);

  const toggleInList = (
    key: 'includeProductIds' | 'includeCategories' | 'excludeProductIds',
    value: string,
  ) => {
    if (!editing) return;
    const list = editing[key] as string[];
    patch({
      [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
    } as Partial<PromoRule>);
  };

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{L({ en: 'Marketing', ar: 'التسويق' })}</p>
          <h2 className="mt-1 text-[20px] font-bold text-emerald">
            {L({ en: 'Marketing & Promotions', ar: 'التسويق والعروض' })}
          </h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">
            {L({
              en: `${totals.active} active codes, ${totals.archived} archived. One code per order, percent only. A code never marks an order as paid.`,
              ar: `${totals.active} رمزًا نشطًا و${totals.archived} مؤرشفًا. رمز واحد لكل طلب، ونسبة مئوية فقط. الرمز لا يجعل الطلب مدفوعًا.`,
            })}
          </p>
          <p className="mt-1 max-w-2xl text-[10.5px] leading-relaxed text-stone">
            {L({
              en: 'These rules are the single source for eligibility, discount, dates, usage limits, minimums, and exclusions. Public promo visibility is controlled in Storefront CMS and never changes these rules.',
              ar: 'هذه القواعد هي المصدر الوحيد للأهلية والخصم والتواريخ وحدود الاستخدام والحد الأدنى والاستثناءات. ظهور العرض للعامة يُتحكم به من إعدادات الواجهة ولا يغيّر هذه القواعد.',
            })}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErrors({});
            setSyncMessage(null);
            setEditing(emptyPromoRule());
          }}
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald px-4 py-2 text-[11px] font-semibold text-ivory hover:bg-emerald-deep"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {L({ en: 'Create promo code', ar: 'إنشاء رمز خصم' })}
        </button>
      </div>

      {syncMessage && (
        <p
          role="status"
          className={`mt-3 rounded-xl border px-3 py-2 text-[10.5px] leading-relaxed ${
            syncMessage.kind === 'success'
              ? 'border-emerald/25 bg-emerald-mist text-emerald'
              : syncMessage.kind === 'local'
                ? 'border-gold/40 bg-gold/10 text-gold-ink'
                : 'border-terracotta/40 bg-terracotta/10 text-terracotta'
          }`}
        >
          {syncMessage.text}
        </p>
      )}

      {prices.ready === false && (
        <p className="mt-3 rounded-xl border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-[10.5px] leading-relaxed text-terracotta">
          {L({
            en: 'Product prices are not in the shop database yet. The online check cannot price a code. Open Products and send the prices first.',
            ar: 'أسعار المنتجات ليست في قاعدة بيانات المتجر بعد. لا يمكن التحقق من الرمز إلكترونيًا. افتح المنتجات وأرسل الأسعار أولًا.',
          })}
        </p>
      )}

      {editing && (
        <div className="mt-4 rounded-2xl border border-hairline bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="field-label">{L({ en: 'Code', ar: 'الرمز' })}</span>
              <input
                dir="ltr"
                value={editing.code}
                onChange={(event) => patch({ code: event.target.value.toUpperCase() })}
                className={`${field} font-mono uppercase`}
              />
              {errorText('code')}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Label (English)', ar: 'الاسم (إنجليزي)' })}</span>
              <input
                value={editing.label.en}
                onChange={(event) => patch({ label: { ...editing.label, en: event.target.value } })}
                className={field}
              />
              {errorText('labelEn')}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Label (Arabic)', ar: 'الاسم (عربي)' })}</span>
              <input
                dir="rtl"
                value={editing.label.ar}
                onChange={(event) => patch({ label: { ...editing.label, ar: event.target.value } })}
                className={field}
              />
              {errorText('labelAr')}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Discount %', ar: 'نسبة الخصم %' })}</span>
              <input
                type="number"
                min={1}
                max={MAX_PERCENT}
                value={editing.percent}
                onChange={(event) => patch({ percent: Number(event.target.value) })}
                className={field}
              />
              {errorText('percent')}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Maximum discount (SAR, 0 = none)', ar: 'أقصى خصم (ر.س، 0 = بدون)' })}</span>
              <input
                type="number"
                min={0}
                value={editing.maxDiscount}
                onChange={(event) => patch({ maxDiscount: Number(event.target.value) })}
                className={field}
              />
              {errorText('maxDiscount')}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Minimum subtotal (SAR)', ar: 'أقل مجموع (ر.س)' })}</span>
              <input
                type="number"
                min={0}
                value={editing.minSubtotal}
                onChange={(event) => patch({ minSubtotal: Number(event.target.value) })}
                className={field}
              />
              {errorText('minSubtotal')}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Minimum pieces', ar: 'أقل عدد قطع' })}</span>
              <input
                type="number"
                min={1}
                value={editing.minQuantity}
                onChange={(event) => patch({ minQuantity: Number(event.target.value) })}
                className={field}
              />
              {errorText('minQuantity')}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Total usage limit (0 = none)', ar: 'حد الاستخدام (0 = بدون)' })}</span>
              <input
                type="number"
                min={0}
                value={editing.usageLimit}
                onChange={(event) => patch({ usageLimit: Number(event.target.value) })}
                className={field}
              />
              {errorText('usageLimit')}
            </label>
            <label className="flex items-end gap-2 pb-1 text-[11px] font-medium text-ink">
              <input
                type="checkbox"
                checked={editing.active}
                onChange={(event) => patch({ active: event.target.checked })}
                className="h-3.5 w-3.5 accent-emerald"
              />
              {L({ en: 'Active', ar: 'نشط' })}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Starts', ar: 'يبدأ' })}</span>
              <input
                type="date"
                value={editing.startsAt ? editing.startsAt.slice(0, 10) : ''}
                onChange={(event) => patch({ startsAt: event.target.value || null })}
                className={field}
              />
              {errorText('startsAt')}
            </label>
            <label className="block">
              <span className="field-label">{L({ en: 'Expires', ar: 'ينتهي' })}</span>
              <input
                type="date"
                value={editing.endsAt ? editing.endsAt.slice(0, 10) : ''}
                onChange={(event) => patch({ endsAt: event.target.value || null })}
                className={field}
              />
              {errorText('endsAt')}
            </label>
            <label className="block sm:col-span-2 lg:col-span-3">
              <span className="field-label">{L({ en: 'Internal notes', ar: 'ملاحظات داخلية' })}</span>
              <input
                value={editing.notes}
                onChange={(event) => patch({ notes: event.target.value })}
                className={field}
              />
            </label>
          </div>

          <div className="mt-4 grid gap-4 border-t border-hairline pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-[11px] font-semibold text-ink">{L({ en: 'Eligibility', ar: 'الأهلية' })}</p>
              <label className="mt-1.5 flex items-center gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  checked={editing.includeAll}
                  onChange={(event) => patch({ includeAll: event.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald"
                />
                {L({ en: 'All eligible products', ar: 'جميع المنتجات المؤهلة' })}
              </label>
              <label className="mt-1.5 flex items-center gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  checked={editing.allowDiscounted}
                  onChange={(event) => patch({ allowDiscounted: event.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald"
                />
                {L({ en: 'Allow products already on sale', ar: 'السماح بالمنتجات المخفَّضة' })}
              </label>
              <label className="mt-1.5 flex items-center gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  checked={editing.allowAnimals}
                  onChange={(event) => patch({ allowAnimals: event.target.checked })}
                  className="h-3.5 w-3.5 accent-emerald"
                />
                {L({ en: 'Allow live animals', ar: 'السماح بالحيوانات الحية' })}
              </label>
              {errorText('eligibility')}
            </div>

            <div>
              <p className="text-[11px] font-semibold text-ink">{L({ en: 'Categories', ar: 'الفئات' })}</p>
              <div className="mt-1.5 grid max-h-32 gap-1 overflow-y-auto">
                {CATEGORY_IDS.map((category) => (
                  <label key={category} className="flex items-center gap-2 text-[10.5px] text-ink">
                    <input
                      type="checkbox"
                      checked={editing.includeCategories.includes(category)}
                      onChange={() => toggleInList('includeCategories', category)}
                      className="h-3 w-3 accent-emerald"
                    />
                    {category}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-ink">{L({ en: 'Included products', ar: 'المنتجات المشمولة' })}</p>
              <input
                value={productQuery}
                onChange={(event) => setProductQuery(event.target.value)}
                placeholder={L({ en: 'Search products', ar: 'ابحث عن منتج' })}
                className="input-field mt-1.5 !py-1 text-[10.5px]"
                aria-label={L({ en: 'Search products', ar: 'ابحث عن منتج' })}
              />
              <div className="mt-1 flex gap-2 text-[10px] font-semibold text-emerald">
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      includeProductIds: [
                        ...new Set([...editing.includeProductIds, ...visibleProducts.map((p) => p.id)]),
                      ],
                    })
                  }
                >
                  {L({ en: 'Select shown', ar: 'تحديد المعروض' })}
                </button>
                <button type="button" onClick={() => patch({ includeProductIds: [] })} className="text-stone">
                  {L({ en: 'Clear', ar: 'مسح' })}
                </button>
                <span className="text-stone">
                  {editing.includeProductIds.length}/{products.length}
                </span>
              </div>
              <div className="mt-1.5 grid max-h-32 gap-1 overflow-y-auto">
                {visibleProducts.map((product) => (
                  <label key={product.id} className="flex items-center gap-2 text-[10.5px] text-ink">
                    <input
                      type="checkbox"
                      checked={editing.includeProductIds.includes(product.id)}
                      onChange={() => toggleInList('includeProductIds', product.id)}
                      className="h-3 w-3 accent-emerald"
                    />
                    <span className="truncate">{product.name.en}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-ink">{L({ en: 'Excluded products', ar: 'المنتجات المستثناة' })}</p>
              <p className="mt-0.5 text-[9.5px] text-stone">
                {L({
                  en: 'Exclusion always wins over an included product or category.',
                  ar: 'الاستثناء يتقدّم دائمًا على المنتج أو الفئة المشمولة.',
                })}
              </p>
              <div className="mt-1 flex items-center justify-between text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => patch({ excludeProductIds: [] })}
                  className="text-stone"
                >
                  {L({ en: 'Clear', ar: 'مسح' })}
                </button>
                <span className="text-stone">
                  {editing.excludeProductIds.length} {L({ en: 'excluded', ar: 'مستثنى' })}
                </span>
              </div>
              <div className="mt-1.5 grid max-h-40 gap-1 overflow-y-auto">
                {visibleProducts.map((product) => (
                  <label key={product.id} className="flex items-center gap-2 text-[10.5px] text-ink">
                    <input
                      type="checkbox"
                      checked={editing.excludeProductIds.includes(product.id)}
                      onChange={() => toggleInList('excludeProductIds', product.id)}
                      className="h-3 w-3 accent-terracotta"
                    />
                    <span className="truncate">{product.name.en}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <p className="mt-3 rounded-xl bg-sand px-3 py-2 text-[10.5px] text-stone">
            {L({
              en: `Preview: a ${formatSAR(1000)} eligible bag pays ${formatSAR(
                Math.min(
                  editing.maxDiscount > 0 ? editing.maxDiscount : Infinity,
                  Math.round((1000 * Math.max(0, Math.min(MAX_PERCENT, editing.percent || 0))) / 100),
                ),
              )} less.`,
              ar: `معاينة: حقيبة مؤهلة بقيمة ${formatSAR(1000)} تحصل على خصم ${formatSAR(
                Math.min(
                  editing.maxDiscount > 0 ? editing.maxDiscount : Infinity,
                  Math.round((1000 * Math.max(0, Math.min(MAX_PERCENT, editing.percent || 0))) / 100),
                ),
              )}.`,
            })}
          </p>

          <p className="mt-2 rounded-xl border border-hairline bg-white px-3 py-2 text-[10px] leading-relaxed text-stone">
            {L({
              en: `Effective rules: bundles are always excluded. ${
                editing.allowAnimals ? 'Live animals may earn the discount.' : 'Live animals are excluded.'
              } ${
                editing.allowDiscounted
                  ? 'Already discounted products may earn the discount.'
                  : 'Already discounted products are excluded.'
              } ${
                editing.includeAll
                  ? 'All products are eligible before exclusions.'
                  : 'Only the selected products or categories are eligible.'
              } Exclusions always win. Minimum subtotal and minimum pieces count eligible items only. ${
                editing.usageLimit > 0 ? `Limited to ${editing.usageLimit} uses.` : 'Unlimited uses.'
              }`,
              ar: `القواعد الفعلية: الباقات مستثناة دائمًا. ${
                editing.allowAnimals ? 'الحيوانات الحية قد تحصل على الخصم.' : 'الحيوانات الحية مستثناة.'
              } ${
                editing.allowDiscounted
                  ? 'المنتجات المخفّضة مسبقًا قد تحصل على الخصم.'
                  : 'المنتجات المخفّضة مسبقًا مستثناة.'
              } ${
                editing.includeAll
                  ? 'جميع المنتجات مؤهلة قبل الاستثناءات.'
                  : 'المنتجات أو الفئات المحددة فقط مؤهلة.'
              } الاستثناءات تتقدّم دائمًا. الحد الأدنى للمبلغ والقطع يُحسب من العناصر المؤهلة فقط. ${
                editing.usageLimit > 0 ? `محدود بـ ${editing.usageLimit} استخدام.` : 'استخدام غير محدود.'
              }`,
            })}
          </p>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded-full bg-emerald px-4 py-1.5 text-[11px] font-semibold text-ivory hover:bg-emerald-deep disabled:opacity-60"
            >
              {saving
                ? L({ en: 'Saving…', ar: 'جاري الحفظ…' })
                : L({ en: 'Save code', ar: 'حفظ الرمز' })}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setErrors({});
              }}
              className="rounded-full border border-hairline px-4 py-1.5 text-[11px] font-semibold text-ink"
            >
              {L({ en: 'Cancel', ar: 'إلغاء' })}
            </button>
          </div>
        </div>
      )}

      <ul className="mt-4 space-y-2">
        {rules.map((rule) => (
          <li key={rule.id} className="rounded-2xl border border-hairline bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-bold text-ink">
                  <Tag className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
                  <span dir="ltr" className="font-mono">{rule.code}</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-stone">
                    {rule.percent}% ·{' '}
                    {rule.archivedAt
                      ? L({ en: 'Archived', ar: 'مؤرشف' })
                      : rule.active
                        ? L({ en: 'Active', ar: 'نشط' })
                        : L({ en: 'Paused', ar: 'موقوف' })}
                  </span>
                </p>
                <p className="mt-0.5 text-[10.5px] text-stone">
                  {L(rule.label)} · {usedCountFor(rule)}
                  {rule.usageLimit > 0 ? `/${rule.usageLimit}` : ''} {L({ en: 'used', ar: 'استخدام' })}
                  {rule.maxDiscount > 0 ? ` · ${L({ en: 'cap', ar: 'حد' })} ${formatSAR(rule.maxDiscount)}` : ''}
                  {rule.endsAt ? ` · ${L({ en: 'ends', ar: 'ينتهي' })} ${rule.endsAt.slice(0, 10)}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setErrors({});
                    setSyncMessage(null);
                    setEditing(rule);
                  }}
                  className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-emerald"
                >
                  {L({ en: 'Edit', ar: 'تعديل' })}
                </button>
                <button
                  type="button"
                  onClick={() => duplicatePromoRule(rule.id)}
                  className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-ink"
                >
                  <Copy className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  {L({ en: 'Duplicate', ar: 'نسخ' })}
                </button>
                <button
                  type="button"
                  onClick={() => setPromoActive(rule.id, !rule.active)}
                  className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-ink"
                >
                  {rule.active ? (
                    <Pause className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Play className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  )}
                  {rule.active ? L({ en: 'Pause', ar: 'إيقاف' }) : L({ en: 'Resume', ar: 'تشغيل' })}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDialog({
                      title: { en: 'Archive this code?', ar: 'أرشفة هذا الرمز؟' },
                      body: {
                        en: 'It stops working. Past orders keep their discount.',
                        ar: 'سيتوقف عن العمل. وتبقى خصومات الطلبات السابقة.',
                      },
                      confirm: { en: 'Archive', ar: 'أرشفة' },
                      onConfirm: () => archivePromoRule(rule.id),
                    })
                  }
                  className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-ink"
                >
                  <Archive className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  {L({ en: 'Archive', ar: 'أرشفة' })}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDialog({
                      title: { en: 'Delete this code?', ar: 'حذف هذا الرمز؟' },
                      body: {
                        en: 'Only a code that was never used can be deleted.',
                        ar: 'لا يمكن حذف إلا رمز لم يُستخدم أبدًا.',
                      },
                      confirm: { en: 'Delete', ar: 'حذف' },
                      danger: true,
                      onConfirm: () => {
                        const result = deletePromoRule(rule.id);
                        if (!result.ok && result.reason === 'used') {
                          setDialog({
                            title: { en: 'This code was used', ar: 'استُخدم هذا الرمز' },
                            body: {
                              en: 'One or more orders used this code. Archive it instead so history stays complete.',
                              ar: 'استخدمت طلبات كثيرة هذا الرمز. أرشفه بدلًا من حذفه لتبقى السجلات كاملة.',
                            },
                            confirm: { en: 'OK', ar: 'حسنًا' },
                            cancel: { en: 'Close', ar: 'إغلاق' },
                            onConfirm: () => undefined,
                          });
                        }
                      },
                    })
                  }
                  className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-terracotta"
                >
                  <Trash2 className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  {L({ en: 'Delete', ar: 'حذف' })}
                </button>
                <button
                  type="button"
                  onClick={() => setShowHistory((prev) => (prev === rule.id ? null : rule.id))}
                  className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-ink"
                >
                  <Check className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  {L({ en: 'History', ar: 'السجل' })}
                </button>
              </div>
            </div>

            {showHistory === rule.id && (
              <ul className="mt-2 divide-y divide-hairline border-t border-hairline pt-2 text-[10.5px] text-stone">
                {redemptions.filter((entry) => entry.promoId === rule.id).length === 0 && (
                  <li className="py-1">{L({ en: 'No redemptions recorded yet.', ar: 'لا توجد استخدامات مسجلة بعد.' })}</li>
                )}
                {redemptions
                  .filter((entry) => entry.promoId === rule.id)
                  .slice(0, 10)
                  .map((entry) => (
                    <li key={entry.id} className="flex items-center justify-between gap-2 py-1">
                      <span dir="ltr">{entry.orderReference}</span>
                      <span className="tabular-nums">-{formatSAR(entry.discountAmount)}</span>
                      <span>{entry.createdAt.slice(0, 10)}</span>
                    </li>
                  ))}
              </ul>
            )}
          </li>
        ))}
      </ul>

      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </section>
  );
}
