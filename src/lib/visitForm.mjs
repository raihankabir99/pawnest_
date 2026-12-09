const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function localDateYmd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidSaudiMobile(phone) {
  const digits = String(phone ?? '').replace(/[^\d+]/g, '');
  const normalized = digits.startsWith('+') ? `+${digits.replace(/\D/g, '')}` : digits;
  return /^(?:\+?9665|05)\d{8}$/.test(normalized);
}

export function validateVisitFormValues(
  values,
  { variant, selectedSlot, isSlotAvailable, now = new Date(), t },
) {
  const errors = {};

  if ((values.fullName ?? '').trim().length < 2) {
    errors.fullName = t('contact.required');
  }
  if (!isValidSaudiMobile(values.phone)) {
    errors.phone = t('contact.invalidPhone');
  }
  if (variant === 'visit' && (values.city ?? '').trim().length < 2) {
    errors.city = t('contact.required');
  }
  if ((values.email ?? '').trim() && !EMAIL_RE.test(values.email.trim())) {
    errors.email = t('footer.emailInvalid');
  }

  if (variant === 'visit') {
    if (selectedSlot) {
      if (!isSlotAvailable(new Date(selectedSlot.iso), now)) {
        errors.preferredDate = t('contact.visitSlotExpired');
      }
    } else if ((values.preferredDate ?? '').trim()) {
      const dateStr = values.preferredDate.trim();
      if (!DATE_RE.test(dateStr) || dateStr < localDateYmd(now)) {
        errors.preferredDate = t('contact.invalidDate');
      }
    }
  }

  return errors;
}

export function buildVisitSummaryText({
  inquiry,
  lang = 'en',
  visitTypeLabel,
  slotLabel,
  referenceName,
}) {
  const isAr = lang === 'ar';
  const lines = [
    inquiry.reference
      ? `${isAr ? 'المرجع' : 'Reference'}: ${inquiry.reference}`
      : '',
    `${isAr ? 'الاسم' : 'Name'}: ${inquiry.fullName}`,
    `${isAr ? 'الجوال' : 'Phone'}: ${inquiry.phone}`,
    inquiry.email ? `${isAr ? 'البريد الإلكتروني' : 'Email'}: ${inquiry.email}` : '',
    inquiry.city ? `${isAr ? 'المدينة' : 'City'}: ${inquiry.city}` : '',
    visitTypeLabel ? `${isAr ? 'نوع الزيارة' : 'Visit type'}: ${visitTypeLabel}` : '',
    referenceName ? `${isAr ? 'الاختيار' : 'Item'}: ${referenceName}` : '',
    inquiry.preferredDate
      ? `${isAr ? 'التاريخ المفضّل' : 'Preferred date'}: ${inquiry.preferredDate}`
      : '',
    slotLabel ? `${isAr ? 'الموعد المفضّل' : 'Preferred slot'}: ${slotLabel}` : '',
    inquiry.message ? `${isAr ? 'الرسالة' : 'Message'}: ${inquiry.message}` : '',
  ];

  return lines.filter(Boolean).join('\n');
}

export function formatLocalizedSlotLabel(slot, lang = 'en') {
  if (lang !== 'ar') return slot.label;
  const parsed = new Date(slot.iso);
  if (Number.isNaN(parsed.getTime())) return slot.label;
  try {
    const dayPart = parsed.toLocaleDateString('ar-SA-u-nu-latn', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const timePart = parsed.toLocaleTimeString('ar-SA-u-nu-latn', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return `${dayPart} · ${timePart}`;
  } catch {
    return slot.label;
  }
}
