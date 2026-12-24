import { useEffect, useMemo, useState } from 'react';
import { Percent, RefreshCw, Trash2 } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useCatalog } from '../../lib/catalog';
import { updateProductBrand } from '../../lib/productAdmin';
import { formatSAR } from '../../lib/format';
import { productSalePrice } from '../../lib/promoRules.mjs';
import { saveProductBrand } from '../../lib/cmsStore';
import {
  clearProductDiscount,
  discountFor,
  saveProductDiscount,
  stalePriceIds,
  syncProductPrices,
  usePriceSync,
  useProductDiscounts,
} from '../../lib/productDiscounts';
import ConfirmDialog, { type DialogRequest } from './ConfirmDialog';
import { localizeError } from './adminMessages';

const field = 'input-field !py-1 text-[11px]';

export default function ProductPricing() {
  const { L } = useLocale();
  const { products, source, loaded } = useCatalog();
  const discounts = useProductDiscounts();
  const prices = usePriceSync();
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [brandProductId, setBrandProductId] = useState(() => products[0]?.id ?? '');
  const [brandDraft, setBrandDraft] = useState(() => products[0]?.brand ?? '');
  const [percent, setPercent] = useState(15);
  const [salePrice, setSalePrice] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  /** A product the database has never priced would refuse every promo code. */
  useEffect(() => {
    if (prices.ready === false) void syncProductPrices(products);
  }, [prices.ready]);

  useEffect(() => {
    if (!products.some((product) => product.id === brandProductId)) {
      setBrandProductId(products[0]?.id ?? '');
      setBrandDraft(products[0]?.brand ?? '');
    }
  }, [brandProductId, products]);

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return products;
    return products.filter(
      (product) =>
        product.name.en.toLowerCase().includes(needle) ||
        product.sku.toLowerCase().includes(needle),
    );
  }, [products, query]);

  const stale = useMemo(() => stalePriceIds(products, discounts), [discounts]);

  const pickBrandProduct = (productId: string) => {
    setBrandProductId(productId);
    setBrandDraft(products.find((item) => item.id === productId)?.brand ?? '');
    setMessage(null);
  };

  /** Brand is optional: an empty value hides it on the storefront. */
  const saveBrand = async (next: string) => {
    const product = products.find((item) => item.id === brandProductId);
    if (!product) return;
    if (source === 'supabase' && loaded) {
      try {
        await updateProductBrand(product.id, next);
        product.brand = next.trim();
        setBrandDraft(next.trim());
        setMessage(
          next.trim()
            ? L({ en: 'Brand saved to the shop database.', ar: 'تم حفظ العلامة في قاعدة بيانات المتجر.' })
            : L({ en: 'Brand cleared. The product shows no brand.', ar: 'أُزيلت العلامة. لا يعرض المنتج علامة.' }),
        );
        return;
      } catch (cause) {
        setMessage(
          localizeError(
            cause instanceof Error ? cause.message : undefined,
            { en: 'Could not save the brand.', ar: 'تعذّر حفظ العلامة.' },
            L,
          ),
        );
        return;
      }
    }
    const result = saveProductBrand(product.id, next);
    if (!result.ok) {
      setMessage(L({ en: 'Could not save the brand on this device.', ar: 'تعذّر حفظ العلامة على هذا الجهاز.' }));
      return;
    }
    product.brand = result.brand;
    setBrandDraft(result.brand);
    setMessage(
      result.brand
        ? L({ en: 'Brand saved.', ar: 'تم حفظ العلامة.' })
        : L({ en: 'Brand cleared. The product shows no brand.', ar: 'أُزيلت العلامة. لا يعرض المنتج علامة.' })
    );
  };

  const start = (productId: string) => {
    const product = products.find((item) => item.id === productId);
    const rule = discountFor(discounts, productId);
    setEditing(productId);
    setPercent(rule?.percent ?? 15);
    setSalePrice(rule?.salePrice ? String(rule.salePrice) : '');
    setStartsAt(rule?.startsAt ? rule.startsAt.slice(0, 10) : '');
    setEndsAt(rule?.endsAt ? rule.endsAt.slice(0, 10) : '');
    setMessage(null);
    if (!product) setEditing(null);
  };

  const save = (productId: string) => {
    const product = products.find((item) => item.id === productId);
    if (!product) return;
    const result = saveProductDiscount({
      productId,
      regularPrice: product.price,
      percent,
      salePrice: salePrice.trim() === '' ? null : Number(salePrice),
      startsAt: startsAt ? `${startsAt}T00:00:00.000Z` : null,
      endsAt: endsAt ? `${endsAt}T23:59:59.999Z` : null,
      active: true,
    });
    if (!result.ok) {
      const reason = result.reason;
      setMessage(
        reason === 'sale'
          ? L({ en: 'The sale price must be below the regular price.', ar: 'يجب أن يكون سعر العرض أقل من السعر الأصلي.' })
          : reason === 'window'
            ? L({ en: 'The end must come after the start.', ar: 'يجب أن يكون الانتهاء بعد البداية.' })
            : L({ en: 'Enter a percentage between 1 and 90.', ar: 'أدخل نسبة بين 1 و90.' }),
      );
      return;
    }
    setEditing(null);
    setMessage(L({ en: 'Discount saved.', ar: 'تم حفظ الخصم.' }));
  };

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{L({ en: 'Catalogue', ar: 'الكتالوج' })}</p>
          <h2 className="mt-1 text-[20px] font-bold text-emerald">
            {L({ en: 'Products & Discounts', ar: 'المنتجات والخصومات' })}
          </h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">
            {L({
              en: 'The regular price never changes. A discount is a dated rule; removing it puts the regular price back. Expired rules stop showing on the shop.',
              ar: 'السعر الأصلي لا يتغير. الخصم قاعدة بتاريخ، وإزالته تعيد السعر الأصلي. القواعد المنتهية لا تظهر في المتجر.',
            })}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            const result = await syncProductPrices(products);
            setMessage(
              result.ok
                ? L({ en: `Prices sent to the shop database (${result.count}).`, ar: `أُرسلت الأسعار إلى قاعدة المتجر (${result.count}).` })
                : L({ en: 'No shop database is connected on this device.', ar: 'لا توجد قاعدة بيانات متصلة على هذا الجهاز.' }),
            );
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-hairline px-3 py-2 text-[10.5px] font-semibold text-emerald"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          {L({ en: 'Send prices to database', ar: 'إرسال الأسعار إلى قاعدة البيانات' })}
        </button>
      </div>

      {message && <p className="mt-3 rounded-xl bg-sand px-3 py-2 text-[11px] text-ink">{message}</p>}

      {prices.ready === false ? (
        <p className="mt-3 rounded-xl border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-[10.5px] leading-relaxed text-terracotta">
          {L({
            en: 'The shop database has no product prices yet. Promo codes cannot be checked online until the prices are sent.',
            ar: 'لا توجد أسعار منتجات في قاعدة بيانات المتجر بعد. لا يمكن التحقق من رموز الخصم إلكترونيًا حتى تُرسل الأسعار.',
          })}
        </p>
      ) : (
        <p className="mt-3 text-[10.5px] text-stone">
          {prices.ready === true
            ? L({
                en: `${prices.count} prices in the shop database${prices.syncedAt ? ` · checked ${prices.syncedAt.slice(0, 16).replace('T', ' ')}` : ''}.`,
                ar: `${prices.count} سعرًا في قاعدة بيانات المتجر${prices.syncedAt ? ` · آخر تحقق ${prices.syncedAt.slice(0, 16).replace('T', ' ')}` : ''}.`,
              })
            : L({ en: 'Price sync not checked yet.', ar: 'لم يُتحقق من مزامنة الأسعار بعد.' })}
        </p>
      )}

      {prices.ready === true && stale.length > 0 && (
        <p className="mt-2 rounded-xl border border-gold/50 bg-gold/10 px-3 py-2 text-[10.5px] leading-relaxed text-ink">
          {L({
            en: `${stale.length} products have no matching database price or a changed catalogue price. Send the prices to keep the checkout correct.`,
            ar: `${stale.length} منتجًا بلا سعر مطابق في قاعدة البيانات أو تغيّر سعره في الكتالوج. أرسل الأسعار ليبقى الدفع صحيحًا.`,
          })}
        </p>
      )}

      <div className="mt-4 rounded-2xl border border-hairline bg-white p-3">
        <p className="text-[11px] font-semibold text-ink">{L({ en: 'Brand', ar: 'العلامة التجارية' })}</p>
        <p className="mt-0.5 text-[10px] leading-relaxed text-stone">
          {L({
            en: 'Optional. It appears in the product specifications and in search, never on the product card. Leave it empty to hide it.',
            ar: 'اختيارية. تظهر في مواصفات المنتج والبحث، ولا تظهر في بطاقة المنتج. اتركها فارغة لإخفائها.',
          })}
        </p>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="block min-w-[160px] flex-1">
            <span className="field-label">{L({ en: 'Product', ar: 'المنتج' })}</span>
            <select
              value={brandProductId}
              onChange={(event) => pickBrandProduct(event.target.value)}
              className={field}
            >
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name.en}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-[140px] flex-1">
            <span className="field-label">{L({ en: 'Brand name', ar: 'اسم العلامة التجارية' })}</span>
            <input
              dir="auto"
              maxLength={120}
              value={brandDraft}
              onChange={(event) => setBrandDraft(event.target.value)}
              placeholder={L({ en: 'No brand', ar: 'بدون علامة' })}
              className={field}
            />
          </label>
          <button
            type="button"
            onClick={() => void saveBrand(brandDraft)}
            className="rounded-full bg-emerald px-4 py-1.5 text-[10.5px] font-semibold text-ivory hover:bg-emerald-deep"
          >
            {L({ en: 'Save brand', ar: 'حفظ العلامة' })}
          </button>
          <button
            type="button"
            onClick={() => void saveBrand('')}
            className="rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-semibold text-terracotta"
          >
            {L({ en: 'Clear', ar: 'إزالة' })}
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={L({ en: 'Search products', ar: 'ابحث عن منتج' })}
          aria-label={L({ en: 'Search products', ar: 'ابحث عن منتج' })}
          className="input-field max-w-xs !py-1.5 text-[11px]"
        />
        <span className="text-[10.5px] text-stone">
          {visibleProducts.length}/{products.length}
        </span>
      </div>

      <ul className="mt-3 space-y-2">
        {visibleProducts.map((product) => {
          const rule = discountFor(discounts, product.id);
          const sale = productSalePrice(rule ?? null, product.price);
          const isEditing = editing === product.id;
          return (
            <li key={product.id} className="rounded-2xl border border-hairline bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-semibold text-ink">{product.name.en}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] tabular-nums text-stone">
                    <span>
                      {L({ en: 'Brand', ar: 'العلامة التجارية' })}: {product.brand?.trim() || L({ en: 'none', ar: 'بدون' })}
                    </span>
                    <span>{L({ en: 'Regular', ar: 'الأصلي' })} {formatSAR(rule?.regularPrice ?? product.price)}</span>
                    {sale.active && (
                      <>
                        <Percent className="h-3 w-3 text-terracotta" aria-hidden="true" />
                        <span className="font-semibold text-terracotta">
                          {sale.percent}% · {L({ en: 'sells at', ar: 'يُباع بـ' })} {formatSAR(sale.finalPrice)}
                        </span>
                        {sale.endsAt && <span>{L({ en: 'until', ar: 'حتى' })} {sale.endsAt.slice(0, 10)}</span>}
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => (isEditing ? setEditing(null) : start(product.id))}
                    className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-emerald"
                  >
                    {isEditing ? L({ en: 'Close', ar: 'إغلاق' }) : L({ en: 'Set discount', ar: 'ضبط الخصم' })}
                  </button>
                  {rule && (
                    <button
                      type="button"
                      onClick={() =>
                        setDialog({
                          title: { en: 'Remove this discount?', ar: 'إزالة هذا الخصم؟' },
                          body: {
                            en: 'The product goes back to its regular price.',
                            ar: 'يعود المنتج إلى سعره الأصلي.',
                          },
                          confirm: { en: 'Remove', ar: 'إزالة' },
                          danger: true,
                          onConfirm: () => {
                            clearProductDiscount(product.id);
                            setMessage(L({ en: 'Discount removed.', ar: 'أُزيل الخصم.' }));
                          },
                        })
                      }
                      className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-terracotta"
                    >
                      <Trash2 className="mr-1 inline h-3 w-3" aria-hidden="true" />
                      {L({ en: 'Remove', ar: 'إزالة' })}
                    </button>
                  )}
                </div>
              </div>

              {isEditing && (
                <div className="mt-3 grid items-end gap-2 border-t border-hairline pt-3 sm:grid-cols-[80px_110px_120px_120px_auto]">
                  <label className="block">
                    <span className="field-label">{L({ en: 'Discount %', ar: 'النسبة %' })}</span>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={percent}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setPercent(next);
                        setSalePrice('');
                      }}
                      className={field}
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">{L({ en: 'Sale price (optional)', ar: 'سعر العرض (اختياري)' })}</span>
                    <input
                      type="number"
                      min={0}
                      value={salePrice}
                      placeholder={String(Math.round((product.price * (100 - percent)) / 100))}
                      onChange={(event) => setSalePrice(event.target.value)}
                      className={field}
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">{L({ en: 'Starts', ar: 'يبدأ' })}</span>
                    <input type="date" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className={field} />
                  </label>
                  <label className="block">
                    <span className="field-label">{L({ en: 'Ends', ar: 'ينتهي' })}</span>
                    <input type="date" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className={field} />
                  </label>
                  <button
                    type="button"
                    onClick={() => save(product.id)}
                    className="rounded-full bg-emerald px-4 py-1.5 text-[10.5px] font-semibold text-ivory hover:bg-emerald-deep"
                  >
                    {L({ en: 'Save', ar: 'حفظ' })}
                  </button>
                  <p className="text-[10px] text-stone sm:col-span-5">
                    {L({
                      en: `Preview: regular ${formatSAR(product.price)} → ${formatSAR(
                        salePrice.trim() === ''
                          ? Math.round((product.price * (100 - percent)) / 100)
                          : Number(salePrice) || 0,
                      )} (${percent}% off)`,
                      ar: `معاينة: ${formatSAR(product.price)} → ${formatSAR(
                        salePrice.trim() === ''
                          ? Math.round((product.price * (100 - percent)) / 100)
                          : Number(salePrice) || 0,
                      )} (خصم ${percent}%)`,
                    })}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmDialog request={dialog} onClose={() => setDialog(null)} />
    </section>
  );
}
