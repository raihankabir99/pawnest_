import { useState } from 'react';
import { AlertTriangle, Check, Clock3, MessageSquare, Phone, Save, Store, Truck } from 'lucide-react';
import type { Inquiry, OrderStatus, PaymentStatus, StoredOrder } from '../../types';
import { useLocale } from '../../context/LocaleContext';
import { formatDate, formatSAR } from '../../lib/format';
import { productById, sizeLabels } from '../../data/products';
import { staffReply, waLinkTo } from '../../lib/whatsapp';
import { canTransition, paymentStatusOf, totalsAreConsistent } from '../../lib/orderWorkflow.mjs';
import WhatsAppIcon from '../ui/WhatsAppIcon';

const INQUIRY_STATUSES: Array<Inquiry['status']> = ['new', 'contacted', 'closed'];
/** Statuses staff can pick directly. Workflow rules are enforced by the store. */
const ORDER_STATUSES: OrderStatus[] = [
  'draft',
  'sent_whatsapp',
  'confirmed',
  'packed',
  'ready_for_pickup',
  'shipped',
  'delivered',
  'cancelled',
];

function ContactLinks({ name, phone }: { name: string; phone: string }) {
  const { t } = useLocale();
  if (!phone) {
    return <span className="text-[10.5px] text-stone">{t('admin.noContact')}</span>;
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <a
        href={`tel:${phone}`}
        className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald transition hover:text-emerald-deep"
      >
        <Phone className="h-3 w-3" aria-hidden="true" />
        <span dir="ltr">{phone}</span>
      </a>
      <a
        href={waLinkTo(phone, staffReply(name))}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-full bg-[#0B6E4F] px-2.5 py-1 text-[10px] font-semibold text-ivory transition hover:bg-emerald-deep"
      >
        <WhatsAppIcon className="h-3 w-3" aria-hidden="true" />
        {t('admin.replyWhatsapp')}
      </a>
    </span>
  );
}

interface InquiryCardProps {
  inquiry: Inquiry;
  onStatus: (inquiry: Inquiry, status: Inquiry['status']) => void;
  onNotes: (inquiry: Inquiry, notes: string) => void;
}

export function InquiryCard({ inquiry, onStatus, onNotes }: InquiryCardProps) {
  const { t, L } = useLocale();
  const [notes, setNotes] = useState(inquiry.staffNotes ?? '');
  const [saved, setSaved] = useState(false);
  const dirty = notes !== (inquiry.staffNotes ?? '');

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12.5px] font-bold text-ink">
            {inquiry.fullName || t('admin.unnamed')}
          </p>
          <p className="mt-0.5 text-[10.5px] text-stone">
            {inquiry.type}
            {inquiry.referenceId ? ` · ${inquiry.referenceId}` : ''} ·{' '}
            {formatDate(inquiry.createdAt)}
            {inquiry.city ? ` · ${inquiry.city}` : ''}
            {inquiry.sourcePage ? L({ en: ` · from ${inquiry.sourcePage}`, ar: ` · من ${inquiry.sourcePage}` }) : ''}
          </p>
        </div>
        <label className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-stone">
          {t('admin.status')}
          <select
            value={inquiry.status}
            onChange={(event) => onStatus(inquiry, event.target.value as Inquiry['status'])}
            className="rounded-full border border-hairline bg-white px-2 py-1 text-[10px] font-semibold text-ink"
            aria-label={`${t('admin.status')} — ${inquiry.fullName}`}
          >
            {INQUIRY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`admin.statuses.${status}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-1.5">
        <ContactLinks name={inquiry.fullName} phone={inquiry.phone} />
      </div>
      {inquiry.email && (
        <p className="mt-1 text-[10.5px] text-stone" dir="ltr">
          {inquiry.email}
        </p>
      )}

      {inquiry.message && (
        <p className="mt-2 whitespace-pre-line text-[11.5px] leading-relaxed text-ink/80">
          {inquiry.message}
        </p>
      )}

      <div className="mt-2.5 rounded-xl bg-sand/70 p-2.5">
        <label
          htmlFor={`notes-${inquiry.id}`}
          className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-stone"
        >
          {t('admin.staffNotes')}
        </label>
        <textarea
          id={`notes-${inquiry.id}`}
          rows={2}
          value={notes}
          onChange={(event) => {
            setNotes(event.target.value);
            setSaved(false);
          }}
          placeholder={t('admin.staffNotesPlaceholder')}
          className="mt-1 w-full resize-none rounded-lg border border-hairline bg-white px-2.5 py-1.5 text-[11px] text-ink focus:border-emerald focus:outline-none"
        />
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="text-[9.5px] text-stone">
            {saved && !dirty
              ? t('admin.saved')
              : dirty
                ? L({ en: 'Unsaved changes', ar: 'تغييرات غير محفوظة' })
                : ''}
          </span>
          <button
            type="button"
            disabled={!dirty}
            onClick={() => {
              onNotes(inquiry, notes);
              setSaved(true);
            }}
            className="inline-flex items-center gap-1 rounded-full bg-emerald px-2.5 py-1 text-[10px] font-semibold text-ivory transition hover:bg-emerald-deep disabled:opacity-40"
          >
            {saved && !dirty ? (
              <Check className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Save className="h-3 w-3" aria-hidden="true" />
            )}
            {t('admin.saveNotes')}
          </button>
        </div>
      </div>
    </li>
  );
}

type StaffActionResult = { ok: boolean; reason?: string };

interface OrderCardProps {
  order: StoredOrder;
  onStatus: (order: StoredOrder, status: OrderStatus) => Promise<StaffActionResult>;
  onConfirm: (order: StoredOrder) => Promise<StaffActionResult>;
  onPayment: (order: StoredOrder, status: PaymentStatus) => Promise<StaffActionResult>;
  /** False when the desk is not unlocked for staff actions. */
  canManage: boolean;
  staffLabel?: string;
  onInvoice?: (order: StoredOrder) => void;
}

export function OrderCard({ order, onStatus, onConfirm, onPayment, canManage, staffLabel, onInvoice }: OrderCardProps) {
  const { t, L } = useLocale();
  const customer = order.customer;
  const fulfilment = order.fulfilment === 'pickup' ? 'pickup' : 'delivery';
  const payment = paymentStatusOf(order);
  const paid = payment === 'paid';
  const consistent = totalsAreConsistent(order);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);

  /** Waits for the server-backed action; a failure keeps the order as it was. */
  const run = async (action: () => Promise<StaffActionResult>) => {
    if (busy) return;
    setActionError('');
    setBusy(true);
    try {
      const result = await action();
      if (!result?.ok) {
        setActionError(
          result?.reason === 'not_allowed'
            ? L({
                en: 'This change is not allowed from the current order status.',
                ar: 'هذا التغيير غير مسموح من حالة الطلب الحالية.',
              })
            : result?.reason === 'conflict'
              ? L({
                  en: 'Another staff member changed this order first. Refresh the desk to see the latest status and payment, then try again.',
                  ar: 'قام عضو آخر من الفريق بتغيير هذا الطلب أولًا. حدّث المكتب لرؤية أحدث حالة ودفع، ثم حاول مرة أخرى.',
                })
              : result?.reason === 'timeout'
                ? L({
                    en: 'The shop system did not answer in time. The order was not changed on this device. Refresh and check before trying again.',
                    ar: 'لم يجب نظام المعرض في الوقت المحدد. لم يتغيّر الطلب على هذا الجهاز. حدّث الصفحة وتحقق قبل المحاولة مرة أخرى.',
                  })
                : L({
                    en: 'The shop system did not accept this change. The order keeps its last saved status and payment state. Try again.',
                    ar: 'لم يقبل نظام المعرض هذا التغيير. يحتفظ الطلب بآخر حالة وحالة دفع محفوظتين. حاول مرة أخرى.',
                  }),
        );
      }
    } catch {
      setActionError(
        L({
          en: 'The shop system did not accept this change. The order keeps its last saved status and payment state. Try again.',
          ar: 'لم يقبل نظام المعرض هذا التغيير. يحتفظ الطلب بآخر حالة وحالة دفع محفوظتين. حاول مرة أخرى.',
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const steps: Array<{ status: OrderStatus; label: string }> = [
    { status: 'confirmed', label: t('admin.actions.confirm') },
    { status: 'packed', label: t('admin.actions.packed') },
    ...(fulfilment === 'pickup'
      ? [{ status: 'ready_for_pickup' as OrderStatus, label: t('admin.actions.ready') }]
      : [{ status: 'shipped' as OrderStatus, label: t('admin.actions.shipped') }]),
    { status: 'delivered', label: t('admin.actions.delivered') },
  ];

  return (
    <li className="rounded-2xl border border-hairline bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[12px] font-bold text-emerald" dir="ltr">
            {order.reference}
          </p>
          <p className="mt-0.5 text-[10.5px] text-stone">
            {formatDate(order.createdAt)}
            {order.sourcePage ? L({ en: ` · from ${order.sourcePage}`, ar: ` · من ${order.sourcePage}` }) : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
              paid ? 'bg-emerald-mist text-emerald' : 'bg-gold/20 text-gold-ink'
            }`}
          >
            {t('admin.payment')}: {paid ? t('admin.paymentStatuses.paid') : t('admin.paymentStatuses.unpaid')}
          </span>
          <select
            value={order.status}
            disabled={!canManage || busy}
            onChange={(event) => {
              const next = event.target.value as OrderStatus;
              void run(() => onStatus(order, next));
            }}
            className="rounded-full border border-hairline bg-white px-2 py-1 text-[10px] font-semibold text-ink disabled:opacity-40"
            aria-label={`${t('admin.status')} — ${order.reference}`}
          >
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`admin.statuses.${status}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 font-semibold text-ink">
          <MessageSquare className="h-3 w-3 text-gold-ink" aria-hidden="true" />
          {customer.fullName || t('admin.unnamed')}
        </span>
        <ContactLinks name={customer.fullName} phone={customer.phone} />
        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-stone">
          {fulfilment === 'pickup' ? (
            <Store className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Truck className="h-3 w-3" aria-hidden="true" />
          )}
          {fulfilment === 'pickup'
            ? L({ en: 'Store pickup', ar: 'استلام من المعرض' })
            : L({ en: 'Delivery', ar: 'توصيل' })}
        </span>
      </div>

      <div className="mt-2 rounded-xl bg-sand/70 p-2.5 text-[10.5px] leading-relaxed text-stone">
        {fulfilment === 'pickup' ? (
          <>
            <p className="font-semibold text-ink">
              {L({ en: 'Pickup', ar: 'الاستلام' })}: {order.pickup?.showroom ?? '—'}
            </p>
            <p>
              {L({ en: 'Date', ar: 'التاريخ' })}: {order.pickup?.date ?? '—'}
              {order.pickup?.time ? ` · ${order.pickup.time}` : ''}
            </p>
          </>
        ) : order.delivery ? (
          <>
            <p className="font-semibold text-ink">
              {[order.delivery.city, order.delivery.area].filter(Boolean).join(' · ') || L(order.zoneName)}
            </p>
            <p>{order.delivery.address || '—'}</p>
          </>
        ) : (
          <p>{L(order.zoneName)}</p>
        )}
        {customer.notes && (
          <p className="mt-1 border-t border-hairline pt-1">
            <span className="font-semibold text-ink">{t('admin.notes')}:</span> {customer.notes}
          </p>
        )}
      </div>

      <ul className="mt-2 space-y-1 border-t border-hairline pt-2 text-[11px] text-ink/80">
        {order.lines.map((line) => {
          const product = productById(line.productId);
          const size = line.options?.size;
          return (
            <li key={line.key ?? `${line.productId}-${size ?? ''}`} className="flex justify-between gap-2">
              <span>
                {line.quantity} × {product ? L(product.name) : line.productId}
                {size ? ` · ${L(sizeLabels[size])}` : ''}
                {product ? (
                  <span className="text-stone"> · {formatSAR(product.price)}</span>
                ) : null}
              </span>
              {product && (
                <span className="shrink-0 tabular-nums text-stone">
                  {formatSAR(product.price * line.quantity)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <dl className="mt-2 space-y-1 border-t border-hairline pt-2 text-[10.5px]">
        <div className="flex justify-between">
          <dt className="text-stone">{t('admin.subtotal')}</dt>
          <dd className="tabular-nums text-ink">{formatSAR(order.subtotal)}</dd>
        </div>
        {typeof order.discountAmount === 'number' && order.discountAmount > 0 && (
          <div className="flex justify-between text-emerald">
            <dt>
              {t('admin.discount')}
              {order.promoCode ? ` (${order.promoCode})` : ''}
            </dt>
            <dd className="tabular-nums">-{formatSAR(order.discountAmount)}</dd>
          </div>
        )}
        <div className="flex justify-between">
          <dt className="text-stone">{t('admin.deliveryFee')}</dt>
          <dd className="tabular-nums text-ink">
            {order.deliveryFee > 0 ? formatSAR(order.deliveryFee) : t('common.free')}
          </dd>
        </div>
        <div className="flex justify-between border-t border-hairline pt-1 text-[11.5px] font-bold text-ink">
          <dt>{t('admin.total')}</dt>
          <dd className="tabular-nums">{formatSAR(order.total)}</dd>
        </div>
      </dl>

      {!consistent && (
        <p className="mt-1.5 inline-flex items-center gap-1 text-[9.5px] text-terracotta">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          {t('admin.totalsMismatch')}
        </p>
      )}

      {paid && (
        <p className="mt-1.5 text-[9.5px] text-emerald">
          {t('admin.paidBy')} {order.paidBy ?? '—'}
          {order.paidAt ? ` · ${formatDate(order.paidAt)}` : ''}
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-hairline pt-2.5">
        {/* Only the moves this order can take right now are offered. */}
        {steps
          .filter((step) => step.status !== order.status && canTransition(order.status, step.status))
          .map((step) => (
            <button
              key={step.status}
              type="button"
              disabled={!canManage || busy}
              onClick={() =>
                void run(() => (step.status === 'confirmed' ? onConfirm(order) : onStatus(order, step.status)))
              }
              className="rounded-full border border-hairline bg-white px-2.5 py-1 text-[10px] font-semibold text-ink transition hover:border-emerald/50 hover:text-emerald disabled:opacity-40"
            >
              {step.label}
            </button>
          ))}
        <button
          type="button"
          disabled={!canManage || busy}
          onClick={() => void run(() => onPayment(order, paid ? 'unpaid' : 'paid'))}
          className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition disabled:opacity-40 ${
            paid
              ? 'border border-hairline bg-white text-stone hover:text-ink'
              : 'bg-emerald text-ivory hover:bg-emerald-deep'
          }`}
        >
          {paid ? t('admin.actions.markUnpaid') : t('admin.actions.markPaid')}
        </button>
        {onInvoice && (
          <button
            type="button"
            onClick={() => onInvoice(order)}
            className="rounded-full border border-hairline bg-white px-2.5 py-1 text-[10px] font-semibold text-emerald transition hover:border-emerald/50 hover:bg-emerald-mist"
          >
            {L({ en: 'Invoice', ar: 'فاتورة' })}
          </button>
        )}
        {canTransition(order.status, 'cancelled') && (
          <button
            type="button"
            disabled={!canManage || busy}
            onClick={() => void run(() => onStatus(order, 'cancelled'))}
            className="rounded-full border border-terracotta/40 bg-white px-2.5 py-1 text-[10px] font-semibold text-terracotta transition hover:bg-terracotta/10 disabled:opacity-40"
          >
            {t('admin.actions.cancel')}
          </button>
        )}
      </div>

      {staffLabel && (
        <p className="mt-1.5 text-[9px] text-stone">
          {t('admin.actionsAs')} {staffLabel}
        </p>
      )}
      {actionError && (
        <p role="alert" className="mt-1.5 text-[10px] text-terracotta">
          {actionError}
        </p>
      )}

      <p className="mt-2 flex items-center gap-1 text-[9.5px] text-stone">
        <Clock3 className="h-3 w-3" aria-hidden="true" />
        {t('admin.stockNote')}
      </p>
    </li>
  );
}
