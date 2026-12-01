import { useState } from 'react';
import { Check, Clock3, MessageSquare, Phone, Save } from 'lucide-react';
import type { Inquiry, OrderStatus, StoredOrder } from '../../types';
import { useLocale } from '../../context/LocaleContext';
import { formatDate, formatSAR } from '../../lib/format';
import { productById } from '../../data/products';
import { staffReply, waLinkTo } from '../../lib/whatsapp';
import WhatsAppIcon from '../ui/WhatsAppIcon';

const INQUIRY_STATUSES: Array<Inquiry['status']> = ['new', 'contacted', 'closed'];
const ORDER_STATUSES: OrderStatus[] = ['draft', 'sent_whatsapp', 'confirmed'];

function ContactLinks({ name, phone }: { name: string; phone: string }) {
  if (!phone) {
    return <span className="text-[10.5px] text-stone">No phone number on this record.</span>;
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
        Reply on WhatsApp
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
  const { t } = useLocale();
  const [notes, setNotes] = useState(inquiry.staffNotes ?? '');
  const [saved, setSaved] = useState(false);
  const dirty = notes !== (inquiry.staffNotes ?? '');

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12.5px] font-bold text-ink">
            {inquiry.fullName || 'Unnamed inquiry'}
          </p>
          <p className="mt-0.5 text-[10.5px] text-stone">
            {inquiry.type}
            {inquiry.referenceId ? ` · ${inquiry.referenceId}` : ''} ·{' '}
            {formatDate(inquiry.createdAt)}
            {inquiry.city ? ` · ${inquiry.city}` : ''}
            {inquiry.sourcePage ? ` · from ${inquiry.sourcePage}` : ''}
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
            {saved && !dirty ? t('admin.saved') : dirty ? 'Unsaved changes' : ''}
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

interface OrderCardProps {
  order: StoredOrder;
  onStatus: (order: StoredOrder, status: OrderStatus) => void;
  onConfirm: (order: StoredOrder) => void;
}

export function OrderCard({ order, onStatus, onConfirm }: OrderCardProps) {
  const { t, L } = useLocale();
  const customer = order.customer;

  return (
    <li className="rounded-2xl border border-hairline bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[12px] font-bold text-emerald" dir="ltr">
          {order.reference}
        </p>
        <div className="flex items-center gap-2">
          <select
            value={order.status}
            onChange={(event) => onStatus(order, event.target.value as OrderStatus)}
            className="rounded-full border border-hairline bg-white px-2 py-1 text-[10px] font-semibold text-ink"
            aria-label={`${t('admin.status')} — ${order.reference}`}
          >
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`admin.statuses.${status}`)}
              </option>
            ))}
          </select>
          {order.status !== 'confirmed' && (
            <button
              type="button"
              onClick={() => onConfirm(order)}
              className="inline-flex items-center gap-1 rounded-full bg-emerald px-2.5 py-1 text-[10px] font-semibold text-ivory transition hover:bg-emerald-deep"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              {t('admin.statuses.confirmed')}
            </button>
          )}
        </div>
      </div>

      <p className="mt-1 text-[10.5px] text-stone">
        {formatDate(order.createdAt)} · {L(order.zoneName)} · {order.lines.length} {t('common.items')}
        {order.sourcePage ? ` · from ${order.sourcePage}` : ''}
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 font-semibold text-ink">
          <MessageSquare className="h-3 w-3 text-gold-ink" aria-hidden="true" />
          {customer.fullName || 'Name not captured'}
        </span>
        <ContactLinks name={customer.fullName} phone={customer.phone} />
      </div>

      <ul className="mt-2 space-y-1 border-t border-hairline pt-2 text-[11px] text-ink/80">
        {order.lines.map((line) => {
          const product = productById(line.productId);
          return (
            <li key={line.productId} className="flex justify-between gap-2">
              <span>
                {line.quantity} × {product ? L(product.name) : line.productId}
              </span>
              {product && (
                <span className="tabular-nums text-stone">
                  {formatSAR(product.price * line.quantity)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-2 flex justify-between border-t border-hairline pt-2 text-[11.5px] font-bold text-ink">
        <span>{t('admin.total')}</span>
        <span className="tabular-nums">{formatSAR(order.total)}</span>
      </p>

      <p className="mt-2 flex items-center gap-1 text-[9.5px] text-stone">
        <Clock3 className="h-3 w-3" aria-hidden="true" />
        Stock and delivery are confirmed by the desk before handover.
      </p>
    </li>
  );
}
