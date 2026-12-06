import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarCheck, CheckCircle2, Loader2, Send } from 'lucide-react';
import type { Inquiry } from '../../types';
import type { ShowroomSlot } from '../../lib/showroom';
import { uuid, nextInquiryReference } from '../../lib/ids';
import { useLocale } from '../../context/LocaleContext';
import { waLink, waMessages } from '../../lib/whatsapp';
import { isValidSaudiPhone, submitInquiry, type SubmissionTransport } from '../../lib/submissions';
import { addInquiry, updateInquiry } from '../../lib/inquiries';
import { isVisitSlotAvailable, upcomingSlots } from '../../lib/showroom';
import { track } from '../../lib/analytics';
import WhatsAppIcon from '../ui/WhatsAppIcon';

interface Props {
  variant: 'bird' | 'visit';
  referenceId?: string;
  referenceName?: string;
  reference?: string;
}

interface FormValues {
  fullName: string;
  phone: string;
  email: string;
  city: string;
  preferredDate: string;
  visitType: string;
  message: string;
}

const EMPTY: FormValues = {
  fullName: '',
  phone: '',
  email: '',
  city: '',
  preferredDate: '',
  visitType: 'visit',
  message: '',
};

export default function InquiryForm({ variant, referenceId, referenceName, reference }: Props) {
  const { t } = useLocale();
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [status, setStatus] = useState<'idle' | 'sending' | 'done'>('idle');
  const [delivery, setDelivery] = useState<SubmissionTransport | null>(null);
  const [whatsappHref, setWhatsappHref] = useState<string | null>(null);
  const [slotLabel, setSlotLabel] = useState<string | null>(null);
  const inquiryReference = useRef<string>(reference ?? nextInquiryReference());

  // Booking slots come from the showroom hours table, so a visitor can only
  // pick a time the desk can actually honour.
  const [currentSlots, setCurrentSlots] = useState<ShowroomSlot[]>([]);

function refreshSlots(): void {
  setCurrentSlots(upcomingSlots(new Date(), 6));
}

useEffect(() => {
  if (variant !== 'visit') return;
  refreshSlots();
  const timer = window.setInterval(refreshSlots, 60_000);
  return () => window.clearInterval(timer);
}, [variant]);

useEffect(() => {
  if (variant !== 'visit') return;
  const onVisibility = () => {
    if (document.visibilityState === 'visible') refreshSlots();
  };
  const onFocus = () => {
    if (document.visibilityState === 'visible') refreshSlots();
  };
  window.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);
  return () => {
    window.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onFocus);
  };
}, [variant]);

const slots = currentSlots;

  const setField = (field: keyof FormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const selectedSlot = useRef<ShowroomSlot | null>(null);

const pickSlot = useCallback((slot: ShowroomSlot) => {
  setValues((prev) => ({ ...prev, preferredDate: slot.date }));
  setSlotLabel(slot.label);
  selectedSlot.current = slot;
  setErrors((prev) => ({ ...prev, preferredDate: undefined }));
  track('visit_slot_pick', { slot: slot.iso, label: slot.label });
}, []);

  const validate = (): boolean => {
    const next: Partial<Record<keyof FormValues, string>> = {};
    if (values.fullName.trim().length < 2) next.fullName = t('contact.required');
    if (!isValidSaudiPhone(values.phone)) next.phone = t('contact.invalidPhone');
    if (variant === 'visit' && values.city.trim().length < 2) next.city = t('contact.required');
    if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim())) {
      next.email = 'Enter a valid email address';
    }
    if (variant === 'visit' && values.preferredDate && slots.length > 0) {
      const selected = selectedSlot.current;
      if (!selected) {
        next.preferredDate = t('contact.visitSlotRequired');
      } else if (!isVisitSlotAvailable(new Date(selected.iso), new Date())) {
        next.preferredDate = t('contact.visitSlotExpired');
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const inquirySummary = (inquiry: Inquiry): string =>
    [
      `Name: ${inquiry.fullName}`,
      `Phone: ${inquiry.phone}`,
      inquiry.email ? `Email: ${inquiry.email}` : '',
      inquiry.city ? `City: ${inquiry.city}` : '',
      referenceName ? `Item: ${referenceName}` : '',
      inquiry.preferredDate ? `Preferred date: ${inquiry.preferredDate}` : '',
      slotLabel ? `Preferred slot: ${slotLabel}` : '',
      inquiry.message ? `Message: ${inquiry.message}` : '',
    ]
      .filter(Boolean)
      .join('\n');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;
    setStatus('sending');

    const inquiry: Inquiry = {
      id: uuid(),
      type: variant === 'bird' ? 'bird' : 'visit',
      topic: variant === 'bird' ? 'bird' : values.visitType,
      referenceId,
      reference: inquiryReference.current,
      fullName: values.fullName.trim(),
      phone: values.phone.trim(),
      email: values.email.trim() || undefined,
      city: values.city.trim() || undefined,
      preferredDate: values.preferredDate || undefined,
      message: `[${values.visitType}] ${values.message.trim()}${
        slotLabel ? `\nPreferred slot: ${slotLabel}` : ''
      }`.trim(),
      createdAt: new Date().toISOString(),
      status: 'new',
      sourcePage:
        typeof window === 'undefined'
          ? undefined
          : `${window.location.pathname}${window.location.search}`,
    };

    // The local record is written first: a missing or failing backend can never
    // cost the desk an inquiry, and the kiosk keeps working offline.
    addInquiry(inquiry);
    setWhatsappHref(waLink(waMessages.inquiry(inquirySummary(inquiry), inquiryReference.current)));
    const [result] = await Promise.all([
      submitInquiry(inquiry),
      new Promise((resolve) => window.setTimeout(resolve, 700)),
    ]);

    if (result.remoteId) updateInquiry(inquiry.id, { remoteId: result.remoteId });
    setDelivery(result.transport);
    setStatus('done');
    track('inquiry_submit', { variant, transport: result.transport });
  };

  const reset = () => {
    setValues(EMPTY);
    setSlotLabel(null);
    setStatus('idle');
    setDelivery(null);
    setWhatsappHref(null);
    setErrors({});
  };

  if (status === 'done') {
    return (
      <div className="rounded-2xl border border-emerald/20 bg-emerald-mist p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald text-gold-soft">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </span>
        <h3 className="mt-3 text-[15px] font-bold text-emerald">{t('contact.successTitle')}</h3>
        <p className="mx-auto mt-1.5 max-w-sm text-[12px] leading-relaxed text-stone">{t('contact.successBody')}</p>
        {delivery !== 'fallback' && (
          <p className="mx-auto mt-2 max-w-sm text-[11px] leading-relaxed text-emerald">
            Saved to the shared inbox as ${inquiryReference.current} — the desk can already see it.
          </p>
        )}
        {delivery === 'fallback' && (
          <p className="mx-auto mt-2 max-w-sm text-[11px] leading-relaxed text-terracotta">
            This inquiry is saved on this device. Send it on WhatsApp now so the desk receives it
            today — your message is already written for you.
          </p>
        )}
        <div className="mt-4 flex flex-col items-center justify-center gap-2 sm:flex-row">
          <a
            href={
              whatsappHref ??
              waLink(
                referenceName
                  ? waMessages.bird(referenceName)
                  : waMessages.visit(),
              )
            }
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track('inquiry_whatsapp_click', { variant, delivery: delivery ?? 'none' })}
            className="btn-whatsapp px-5 py-2.5 text-[11.5px]"
          >
            <WhatsAppIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {t('contact.quickWhatsapp')}
          </a>
          <button type="button" onClick={reset} className="text-[11px] font-semibold text-emerald underline decoration-gold/50 underline-offset-4">
            {t('contact.successAgain')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <label htmlFor={`${variant}-name`} className="field-label">
            {t('contact.name')} <span className="text-terracotta">*</span>
          </label>
          <input
            id={`${variant}-name`}
            type="text"
            value={values.fullName}
            onChange={(event) => setField('fullName', event.target.value)}
            placeholder={t('contact.namePlaceholder')}
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={errors.fullName ? `${variant}-name-error` : undefined}
            className="input-field"
            required
          />
          {errors.fullName && (
            <p id={`${variant}-name-error`} className="mt-1 text-[10.5px] text-terracotta">
              {errors.fullName}
            </p>
          )}
        </div>

        <div>
          <label htmlFor={`${variant}-phone`} className="field-label">
            {t('contact.phone')} <span className="text-terracotta">*</span>
          </label>
          <input
            id={`${variant}-phone`}
            type="tel"
            inputMode="tel"
            dir="ltr"
            value={values.phone}
            onChange={(event) => setField('phone', event.target.value)}
            placeholder={t('contact.phonePlaceholder')}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? `${variant}-phone-error` : undefined}
            className="input-field"
            required
          />
          {errors.phone && (
            <p id={`${variant}-phone-error`} className="mt-1 text-[10.5px] text-terracotta">
              {errors.phone}
            </p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor={`${variant}-email`} className="field-label">
          Email <span className="text-stone/60">(optional)</span>
        </label>
        <input
          id={`${variant}-email`}
          type="email"
          inputMode="email"
          dir="ltr"
          value={values.email}
          onChange={(event) => setField('email', event.target.value)}
          placeholder="you@example.com"
          aria-invalid={Boolean(errors.email)}
          className="input-field"
        />
        {errors.email && <p className="mt-1 text-[10.5px] text-terracotta">{errors.email}</p>}
      </div>

      {variant === 'visit' && (
        <>
          <div>
            <span className="field-label flex items-center gap-1.5">
              <CalendarCheck className="h-3 w-3 text-gold-ink" aria-hidden="true" />
              Next available visits
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {slots.map((slot) => {
                const selected = selectedSlot.current?.iso === slot.iso;
                return (
                  <button
                    key={slot.iso}
                    type="button"
                    onClick={() => pickSlot(slot)}
                    aria-pressed={selected}
                    className={`rounded-full border px-2.5 py-1.5 text-[10.5px] font-medium transition ${
                      selected
                        ? 'border-emerald bg-emerald text-ivory'
                        : 'border-hairline bg-white text-emerald hover:border-emerald'
                    }`}
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-stone">
              Slots follow the showroom's opening hours and are confirmed by the desk — nothing is
              reserved until they reply.
            </p>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="visit-city" className="field-label">
                {t('contact.city')}
              </label>
              <input
                id="visit-city"
                type="text"
                value={values.city}
                onChange={(event) => setField('city', event.target.value)}
                placeholder={t('contact.cityPlaceholder')}
                aria-invalid={Boolean(errors.city)}
                className="input-field"
              />
              {errors.city && <p className="mt-1 text-[10.5px] text-terracotta">{errors.city}</p>}
            </div>
            <div>
              <label htmlFor="visit-date" className="field-label">
                {t('contact.date')}
              </label>
              {slots.length > 0 && (
                <input
                  id="visit-date"
                  type="date"
                  min={slots[0].minDate}
                  max={slots[slots.length - 1].maxDate}
                  value={values.preferredDate}
                  onChange={(event) => {
                    setField('preferredDate', event.target.value);
                    setSlotLabel(null);
                    if (slots[0].iso !== selectedSlot.current?.iso) {
                      selectedSlot.current = null;
                    }
                  }}
                  className="input-field"
                />
              )}
              {slots.length === 0 && (
                <input
                  id="visit-date"
                  type="date"
                  value={values.preferredDate}
                  onChange={(event) => {
                    setField('preferredDate', event.target.value);
                    setSlotLabel(null);
                    if (selectedSlot.current) selectedSlot.current = null;
                  }}
                  className="input-field"
                />
              )}
            </div>
          </div>

          <div>
            <label htmlFor="visit-type" className="field-label">
              {t('contact.type')}
            </label>
            <select
              id="visit-type"
              value={values.visitType}
              onChange={(event) => setField('visitType', event.target.value)}
              className="input-field"
            >
              <option value="visit">{t('contact.typeVisit')}</option>
              <option value="bird">{t('contact.typeBird')}</option>
              <option value="habitat">{t('contact.typeHabitat')}</option>
            </select>
          </div>
        </>
      )}

      <div>
        <label htmlFor={`${variant}-message`} className="field-label">
          {t('contact.message')}
        </label>
        <textarea
          id={`${variant}-message`}
          rows={4}
          value={values.message}
          onChange={(event) => setField('message', event.target.value)}
          placeholder={t('contact.messagePlaceholder')}
          className="input-field resize-none"
        />
      </div>

      <button type="submit" disabled={status === 'sending'} className="btn-primary w-full">
        {status === 'sending' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('contact.sending')}
          </>
        ) : (
          <>
            <Send className="h-4 w-4" aria-hidden="true" />
            {t('contact.submit')}
          </>
        )}
      </button>

      <p className="text-center text-[10px] leading-relaxed text-stone">{t('contact.privacyNote')}</p>
    </form>
  );
}
