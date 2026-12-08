import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildExternalMapsSearchUrl,
  effectiveClinicStatus,
  evaluateClinicMutation,
  filterAdminClinics,
  filterPublicClinics,
  isClinicPubliclyVisible,
  normalizeClinicSpecialties,
  sanitizeEvidenceReference,
  validateVerificationEvidence,
} from './clinicRules.mjs';

const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const FUTURE_DUE = '2027-06-01T23:59:59.000Z';
const PAST_DUE = '2026-01-01T00:00:00.000Z';

function makeClinic(overrides = {}) {
  return {
    id: 'clinic-1',
    name: 'Test Veterinary Center',
    city: 'Al Hofuf',
    area: 'Al Mazrouyah',
    address: 'King Abdullah Rd, Al Hofuf',
    phone: '+966130000000',
    mapsUrl: 'https://maps.google.com/?q=Al+Hofuf',
    specialties: ['avian'],
    services: ['Avian exam'],
    verificationStatus: 'verified',
    verified: true,
    verifiedAt: '2026-12-01T10:00:00.000Z',
    identitySource: 'MEWA Registry #104',
    addressSource: 'On-site check',
    contactSource: 'Reception call verified',
    specialtySource: 'Confirmed avian practitioner',
    evidenceReference: 'https://example.com/audit/104',
    reviewDueAt: FUTURE_DUE,
    active: true,
    ...overrides,
  };
}

test('isClinicPubliclyVisible requires active === true AND verified === true AND verificationStatus === verified AND not expired', () => {
  assert.equal(isClinicPubliclyVisible(makeClinic(), NOW), true);

  // Any single condition failing MUST hide the clinic from public view.
  assert.equal(isClinicPubliclyVisible(makeClinic({ active: false }), NOW), false);
  assert.equal(isClinicPubliclyVisible(makeClinic({ verified: false }), NOW), false);
  assert.equal(isClinicPubliclyVisible(makeClinic({ verificationStatus: 'pending' }), NOW), false);
  assert.equal(isClinicPubliclyVisible(makeClinic({ verificationStatus: 'under_review' }), NOW), false);
  assert.equal(isClinicPubliclyVisible(makeClinic({ verificationStatus: 'rejected' }), NOW), false);
  assert.equal(isClinicPubliclyVisible(makeClinic({ verificationStatus: 'suspended' }), NOW), false);
  assert.equal(isClinicPubliclyVisible(makeClinic({ verificationStatus: 'expired' }), NOW), false);
  assert.equal(isClinicPubliclyVisible(makeClinic({ reviewDueAt: PAST_DUE }), NOW), false);

  assert.equal(effectiveClinicStatus(makeClinic({ reviewDueAt: PAST_DUE }), NOW), 'expired');
});

test('filterPublicClinics filters strictly verified clinics by search, city, area, and specialty', () => {
  const sampleClinics = [
    makeClinic({
      id: 'c-avian',
      name: 'Oasis Avian Care',
      city: 'Al Hofuf',
      area: 'Al Mazrouyah',
      specialties: ['avian', 'general'],
      services: ['Parrot checkup', 'Beak trim'],
    }),
    makeClinic({
      id: 'c-aqua',
      name: 'Eastern Marine Vet',
      city: 'Dammam',
      area: 'Al Shati',
      specialties: ['aquatic', 'tortoise_exotic'],
      services: ['Koi parasite screen', 'Tortoise shell care'],
    }),
    makeClinic({
      id: 'c-hidden-pending',
      name: 'Unverified Draft Clinic',
      city: 'Al Hofuf',
      area: 'Al Mazrouyah',
      specialties: ['avian'],
      verificationStatus: 'pending',
      verified: false,
      active: false,
    }),
    makeClinic({
      id: 'c-hidden-expired',
      name: 'Expired Clinic',
      city: 'Dammam',
      area: 'Al Shati',
      reviewDueAt: PAST_DUE,
    }),
  ];

  const allPublic = filterPublicClinics(sampleClinics, {}, NOW);
  assert.deepEqual(
    allPublic.map((c) => c.id),
    ['c-avian', 'c-aqua'],
  );

  assert.deepEqual(
    filterPublicClinics(sampleClinics, { city: 'Al Hofuf', area: 'Al Mazrouyah' }, NOW).map((c) => c.id),
    ['c-avian'],
  );

  assert.deepEqual(
    filterPublicClinics(sampleClinics, { specialty: 'tortoise_exotic' }, NOW).map((c) => c.id),
    ['c-aqua'],
  );

  assert.deepEqual(
    filterPublicClinics(sampleClinics, { query: 'koi' }, NOW).map((c) => c.id),
    ['c-aqua'],
  );

  // Even direct query for an unverified clinic MUST return empty
  assert.deepEqual(filterPublicClinics(sampleClinics, { query: 'Unverified Draft' }, NOW), []);
});

test('filterAdminClinics filters accurately by effective lifecycle status including expired clinics', () => {
  const list = [
    makeClinic({ id: 'a', verificationStatus: 'pending', verified: false, active: false }),
    makeClinic({ id: 'b', verificationStatus: 'verified', reviewDueAt: PAST_DUE }),
    makeClinic({ id: 'c', verificationStatus: 'verified', reviewDueAt: FUTURE_DUE }),
  ];

  assert.deepEqual(
    filterAdminClinics(list, { statusFilter: 'expired' }, NOW).map((c) => c.id),
    ['b'],
  );
  assert.deepEqual(
    filterAdminClinics(list, { statusFilter: 'verified' }, NOW).map((c) => c.id),
    ['c'],
  );
});

test('validateVerificationEvidence & sanitizeEvidenceReference block incomplete evidence and unsafe schemes', () => {
  assert.equal(sanitizeEvidenceReference('javascript:alert(1)'), undefined);
  assert.equal(sanitizeEvidenceReference('data:text/html,x'), undefined);
  assert.equal(sanitizeEvidenceReference('https://mewa.gov.sa/clinic/104'), 'https://mewa.gov.sa/clinic/104');
  assert.equal(sanitizeEvidenceReference('MEWA-AUDIT-2026-09'), 'MEWA-AUDIT-2026-09');

  const incomplete = validateVerificationEvidence(
    {
      identitySource: 'OK', // too short (<3)
      addressSource: '',
      contactSource: 'Phone ok',
      specialtySource: '',
      evidenceReference: 'javascript:alert(1)',
      reviewDueAt: null,
      specialties: [],
    },
    'verified',
  );
  assert.equal(incomplete.valid, false);
  assert.ok(incomplete.missingFields.includes('identitySource'));
  assert.ok(incomplete.missingFields.includes('addressSource'));
  assert.ok(incomplete.missingFields.includes('specialtySource'));
  assert.ok(incomplete.missingFields.includes('evidenceReference'));
  assert.ok(incomplete.missingFields.includes('reviewDueAt'));
  assert.ok(incomplete.missingFields.includes('specialties'));

  const validVerified = validateVerificationEvidence(
    {
      identitySource: 'MEWA license #104',
      addressSource: 'Street signboard check',
      contactSource: 'Phone answered 2026-12-08',
      specialtySource: 'Confirmed avian vet',
      evidenceReference: 'AUDIT-104',
      reviewDueAt: '2028-01-01T00:00:00.000Z',
      specialties: ['avian'],
    },
    'verified',
  );
  assert.equal(validVerified.valid, true);

  const missingRejectReason = validateVerificationEvidence({ statusReason: 'no' }, 'rejected');
  assert.equal(missingRejectReason.valid, false);
  assert.deepEqual(missingRejectReason.missingFields, ['statusReason']);
});

test('evaluateClinicMutation separates local demo access from authorized staff verification and cloud writes', () => {
  const baseInput = {
    name: 'Clinic Alpha',
    city: 'Al Hofuf',
    address: 'Al Mazrouyah',
    specialties: ['avian'],
    services: ['Avian exam'],
    identitySource: 'MEWA #104',
    addressSource: 'Maps & Signboard',
    contactSource: 'Phone check',
    specialtySource: 'Avian clinician confirmed',
    evidenceReference: 'https://example.com/audit',
    reviewDueAt: '2028-01-01T00:00:00.000Z',
  };

  // 1. Local demo session cannot approve/publish even offline
  const localApproveBlocked = evaluateClinicMutation({
    input: { ...baseInput, verificationStatus: 'verified', active: true },
    isCloudConfigured: false,
    hasStaffSession: false,
  });
  assert.equal(localApproveBlocked.allowed, false);
  assert.equal(localApproveBlocked.reason, 'unauthorized');

  // 2. Local demo session CANNOT mutate any clinic record when Supabase is configured (blocks cloud tampering)
  const localWhenCloudActiveBlocked = evaluateClinicMutation({
    input: { ...baseInput, verificationStatus: 'pending', active: false },
    isCloudConfigured: true,
    hasStaffSession: false,
  });
  assert.equal(localWhenCloudActiveBlocked.allowed, false);
  assert.equal(localWhenCloudActiveBlocked.reason, 'unauthorized');

  // 3. Offline local preview allows creating unpublished pending draft only
  const localPendingDraft = evaluateClinicMutation({
    input: { ...baseInput, verificationStatus: 'pending', active: false },
    isCloudConfigured: false,
    hasStaffSession: false,
  });
  assert.equal(localPendingDraft.allowed, true);
  assert.equal(localPendingDraft.record.verificationStatus, 'pending');
  assert.equal(localPendingDraft.record.verified, false);
  assert.equal(localPendingDraft.record.active, false);

  // 4. Authenticated staff with complete evidence CAN approve & publish
  const staffApproved = evaluateClinicMutation({
    input: { ...baseInput, verificationStatus: 'verified', active: true },
    isCloudConfigured: true,
    hasStaffSession: true,
    staffUserId: 'staff-uuid-1',
    staffEmail: 'vet-admin@pawnest.example',
    nowIso: '2026-12-08T12:00:00.000Z',
  });
  assert.equal(staffApproved.allowed, true);
  assert.equal(staffApproved.record.verificationStatus, 'verified');
  assert.equal(staffApproved.record.verified, true);
  assert.equal(staffApproved.record.active, true);
  assert.equal(staffApproved.record.verifiedBy, 'staff-uuid-1');
  assert.equal(staffApproved.record.verifiedByLabel, 'vet-admin@pawnest.example');
});

test('buildExternalMapsSearchUrl encodes filters cleanly and normalizeClinicSpecialties infers legacy categories', () => {
  const url = buildExternalMapsSearchUrl({
    query: 'avian vet',
    area: 'Al Mazrouyah',
    city: 'Al Hofuf',
  });
  assert.ok(url.startsWith('https://www.google.com/maps/search/?api=1&query='));
  assert.ok(url.includes(encodeURIComponent('Al Hofuf')));

  assert.deepEqual(normalizeClinicSpecialties([], ['Parrot care', 'Tortoise shell check']), [
    'avian',
    'tortoise_exotic',
  ]);
});

test('SQL migration 20261208050000 preserves data and enforces RLS + trigger invariants', () => {
  const sql = readFileSync(
    new URL('../../supabase/migrations/20261208050000_vet_clinics_verification_hardening.sql', import.meta.url),
    'utf8',
  );
  assert.equal(/drop\s+table/i.test(sql), false);
  assert.equal(/truncate\s+table/i.test(sql), false);
  assert.match(sql, /verification_status\s*=\s*'verified'/);
  assert.match(sql, /active\s*=\s*true/);
  assert.match(sql, /verified\s*=\s*true/);
  assert.match(sql, /public\.is_staff\(\)/);
  assert.match(sql, /enforce_vet_clinic_verification/);
});
