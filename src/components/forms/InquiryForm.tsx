import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import type { Inquiry } from '../../types';
import type { ShowroomSlot } from '../../lib/showroom';
import { uuid, nextInquiryReference } from '../../lib/ids';
import { useLocale } from '../../context/LocaleContext';
import { waLink, waMessages } from '../../lib/whatsapp';
import { submitInquiry, type SubmissionTransport } from '../../lib/submissions';
import { addInquiry, updateInquiry } from '../../lib/inquiries';
import { isVisitSlotAvailable, upcomingSlots } from '../../lib/showroom';
import {
  buildVisitSummaryText,
  formatLocalizedSlotLabel,
  localDateYmd,
  validateVisitFormValues,
  type VisitFormFieldValues,
} from '../../lib/visitForm.mjs';
import { track } from '../../lib/analytics';
import WhatsAppIcon from '../ui/WhatsAppIcon';

interface Props {
  variant: 'bird' | 'visit';
  referenceId?: string;
  referenceName?: string;
  reference?: string;
}

const EMPTY: VisitFormFieldValues = {
  fullName: '',
  phone: '',
  email: '',
  city: '',
  preferredDate: '',
  visitType: 'visit',
  message: '',
};

const VISIT_TYPE_KEYS: Record<string, string> = {
  visit: 'contact.typeVisit',
  bird: 'contact.typeBird',
  habitat: 'contact.typeHabitat',
};

export default function InquiryForm({ variant, referenceId, referenceName, reference }: Props) {
  const { t, lang } = useLocale();
  const [values, setValues] = useState<VisitFormFieldValues>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof VisitFormFieldValues, string>>>({});
  const [status, setStatus] = useState<'idle' | 'sending' | 'done'>('idle');
  const [delivery, setDelivery] = useState<SubmissionTransport | null>(null);
  const [whatsappHref, setWhatsappHref] = useState<string | null>(null);
  const [submittedSummary, setSubmittedSummary] = useState<string>('');
  const [copiedState, setCopiedState] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const [inquiryRef, setInquiryRef] = useState<string>(() => reference ?? nextInquiryReference());

  // Booking slots come from the showroom hours table, so a visitor can only
  // pick a time the desk can actually honour.
  const [currentSlots, setCurrentSlots] = useState<ShowroomSlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<ShowroomSlot | null>(null);

  const refreshSlots = useCallback((): void => {
    const fresh = upcomingSlots(new Date(), 6);
    setCurrentSlots(fresh);
    setSelectedSlot((prev) => {
      if (!prev) return null;
      return isVisitSlotAvailable(new Date(prev.iso), new Date()) ? prev : null;
    });
  }, []);

  useEffect(() => {
    if (variant !== 'visit') return;
    refreshSlots();
    const timer = window.setInterval(refreshSlots, 60_000);
    return () => window.clearInterval(timer);
  }, [variant, refreshSlots]);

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
  }, [variant, refreshSlots]);

  const slots = currentSlots;

  const setField = (field: keyof VisitFormFieldValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const pickSlot = useCallback(
    (slot: ShowroomSlot) => {
      const displayLabel = formatLocalizedSlotLabel(slot, lang);
      setValues((prev) => ({ ...prev, preferredDate: slot.date }));
      setSelectedSlot(slot);
      setErrors((prev) => ({ ...prev, preferredDate: undefined }));
      track('visit_slot_pick', { slot: slot.iso, label: displayLabel });
    },
    [lang],
  );

  const clearSelectedSlot = useCallback(() => {
    setSelectedSlot(null);
    setValues((prev) => ({ ...prev, preferredDate: '' }));
    setErrors((prev) => ({ ...prev, preferredDate: undefined }));
  }, []);

  const handleManualDateChange = (nextDate: string) => {
    // Changing the date input manually clears any slot selection so an old slot
    // time from another day is never silently submitted alongside a new date.
    setSelectedSlot(null);
    setField('preferredDate', nextDate);
  };

  const validate = (): boolean => {
    const now = new Date();
    const next = validateVisitFormValues(values, {
      variant,
      selectedSlot,
      isSlotAvailable: isVisitSlotAvailable,
      now,
      t,
    });
    if (next.preferredDate && selectedSlot && !isVisitSlotAvailable(new Date(selectedSlot.iso), now)) {
      refreshSlots();
      setSelectedSlot(null);
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === 'sending') return;
    if (!validate()) return;
    setStatus('sending');

    const localizedSlot = selectedSlot ? formatLocalizedSlotLabel(selectedSlot, lang) : null;
    const visitTypeLabel =
      variant === 'visit' ? t(VISIT_TYPE_KEYS[values.visitType] ?? 'contact.typeVisit') : undefined;
    const activeReference = inquiryRef;
    const cleanMessage = values.message.trim();

    const inquiry: Inquiry = {
      id: uuid(),
      type: variant === 'bird' ? 'bird' : 'visit',
      topic: variant === 'bird' ? 'bird' : values.visitType,
      referenceId,
      reference: activeReference,
      fullName: values.fullName.trim(),
      phone: values.phone.trim(),
      email: values.email.trim() || undefined,
      city: values.city.trim() || undefined,
      preferredDate: values.preferredDate || undefined,
      message: `${variant === 'visit' ? `[${values.visitType}] ` : ''}${cleanMessage}${
        localizedSlot ? `\nPreferred slot: ${selectedSlot?.label ?? localizedSlot}` : ''
      }`.trim(),
      createdAt: new Date().toISOString(),
      status: 'new',
      sourcePage:
        typeof window === 'undefined'
          ? undefined
          : `${window.location.pathname}${window.location.search}`,
    };

    const summaryText = buildVisitSummaryText({
      inquiry: {
        ...inquiry,
        message: cleanMessage,
      },
      lang,
      visitTypeLabel,
      slotLabel: localizedSlot,
      referenceName,
    });

    // The local record is written first: a missing or failing backend can never
    // cost the desk an inquiry, and the kiosk keeps working offline.
    addInquiry(inquiry);
    setSubmittedSummary(summaryText);
    setCopiedState('idle');
    setWhatsappHref(waLink(waMessages.inquiry(summaryText, activeReference, lang)));

    const [result] = await Promise.all([
      submitInquiry(inquiry),
      new Promise((resolve) => window.setTimeout(resolve, 650)),
    ]);

    if (result.remoteId) updateInquiry(inquiry.id, { remoteId: result.remoteId });
    setDelivery(result.transport);
    setStatus('done');
    track('inquiry_submit', { variant, transport: result.transport });
  };

  const handleCopySummary = async () => {
    if (!submittedSummary) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(submittedSummary);
        setCopiedState('copied');
        return;
      }
    } catch {
      // Fall through to legacy selection or manual fallback box.
    }

    try {
      const helper = document.createElement('textarea');
      helper.value = submittedSummary;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(helper);
      if (copied) {
        setCopiedState('copied');
        return;
      }
    } catch {
      // Ignore and expose inline selectable fallback.
    }

    setCopiedState('fallback');
  };

  const reset = () => {
    setValues(EMPTY);
    setSelectedSlot(null);
    setStatus('idle');
    setDelivery(null);
    setWhatsappHref(null);
    setSubmittedSummary('');
    setCopiedState('idle');
    setErrors({});
    setInquiryRef(reference ?? nextInquiryReference());
    if (variant === 'visit') refreshSlots();
  };

  if (status === 'done') {
    const reachedBackend = delivery !== null && delivery !== 'fallback';
    return (
      <div className="rounded-2xl border border-emerald/20 bg-emerald-mist p-5 text-center sm:p-6">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald text-gold-soft">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </span>

        <h3 className="mt-3 text-[16px] font-bold text-emerald">{t('contact.successTitle')}</h3>
        <p className="mx-auto mt-1.5 max-w-md text-[12px] leading-relaxed text-stone">
          {t('contact.successBody')}
        </p>

        <div className="mx-auto mt-3 inline-flex items-center gap-2 rounded-full border border-emerald/20 bg-white px-3.5 py-1 text-[11px] font-semibold text-emerald">
          <span>{t('contact.referenceLabel')}:</span>
          <span dir="ltr" className="tabular-nums text-ink">
            {inquiryRef}
          </span>
        </div>

        <p
          className={`mx-auto mt-2.5 max-w-md text-[11.5px] leading-relaxed ${
            reachedBackend ? 'text-emerald' : 'text-terracotta'
          }`}
        >
          {reachedBackend
            ? t('contact.sentToInbox', { reference: inquiryRef })
            : t('contact.savedLocallyNote', { reference: inquiryRef })}
        </p>

        <div className="mt-4 flex flex-col items-stretch justify-center gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <a
            href={
              whatsappHref ??
              waLink(referenceName ? waMessages.bird(referenceName, { lang }) : waMessages.visit())
            }
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track('inquiry_whatsapp_click', { variant, delivery: delivery ?? 'none' })}
            className="btn-whatsapp px-5 py-2.5 text-[11.5px]"
          >
            <WhatsAppIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('contact.optionalWhatsappCta')}
          </a>

          <button
            type="button"
            onClick={handleCopySummary}
            className="btn-outline px-4 py-2.5 text-[11.5px]"
          >
            {copiedState === 'copied' ? (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            {copiedState === 'copied' ? t('contact.copiedSummary') : t('contact.copySummary')}
          </button>
        </div>

        {copiedState === 'fallback' && submittedSummary && (
          <div className="mx-auto mt-3 max-w-md text-start">
            <label htmlFor={`${variant}-copy-fallback`} className="block text-[11px] font-medium text-stone">
              {t('contact.copyFallbackLabel')}
            </label>
            <textarea
              id={`${variant}-copy-fallback`}
              readOnly
              rows={5}
              value={submittedSummary}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-1.5 w-full rounded-xl border border-hairline bg-white p-3 text-[11.5px] leading-relaxed text-ink focus:border-emerald focus:outline-none"
            />
          </div>
        )}

        <button
          type="button"
          onClick={reset}
          className="mt-4 inline-flex min-h-[34px] items-center justify-center rounded-full px-3 text-[11.5px] font-semibold text-emerald underline decoration-gold/60 underline-offset-4 transition hover:text-emerald-deep"
        >
          {t('contact.successAgain')}
        </button>
      </div>
    );
  }

  const activeSlotLabel = selectedSlot ? formatLocalizedSlotLabel(selectedSlot, lang) : null;
  const minDateValue = slots.length > 0 ? slots[0].date : localDateYmd();
  const maxDateValue = slots.length > 0 ? slots[slots.length - 1].date : undefined;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <label htmlFor={`${variant}-name`} className="field-label">
            {t('contact.name')} <span className="text-terracotta">*</span>
          </label>
          <input
            id={`${variant}-name`}
            type="text"
            autoComplete="name"
            value={values.fullName}
            onChange={(event) => setField('fullName', event.target.value)}
            placeholder={t('contact.namePlaceholder')}
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={errors.fullName ? `${variant}-name-error` : undefined}
            className="input-field"
            required
          />
          {errors.fullName && (
            <p id={`${variant}-name-error`} role="alert" className="mt-1 text-[11px] font-medium text-terracotta">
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
            autoComplete="tel"
            dir="ltr"
            value={values.phone}
            onChange={(event) => setField('phone', event.target.value)}
            placeholder={t('contact.phonePlaceholder')}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? `${variant}-phone-error` : undefined}
            className="input-field text-start"
            required
          />
          {errors.phone && (
            <p id={`${variant}-phone-error`} role="alert" className="mt-1 text-[11px] font-medium text-terracotta">
              {errors.phone}
            </p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor={`${variant}-email`} className="field-label">
          {t('contact.emailLabel')}{' '}
          <span className="font-normal normal-case tracking-normal text-stone/70">
            {t('contact.optionalTag')}
          </span>
        </label>
        <input
          id={`${variant}-email`}
          type="email"
          inputMode="email"
          autoComplete="email"
          dir="ltr"
          value={values.email}
          onChange={(event) => setField('email', event.target.value)}
          placeholder={t('contact.emailPlaceholder')}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? `${variant}-email-error` : undefined}
          className="input-field text-start"
        />
        {errors.email && (
          <p id={`${variant}-email-error`} role="alert" className="mt-1 text-[11px] font-medium text-terracotta">
            {errors.email}
          </p>
        )}
      </div>

      {variant === 'visit' && (
        <>
          <div className="rounded-2xl border border-hairline bg-sand/35 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="field-label mb-0 flex items-center gap-1.5">
                <CalendarCheck className="h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                {t('contact.nextVisits')}
              </span>
              {selectedSlot && (
                <button
                  type="button"
                  onClick={clearSelectedSlot}
                  className="inline-flex items-center gap-1 rounded-full border border-hairline bg-white px-2.5 py-1 text-[10.5px] font-medium text-stone transition hover:border-terracotta/50 hover:text-terracotta"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  {t('contact.clearSlot')}
                </button>
              )}
            </div>

            {slots.length > 0 ? (
              <div
                role="group"
                aria-label={t('contact.nextVisits')}
                className="mt-2.5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
              >
                {slots.map((slot) => {
                  const isSelected = selectedSlot?.iso === slot.iso;
                  const displayLabel = formatLocalizedSlotLabel(slot, lang);
                  return (
                    <button
                      key={slot.iso}
                      type="button"
                      onClick={() => pickSlot(slot)}
                      aria-pressed={isSelected}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-center text-[11px] font-medium leading-tight transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:rounded-full sm:px-3.5 ${
                        isSelected
                          ? 'border-emerald bg-emerald text-ivory ring-2 ring-gold/60'
                          : 'border-hairline bg-white text-emerald hover:border-emerald/55 hover:bg-ivory'
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3 shrink-0 text-gold-soft" aria-hidden="true" />}
                      <span className="tabular-nums">{displayLabel}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 text-[11px] leading-relaxed text-stone">{t('contact.noSlotsNow')}</p>
            )}

            {activeSlotLabel && (
              <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-emerald">
                <span>{t('contact.selectedSlotNote')}:</span>
                <span className="tabular-nums text-ink">{activeSlotLabel}</span>
              </p>
            )}

            <p className="mt-2 text-[10.5px] leading-relaxed text-stone">
              {t('contact.visitSlotsHint')}
            </p>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="visit-city" className="field-label">
                {t('contact.city')} <span className="text-terracotta">*</span>
              </label>
              <input
                id="visit-city"
                type="text"
                autoComplete="address-level2"
                value={values.city}
                onChange={(event) => setField('city', event.target.value)}
                placeholder={t('contact.cityPlaceholder')}
                aria-invalid={Boolean(errors.city)}
                aria-describedby={errors.city ? 'visit-city-error' : undefined}
                className="input-field"
                required
              />
              {errors.city && (
                <p id="visit-city-error" role="alert" className="mt-1 text-[11px] font-medium text-terracotta">
                  {errors.city}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="visit-date" className="field-label">
                {t('contact.date')}
              </label>
              <input
                id="visit-date"
                type="date"
                min={minDateValue}
                max={maxDateValue}
                value={values.preferredDate}
                onChange={(event) => handleManualDateChange(event.target.value)}
                aria-invalid={Boolean(errors.preferredDate)}
                aria-describedby={errors.preferredDate ? 'visit-date-error' : undefined}
                className="input-field min-h-[46px]"
              />
              {errors.preferredDate && (
                <p id="visit-date-error" role="alert" className="mt-1 text-[11px] font-medium text-terracotta">
                  {errors.preferredDate}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="visit-type" className="field-label">
              {t('contact.type')}
            </label>
            <div className="relative">
              <select
                id="visit-type"
                value={values.visitType}
                onChange={(event) => setField('visitType', event.target.value)}
                className="input-field appearance-none pe-10 font-medium text-ink"
              >
                <option value="visit">{t('contact.typeVisit')}</option>
                <option value="bird">{t('contact.typeBird')}</option>
                <option value="habitat">{t('contact.typeHabitat')}</option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute end-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gold-ink"
                aria-hidden="true"
              />
            </div>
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

      <p className="text-center text-[10.5px] leading-relaxed text-stone">{t('contact.privacyNote')}</p>
    </form>
  );
}
