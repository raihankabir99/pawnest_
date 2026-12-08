import type { ClinicSpecialtyCategory, ClinicVerificationStatus, VetClinic } from '../types';

export const CLINIC_VERIFICATION_STATUSES: ClinicVerificationStatus[];
export const CLINIC_SPECIALTY_CATEGORIES: ClinicSpecialtyCategory[];

export function normalizeClinicStatus(
  rawStatus: unknown,
  legacyVerified?: boolean,
): ClinicVerificationStatus;

export function isClinicVerificationExpired(
  clinic: Pick<VetClinic, 'reviewDueAt'> | null | undefined,
  nowMs?: number,
): boolean;

export function effectiveClinicStatus(
  clinic: Pick<VetClinic, 'verificationStatus' | 'verified' | 'reviewDueAt'> | null | undefined,
  nowMs?: number,
): ClinicVerificationStatus;

export function isClinicPubliclyVisible(clinic: VetClinic | null | undefined, nowMs?: number): boolean;

export function normalizeClinicSpecialties(
  rawSpecialties: unknown,
  rawServices?: unknown,
): ClinicSpecialtyCategory[];

export function sanitizeEvidenceReference(rawReference: unknown): string | undefined;

export function validateVerificationEvidence(
  input: {
    identitySource?: string;
    addressSource?: string;
    contactSource?: string;
    specialtySource?: string;
    evidenceReference?: string;
    reviewDueAt?: string | null;
    statusReason?: string;
    specialties?: ClinicSpecialtyCategory[];
  },
  targetStatus: ClinicVerificationStatus,
): { valid: boolean; missingFields: string[] };

export function filterPublicClinics(
  clinics: VetClinic[],
  filters?: {
    query?: string;
    city?: string;
    area?: string;
    specialty?: ClinicSpecialtyCategory | 'all';
  },
  nowMs?: number,
): VetClinic[];

export function filterAdminClinics(
  clinics: VetClinic[],
  filters?: {
    statusFilter?: ClinicVerificationStatus | 'all';
    query?: string;
  },
  nowMs?: number,
): VetClinic[];

export function buildExternalMapsSearchUrl(params?: {
  query?: string;
  city?: string;
  area?: string;
}): string;

export function evaluateClinicMutation(params: {
  existing?: VetClinic;
  input: Partial<VetClinic> & {
    name: string;
    city: string;
    address: string;
    services: string[];
    specialties: ClinicSpecialtyCategory[];
    verificationStatus: ClinicVerificationStatus;
    active: boolean;
  };
  isCloudConfigured: boolean;
  hasStaffSession: boolean;
  staffUserId?: string | null;
  staffEmail?: string | null;
  nowIso?: string;
}):
  | {
      allowed: false;
      reason: 'unauthorized' | 'invalid_evidence';
      missingFields?: string[];
    }
  | {
      allowed: true;
      record: Omit<VetClinic, 'id' | 'remoteId' | 'createdAt' | 'updatedAt' | 'cloudSynced'>;
    };
