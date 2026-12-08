import { sanitizeMapsUrl } from './promotions.mjs';

export const CLINIC_VERIFICATION_STATUSES = [
  'pending',
  'under_review',
  'verified',
  'rejected',
  'expired',
  'suspended',
];

export const CLINIC_SPECIALTY_CATEGORIES = [
  'avian',
  'aquatic',
  'tortoise_exotic',
  'general',
];

const STATUS_SET = new Set(CLINIC_VERIFICATION_STATUSES);
const SPECIALTY_SET = new Set(CLINIC_SPECIALTY_CATEGORIES);

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizeClinicStatus(rawStatus, legacyVerified = false) {
  if (typeof rawStatus === 'string' && STATUS_SET.has(rawStatus)) {
    return rawStatus;
  }
  return legacyVerified === true ? 'verified' : 'pending';
}

export function isClinicVerificationExpired(clinic, nowMs = Date.now()) {
  if (!clinic || !clinic.reviewDueAt) return false;
  const dueMs = Date.parse(String(clinic.reviewDueAt));
  if (!Number.isFinite(dueMs)) return false;
  return nowMs > dueMs;
}

export function effectiveClinicStatus(clinic, nowMs = Date.now()) {
  if (!clinic) return 'pending';
  const normalized = normalizeClinicStatus(clinic.verificationStatus, clinic.verified);
  if (normalized === 'verified') {
    if (!clinic.verified) return 'pending';
    if (isClinicVerificationExpired(clinic, nowMs)) return 'expired';
    return 'verified';
  }
  return normalized;
}

/**
 * Public /clinics listings MUST satisfy ALL of:
 * - active === true
 * - verified === true
 * - verificationStatus === 'verified'
 * - not past reviewDueAt
 */
export function isClinicPubliclyVisible(clinic, nowMs = Date.now()) {
  if (!clinic) return false;
  if (clinic.active !== true || clinic.verified !== true) return false;
  return effectiveClinicStatus(clinic, nowMs) === 'verified';
}

export function normalizeClinicSpecialties(rawSpecialties, rawServices = []) {
  const result = [];
  if (Array.isArray(rawSpecialties)) {
    for (const item of rawSpecialties) {
      if (typeof item === 'string' && SPECIALTY_SET.has(item) && !result.includes(item)) {
        result.push(item);
      }
    }
  }
  if (result.length > 0 || !Array.isArray(rawServices)) {
    return result;
  }
  const joined = rawServices.filter((s) => typeof s === 'string').join(' ').toLowerCase();
  if (/\b(avian|bird|parrot|parrots|macaw|cockatoo|طيور|ببغاء)\b/.test(joined)) {
    result.push('avian');
  }
  if (/\b(aquatic|fish|marine|reef|koi|أسماك|مائية)\b/.test(joined)) {
    result.push('aquatic');
  }
  if (/\b(tortoise|reptile|exotic|turtle|سلاحف|زواحف|غريبة)\b/.test(joined)) {
    result.push('tortoise_exotic');
  }
  if (/\b(general|veterinary|wellness|clinic|بيطرية|عامة)\b/.test(joined)) {
    result.push('general');
  }
  return result;
}

export function sanitizeEvidenceReference(rawReference) {
  const trimmed = cleanText(rawReference);
  if (!trimmed) return undefined;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return undefined;
  if (/^https?:\/\//i.test(trimmed)) {
    return sanitizeMapsUrl(trimmed);
  }
  return trimmed;
}

export function validateVerificationEvidence(input, targetStatus) {
  const status = normalizeClinicStatus(targetStatus, false);
  const errors = [];

  if (status === 'verified') {
    if (cleanText(input.identitySource).length < 3) {
      errors.push('identitySource');
    }
    if (cleanText(input.addressSource).length < 3) {
      errors.push('addressSource');
    }
    if (cleanText(input.contactSource).length < 3) {
      errors.push('contactSource');
    }
    if (cleanText(input.specialtySource).length < 3) {
      errors.push('specialtySource');
    }
    const safeEvidence = sanitizeEvidenceReference(input.evidenceReference);
    if (!safeEvidence || safeEvidence.length < 3) {
      errors.push('evidenceReference');
    }
    const dueMs = input.reviewDueAt ? Date.parse(String(input.reviewDueAt)) : Number.NaN;
    if (!Number.isFinite(dueMs) || dueMs <= Date.now()) {
      errors.push('reviewDueAt');
    }
    if (!Array.isArray(input.specialties) || input.specialties.length === 0) {
      errors.push('specialties');
    }
  }

  if (status === 'rejected' || status === 'suspended') {
    if (cleanText(input.statusReason).length < 5) {
      errors.push('statusReason');
    }
  }

  return {
    valid: errors.length === 0,
    missingFields: errors,
  };
}

export function filterPublicClinics(clinics, filters = {}, nowMs = Date.now()) {
  const query = cleanText(filters.query).toLowerCase();
  const city = cleanText(filters.city) || 'all';
  const area = cleanText(filters.area) || 'all';
  const specialty = cleanText(filters.specialty) || 'all';

  return (Array.isArray(clinics) ? clinics : []).filter((clinic) => {
    if (!isClinicPubliclyVisible(clinic, nowMs)) return false;
    if (city !== 'all' && clinic.city !== city) return false;
    if (area !== 'all' && cleanText(clinic.area) !== area) return false;
    if (specialty !== 'all') {
      const specs = Array.isArray(clinic.specialties) ? clinic.specialties : [];
      if (!specs.includes(specialty)) return false;
    }
    if (query) {
      const haystack = [
        clinic.name,
        clinic.city,
        clinic.area ?? '',
        clinic.address,
        clinic.description ?? '',
        ...(Array.isArray(clinic.services) ? clinic.services : []),
        ...(Array.isArray(clinic.specialties) ? clinic.specialties : []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function filterAdminClinics(clinics, filters = {}, nowMs = Date.now()) {
  const statusFilter = cleanText(filters.statusFilter) || 'all';
  const query = cleanText(filters.query).toLowerCase();

  return (Array.isArray(clinics) ? clinics : []).filter((clinic) => {
    const status = effectiveClinicStatus(clinic, nowMs);
    if (statusFilter !== 'all' && status !== statusFilter) return false;
    if (query) {
      const haystack = [
        clinic.name,
        clinic.city,
        clinic.area ?? '',
        clinic.address,
        clinic.phone ?? '',
        clinic.statusReason ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function buildExternalMapsSearchUrl({ query = '', city = '', area = '' } = {}) {
  const parts = ['veterinary clinic', cleanText(query), cleanText(area), cleanText(city), 'Saudi Arabia']
    .filter(Boolean)
    .join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts)}`;
}

/**
 * Enforces staff-only authorization and lifecycle invariants before persisting
 * any clinic mutation. Local demo sessions cannot approve, publish, reject,
 * suspend, or renew cloud clinics.
 */
export function evaluateClinicMutation({
  existing,
  input,
  isCloudConfigured,
  hasStaffSession,
  staffUserId = null,
  staffEmail = null,
  nowIso = new Date().toISOString(),
}) {
  const targetStatus = normalizeClinicStatus(
    input.verificationStatus,
    existing ? existing.verified : false,
  );
  const privilegedStatus =
    targetStatus === 'verified' ||
    targetStatus === 'rejected' ||
    targetStatus === 'suspended' ||
    targetStatus === 'expired';
  const requestsPublish = Boolean(input.active);

  if (!hasStaffSession && (isCloudConfigured || privilegedStatus || requestsPublish)) {
    return {
      allowed: false,
      reason: 'unauthorized',
    };
  }

  const evidenceCheck = validateVerificationEvidence(input, targetStatus);
  if (!evidenceCheck.valid) {
    return {
      allowed: false,
      reason: 'invalid_evidence',
      missingFields: evidenceCheck.missingFields,
    };
  }

  const isVerified = targetStatus === 'verified';
  const nextActive = isVerified ? Boolean(input.active) : false;

  return {
    allowed: true,
    record: {
      name: cleanText(input.name),
      city: cleanText(input.city),
      area: cleanText(input.area) || undefined,
      address: cleanText(input.address),
      phone: cleanText(input.phone) || undefined,
      mapsUrl: sanitizeMapsUrl(input.mapsUrl),
      openingHours: cleanText(input.openingHours) || undefined,
      specialties: normalizeClinicSpecialties(input.specialties, input.services),
      services: Array.isArray(input.services)
        ? input.services.map((s) => cleanText(s)).filter(Boolean)
        : [],
      description: cleanText(input.description) || undefined,
      verificationStatus: targetStatus,
      verified: isVerified,
      verifiedAt: isVerified ? existing?.verifiedAt || nowIso : null,
      verifiedBy: isVerified ? existing?.verifiedBy || staffUserId : null,
      verifiedByLabel: isVerified ? existing?.verifiedByLabel || staffEmail : null,
      identitySource: cleanText(input.identitySource) || undefined,
      addressSource: cleanText(input.addressSource) || undefined,
      contactSource: cleanText(input.contactSource) || undefined,
      specialtySource: cleanText(input.specialtySource) || undefined,
      evidenceReference: sanitizeEvidenceReference(input.evidenceReference),
      reviewDueAt: cleanText(input.reviewDueAt) || null,
      statusReason: cleanText(input.statusReason) || undefined,
      active: nextActive,
    },
  };
}
