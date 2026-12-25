import { Printer } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { productById, sizeLabels } from '../../data/products';
import { formatDate, formatSAR } from '../../lib/format';
import { SHOWROOM } from '../../lib/showroom';
import { useStoreSettings } from '../../lib/storeSettings';
import { paymentStatusOf, totalsAreConsistent } from '../../lib/orderWorkflow.mjs';
import type { StoredOrder } from '../../types';
import { Modal } from './ui';

/**
 * Printable invoice for one stored order. All money comes from the frozen
 * order record, never from today's catalogue price.
 */
export default function InvoiceDialog({
  order,
  onClose,
}: {
  order: StoredOrder;
  onClose: () => void;
}) {
  const { t, L } = useLocale();
  // The invoice prints the owner's current store details, with the shipped
  // showroom record as the default for any field left empty.
  const settings = useStoreSettings();
  const paid = paymentStatusOf(order) === 'paid';
  const consistent = totalsAreConsistent(order);
  const unitFor = (productId: string): number => {
    const snapshot = order.priceSnapshot?.find((row) => row.productId === productId);
    return snapshot?.unitPrice ?? productById(productId)?.price ?? 0;
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={L({ en: 'Invoice', ar: 'فاتورة' })}
      description={order.reference}
      wide
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-outline px-4 py-2 text-[11px]">
            {L({ en: 'Close', ar: 'إغلاق' })}
          </button>
          <button type="button" onClick={() => window.print()} className="btn-primary px-4 py-2 text-[11px]">
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            {L({ en: 'Print invoice', ar: 'طباعة الفاتورة' })}
          </button>
        </>
      }
    >
      <div id="invoice-print" className="bg-white p-5 text-ink" dir="auto">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-4">
          <div>
            <p className="font-editorial text-[24px] leading-none text-emerald">{settings.storeName}</p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-gold-ink">
              {L({ en: 'Al Hofuf · Al Ahsa', ar: 'الهفوف · الأحساء' })}
            </p>
            <p className="mt-2 max-w-[240px] text-[10.5px] leading-relaxed text-stone">
              {settings.address || SHOWROOM.address.full}
            </p>
            <p className="mt-1 text-[10.5px] text-stone" dir="ltr">
              {settings.phone || SHOWROOM.phone.display} · {settings.email || SHOWROOM.email}
            </p>
          </div>
          <div className="text-end">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-stone">
              {L({ en: 'Invoice', ar: 'فاتورة' })}
            </p>
            <p className="font-mono text-[16px] font-bold text-emerald" dir="ltr">
              {order.reference}
            </p>
            <p className="mt-1 text-[10.5px] text-stone">{formatDate(order.createdAt)}</p>
            <p className="mt-1 text-[10.5px] font-semibold text-ink">
              {t(`admin.statuses.${order.status}`)}
            </p>
            <p className={`mt-1 text-[11px] font-bold ${paid ? 'text-emerald' : 'text-gold-ink'}`}>
              {paid ? t('admin.paymentStatuses.paid') : t('admin.paymentStatuses.unpaid')}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 text-[11px] sm:grid-cols-2">
          <div>
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-stone">
              {L({ en: 'Customer', ar: 'العميل' })}
            </p>
            <p className="mt-1 font-semibold text-ink">
              {order.customer.fullName || t('admin.unnamed')}
            </p>
            <p className="text-stone" dir="ltr">
              {order.customer.phone}
            </p>
            <p className="text-stone">{order.customer.city}</p>
          </div>
          <div>
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-stone">
              {order.fulfilment === 'pickup'
                ? L({ en: 'Store pickup', ar: 'استلام من المعرض' })
                : L({ en: 'Delivery', ar: 'توصيل' })}
            </p>
            {order.fulfilment === 'pickup' ? (
              <p className="mt-1 text-stone">
                {order.pickup?.showroom ?? '—'}
                <br />
                {order.pickup?.date}
                {order.pickup?.time ? ` · ${order.pickup.time}` : ''}
              </p>
            ) : (
              <p className="mt-1 text-stone">
                {[order.delivery?.city, order.delivery?.area].filter(Boolean).join(' · ') || L(order.zoneName)}
                <br />
                {order.delivery?.address}
              </p>
            )}
          </div>
        </div>

        <table className="mt-5 w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y border-hairline text-start text-[9.5px] uppercase tracking-[0.12em] text-stone">
              <th className="py-2 text-start font-semibold">{L({ en: 'Item', ar: 'الصنف' })}</th>
              <th className="py-2 text-center font-semibold">{L({ en: 'Qty', ar: 'الكمية' })}</th>
              <th className="py-2 text-end font-semibold">{L({ en: 'Unit', ar: 'السعر' })}</th>
              <th className="py-2 text-end font-semibold">{L({ en: 'Line total', ar: 'الإجمالي' })}</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => {
              const product = productById(line.productId);
              const size = line.options?.size;
              const unit = unitFor(line.productId);
              return (
                <tr key={line.key ?? line.productId} className="border-b border-hairline/70">
                  <td className="py-2 pe-2">
                    {product ? L(product.name) : line.productId}
                    {size && product ? ` · ${L(sizeLabels[size])}` : ''}
                    {product?.sku ? (
                      <span className="ms-1 text-[9px] text-stone" dir="ltr">
                        {product.sku}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2 text-center tabular-nums">{line.quantity}</td>
                  <td className="py-2 text-end tabular-nums">{formatSAR(unit)}</td>
                  <td className="py-2 text-end tabular-nums">{formatSAR(unit * line.quantity)}</td>
                </tr>
              );
            })}
            {(order.bundleLines ?? []).map((bundle) => (
              <tr key={`bundle-${bundle.bundleId}`} className="border-b border-hairline/70">
                <td className="py-2 pe-2">
                  {L({ en: 'Royal bundle', ar: 'الباقة الملكية' })}
                </td>
                <td className="py-2 text-center tabular-nums">{bundle.quantity}</td>
                <td className="py-2 text-end tabular-nums">—</td>
                <td className="py-2 text-end tabular-nums">—</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 ms-auto max-w-[260px] space-y-1.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-stone">{t('admin.subtotal')}</span>
            <span className="tabular-nums">{formatSAR(order.subtotal)}</span>
          </div>
          {(order.discountAmount ?? 0) > 0 && (
            <div className="flex justify-between text-emerald">
              <span>
                {t('admin.discount')}
                {order.promoCode ? ` (${order.promoCode})` : ''}
              </span>
              <span className="tabular-nums">-{formatSAR(order.discountAmount ?? 0)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-stone">{t('admin.deliveryFee')}</span>
            <span className="tabular-nums">
              {order.deliveryFee > 0 ? formatSAR(order.deliveryFee) : t('common.free')}
            </span>
          </div>
          <div className="flex justify-between border-t border-ink/20 pt-1.5 text-[13px] font-bold">
            <span>{t('admin.total')}</span>
            <span className="tabular-nums">{formatSAR(order.total)}</span>
          </div>
        </div>

        {!consistent && (
          <p className="mt-3 text-[10px] font-semibold text-terracotta">{t('admin.totalsMismatch')}</p>
        )}

        {order.customer.notes && (
          <p className="mt-4 border-t border-hairline pt-2 text-[10.5px] text-stone">
            <span className="font-semibold text-ink">{t('admin.notes')}:</span> {order.customer.notes}
          </p>
        )}

        {order.events && order.events.length > 0 && (
          <div className="mt-4 border-t border-hairline pt-2">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-stone">
              {L({ en: 'Status timeline', ar: 'مسار الحالة' })}
            </p>
            <ol className="mt-1.5 space-y-1 text-[10px] text-stone">
              {order.events.map((event, index) => (
                <li key={`${event.status}-${event.at}-${index}`} className="flex justify-between gap-3">
                  <span>{t(`admin.statuses.${event.status}`)}</span>
                  <span className="tabular-nums">
                    {formatDate(event.at)}
                    {event.by ? ` · ${event.by}` : ''}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}

        <p className="mt-5 border-t border-hairline pt-2 text-[9px] leading-relaxed text-stone">
          {L({
            en: 'Payment is collected in the showroom or on delivery. This invoice is not a tax invoice and no online payment was taken.',
            ar: 'يُحصَّل الدفع في المعرض أو عند التوصيل. هذه الفاتورة ليست فاتورة ضريبية ولم يُؤخذ أي دفع إلكتروني.',
          })}
        </p>
      </div>
    </Modal>
  );
}
