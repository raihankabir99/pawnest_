import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Edit3,
  Eye,
  EyeOff,
  Lock,
  PauseCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Stethoscope,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import {
  CLINIC_SPECIALTY_CATEGORIES,
  CLINIC_VERIFICATION_STATUSES,
  effectiveClinicStatus,
  filterAdminClinics,
  validateVerificationEvidence,
} from '../../lib/clinicRules.mjs';
import {
  deleteVetClinic,
  pullVetClinics,
  saveVetClinic,
  transitionClinicLifecycle,
  useVetClinicsState,
} from '../../lib/clinicsStore';
import { formatDate } from '../../lib/format';
import { sanitizeMapsUrl } from '../../lib/promotions';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { ClinicSpecialtyCategory, ClinicVerificationStatus, VetClinic } from '../../types';
import { EmptyState, Modal, Panel, Pill, SearchInput, Segmented } from './ui';

interface ClinicsManagerProps {
  cloudAuthorized?: boolean;
}

type StatusFilter = ClinicVerificationStatus | 'all';

const DEFAULT_REVIEW_DAYS = 180;

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

function defaultReviewDueInputValue(): string {
  const future = new Date(Date.now() + DEFAULT_REVIEW_DAYS * 24 * 60 * 60 * 1000);
  return future.toISOString().slice(0, 10);
}

function dateInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ms = Date.parse(`${trimmed}T23:59:59.000Z`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

const STATUS_TONE: Record<ClinicVerificationStatus, 'emerald' | 'gold' | 'terracotta' | 'stone' | 'sand'> = {
  pending: 'stone',
  under_review: 'gold',
  verified: 'emerald',
  rejected: 'terracotta',
  expired: 'sand',
  suspended: 'terracotta',
};

export default function ClinicsManager({ cloudAuthorized = false }: ClinicsManagerProps) {
  const { L } = useLocale();
  const { clinics, loading, error: storeError, lastSyncedAt } = useVetClinicsState();
  const { notify } = useStore();

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [specialties, setSpecialties] = useState<ClinicSpecialtyCategory[]>([]);
  const [servicesText, setServicesText] = useState('');
  const [description, setDescription] = useState('');

  // Controlled lifecycle: new clinics always start strictly Pending + unpublished.
  const [verificationStatus, setVerificationStatus] = useState<ClinicVerificationStatus>('pending');
  const [active, setActive] = useState(false);

  // Verification evidence fields
  const [identitySource, setIdentitySource] = useState('');
  const [addressSource, setAddressSource] = useState('');
  const [contactSource, setContactSource] = useState('');
  const [specialtySource, setSpecialtySource] = useState('');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [reviewDueDate, setReviewDueDate] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [editingMeta, setEditingMeta] = useState<{
    verifiedAt?: string | null;
    verifiedByLabel?: string | null;
    cloudSynced?: boolean;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [missingFields, setMissingFields] = useState<string[]>([]);

  // Directory filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');

  // Destructive / governance modals
  const [reasonModal, setReasonModal] = useState<{
    clinic: VetClinic;
    targetStatus: 'rejected' | 'suspended';
  } | null>(null);
  const [modalReason, setModalReason] = useState('');
  const [modalError, setModalError] = useState('');

  const [renewModal, setRenewModal] = useState<VetClinic | null>(null);
  const [renewDate, setRenewDate] = useState(defaultReviewDueInputValue());

  const [deleteTarget, setDeleteTarget] = useState<VetClinic | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const statusLabel = (status: ClinicVerificationStatus): string => {
    const labels: Record<ClinicVerificationStatus, { en: string; ar: string }> = {
      pending: { en: 'Pending', ar: 'قيد الانتظار' },
      under_review: { en: 'Under Review', ar: 'قيد المراجعة' },
      verified: { en: 'Verified', ar: 'موثّقة' },
      rejected: { en: 'Rejected', ar: 'مرفوضة' },
      expired: { en: 'Expired', ar: 'منتهية الصلاحية' },
      suspended: { en: 'Suspended', ar: 'موقوفة' },
    };
    return L(labels[status]);
  };

  const specialtyLabel = (cat: ClinicSpecialtyCategory): string => {
    const labels: Record<ClinicSpecialtyCategory, { en: string; ar: string }> = {
      avian: { en: 'Avian & Parrots', ar: 'الطيور والببغاوات' },
      aquatic: { en: 'Aquarium & Fish', ar: 'الأسماك والأحياء المائية' },
      tortoise_exotic: { en: 'Tortoises & Exotics', ar: 'السلاحف والزواحف النادرة' },
      general: { en: 'General Veterinary', ar: 'رعاية بيطرية عامة' },
    };
    return L(labels[cat]);
  };

  const fieldLabel = (field: string): string => {
    const map: Record<string, { en: string; ar: string }> = {
      identitySource: { en: 'License / Identity Source', ar: 'مصدر الترخيص / الهوية' },
      addressSource: { en: 'Address Verification Source', ar: 'مصدر التحقق من العنوان' },
      contactSource: { en: 'Direct Phone / Contact Source', ar: 'مصدر التحقق من الهاتف' },
      specialtySource: { en: 'Specialty Evidence Source', ar: 'مصدر إثبات التخصص' },
      evidenceReference: { en: 'Evidence Reference / Audit URL', ar: 'مرجع الإثبات أو الرابط' },
      reviewDueAt: { en: 'Future Review Due Date', ar: 'تاريخ المراجعة الدورية المستقبلي' },
      specialties: { en: 'At least one Verified Specialty', ar: 'تخصص واحد على الأقل' },
      statusReason: { en: 'Rejection / Suspension Reason (5+ chars)', ar: 'سبب الرفض أو الإيقاف (5 أحرف فأكثر)' },
    };
    return map[field] ? L(map[field]) : field;
  };

  const statusCounts = useMemo(() => {
    const counts: Record<ClinicVerificationStatus, number> = {
      pending: 0,
      under_review: 0,
      verified: 0,
      rejected: 0,
      expired: 0,
      suspended: 0,
    };
    for (const clinic of clinics) {
      const s = effectiveClinicStatus(clinic);
      counts[s] += 1;
    }
    return counts;
  }, [clinics]);

  const filteredClinics = useMemo(
    () => filterAdminClinics(clinics, { statusFilter, query }),
    [clinics, statusFilter, query],
  );

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setCity('');
    setArea('');
    setAddress('');
    setPhone('');
    setMapsUrl('');
    setOpeningHours('');
    setSpecialties([]);
    setServicesText('');
    setDescription('');
    setVerificationStatus('pending');
    setActive(false);
    setIdentitySource('');
    setAddressSource('');
    setContactSource('');
    setSpecialtySource('');
    setEvidenceReference('');
    setReviewDueDate('');
    setStatusReason('');
    setEditingMeta(null);
    setFormError('');
    setMissingFields([]);
  };

  const loadForEdit = (clinic: VetClinic) => {
    const currentStatus = effectiveClinicStatus(clinic);
    setEditingId(clinic.id);
    setName(clinic.name);
    setCity(clinic.city);
    setArea(clinic.area ?? '');
    setAddress(clinic.address);
    setPhone(clinic.phone ?? '');
    setMapsUrl(clinic.mapsUrl ?? '');
    setOpeningHours(clinic.openingHours ?? '');
    setSpecialties(clinic.specialties);
    setServicesText(clinic.services.join(', '));
    setDescription(clinic.description ?? '');
    setVerificationStatus(currentStatus);
    setActive(currentStatus === 'verified' ? clinic.active : false);
    setIdentitySource(clinic.identitySource ?? '');
    setAddressSource(clinic.addressSource ?? '');
    setContactSource(clinic.contactSource ?? '');
    setSpecialtySource(clinic.specialtySource ?? '');
    setEvidenceReference(clinic.evidenceReference ?? '');
    setReviewDueDate(toDateInputValue(clinic.reviewDueAt));
    setStatusReason(clinic.statusReason ?? '');
    setEditingMeta({
      verifiedAt: clinic.verifiedAt,
      verifiedByLabel: clinic.verifiedByLabel,
      cloudSynced: clinic.cloudSynced,
    });
    setFormError('');
    setMissingFields([]);
  };

  const toggleSpecialty = (cat: ClinicSpecialtyCategory) => {
    setSpecialties((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat],
    );
  };

  const canMutateCloud = cloudAuthorized && isSupabaseConfigured;
  const canSubmitDraft = cloudAuthorized || !isSupabaseConfigured;
  const canApproveOrPublish = cloudAuthorized;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setMissingFields([]);

    if (!name.trim() || !city.trim() || !address.trim()) {
      setFormError(
        L({
          en: 'Clinic name, city, and full address are required.',
          ar: 'اسم العيادة والمدينة والعنوان الكامل حقول مطلوبة.',
        }),
      );
      return;
    }

    if (mapsUrl.trim() && !sanitizeMapsUrl(mapsUrl)) {
      setFormError(
        L({
          en: 'Google Maps URL must start with https:// or http://.',
          ar: 'يجب أن يبدأ رابط خرائط جوجل بـ https:// أو http://.',
        }),
      );
      return;
    }

    const reviewDueIso = dateInputToIso(reviewDueDate);

    // Prevent invalid status escalation from local demo sessions
    const targetStatus: ClinicVerificationStatus = canApproveOrPublish ? verificationStatus : 'pending';
    const targetActive = targetStatus === 'verified' && canApproveOrPublish ? active : false;

    const services = servicesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSaving(true);
    const result = await saveVetClinic({
      id: editingId,
      name,
      city,
      area,
      address,
      phone,
      mapsUrl,
      openingHours,
      specialties,
      services,
      description,
      verificationStatus: targetStatus,
      identitySource,
      addressSource,
      contactSource,
      specialtySource,
      evidenceReference,
      reviewDueAt: reviewDueIso,
      statusReason,
      active: targetActive,
    });
    setSaving(false);

    if (!result.ok) {
      setFormError(
        result.error ||
          L({
            en: 'Could not save clinic record.',
            ar: 'تعذّر حفظ سجل العيادة.',
          }),
      );
      setMissingFields(result.missingFields ?? []);
      return;
    }

    notify(
      result.synced
        ? L({ en: 'Clinic saved & synced to Supabase.', ar: 'تم حفظ العيادة ومزامنتها مع Supabase.' })
        : L({
            en: 'Saved as local unpublished Pending draft only (not synced to cloud).',
            ar: 'تم الحفظ كمسودة محلية غير منشورة فقط (دون مزامنة سحابية).',
          }),
    );
    resetForm();
  };

  const handleLifecycleAction = async (
    clinic: VetClinic,
    nextStatus: ClinicVerificationStatus,
    overrides?: { active?: boolean; statusReason?: string; reviewDueAt?: string | null },
  ) => {
    setBusyId(clinic.id);
    const result = await transitionClinicLifecycle(clinic.id, nextStatus, overrides);
    setBusyId(null);

    if (!result.ok) {
      const missingText =
        result.missingFields && result.missingFields.length > 0
          ? ` (${result.missingFields.map(fieldLabel).join(', ')})`
          : '';
      const message = `${result.error ?? L({ en: 'Action failed.', ar: 'فشلت العملية.' })}${missingText}`;
      notify(message);
      if (result.missingFields && result.missingFields.length > 0) {
        loadForEdit(clinic);
        setVerificationStatus(nextStatus);
        setMissingFields(result.missingFields);
        setFormError(message);
      }
      return;
    }

    notify(
      result.synced
        ? L({ en: 'Clinic status updated in Supabase.', ar: 'تم تحديث حالة العيادة في Supabase.' })
        : L({ en: 'Local clinic draft updated.', ar: 'تم تحديث المسودة المحلية.' }),
    );
  };

  const handleApproveClick = async (clinic: VetClinic) => {
    const check = validateVerificationEvidence(clinic, 'verified');
    if (!check.valid) {
      loadForEdit(clinic);
      setVerificationStatus('verified');
      setActive(true);
      if (!clinic.reviewDueAt) {
        setReviewDueDate(defaultReviewDueInputValue());
      }
      setMissingFields(check.missingFields);
      setFormError(
        L({
          en: 'Complete all verification evidence fields below before publishing this clinic.',
          ar: 'أكمل جميع حقول إثبات التوثيق أدناه قبل اعتماد ونشر هذه العيادة.',
        }),
      );
      return;
    }
    await handleLifecycleAction(clinic, 'verified', { active: true });
  };

  const submitReasonModal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reasonModal) return;
    if (modalReason.trim().length < 5) {
      setModalError(
        L({
          en: 'Please enter a reason (minimum 5 characters).',
          ar: 'يرجى إدخال سبب واضح (5 أحرف على الأقل).',
        }),
      );
      return;
    }
    const target = reasonModal;
    setReasonModal(null);
    setModalError('');
    await handleLifecycleAction(target.clinic, target.targetStatus, {
      active: false,
      statusReason: modalReason.trim(),
    });
    setModalReason('');
  };

  const submitRenewModal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!renewModal) return;
    const iso = dateInputToIso(renewDate);
    if (!iso || Date.parse(iso) <= Date.now()) {
      setModalError(
        L({
          en: 'Select a future review due date.',
          ar: 'اختر تاريخ مراجعة مستقبليًا صحيحًا.',
        }),
      );
      return;
    }
    const clinic = renewModal;
    setRenewModal(null);
    setModalError('');
    await handleLifecycleAction(clinic, 'verified', {
      active: clinic.active || true,
      reviewDueAt: iso,
    });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusyId(target.id);
    const result = await deleteVetClinic(target.id);
    setBusyId(null);
    if (!result.ok) {
      notify(result.error || L({ en: 'Delete failed.', ar: 'فشل الحذف.' }));
      return;
    }
    if (editingId === target.id) resetForm();
    notify(
      result.synced
        ? L({ en: 'Clinic deleted from Supabase.', ar: 'تم حذف العيادة من Supabase.' })
        : L({ en: 'Local clinic draft deleted.', ar: 'تم حذف المسودة المحلية.' }),
    );
  };

  return (
    <div className="space-y-6">
      {/* Staff Authorization Boundary Banner */}
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-[20px] border p-4 text-[12px] ${
          cloudAuthorized
            ? 'border-emerald/30 bg-emerald-mist/60 text-emerald'
            : 'border-gold/40 bg-sand/70 text-ink'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {cloudAuthorized ? (
            <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-emerald" aria-hidden="true" />
          ) : (
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-gold-ink" aria-hidden="true" />
          )}
          <div>
            <p className="font-bold">
              {cloudAuthorized
                ? L({
                    en: 'Authorized Cloud Staff Session — Full Verification & Publishing Active',
                    ar: 'جلسة فريق سحابية معتمدة — صلاحيات التوثيق والنشر السحابي مفعّلة',
                  })
                : L({
                    en: 'Local Demo Desk Only — Cloud Verification & Publishing Locked',
                    ar: 'وضع المكتب المحلي فقط — التوثيق والنشر السحابي مقفل',
                  })}
            </p>
            <p className="mt-0.5 text-[11px] opacity-85">
              {cloudAuthorized
                ? L({
                    en: 'Only verified staff accounts can approve, reject, suspend, publish, renew, or delete clinics in Supabase.',
                    ar: 'يملك فريق العمل الموثّق فقط صلاحية الاعتماد والرفض والإيقاف والنشر والتجديد والحذف في Supabase.',
                  })
                : isSupabaseConfigured
                  ? L({
                      en: 'Supabase is configured. Sign in with an authorized staff account to manage or verify cloud clinic records.',
                      ar: 'تم إعداد Supabase. سجّل الدخول بحساب فريق معتمد لإدارة أو توثيق العيادات السحابية.',
                    })
                  : L({
                      en: 'Supabase is offline in this environment. You may only save Pending unpublished local drafts; verifying or publishing is blocked.',
                      ar: 'خدمة Supabase غير مفعّلة هنا. يمكنك فقط حفظ مسودات محلية بانتظار التوثيق دون اعتماد أو نشر.',
                    })}
              {lastSyncedAt && ` · ${L({ en: 'Synced:', ar: 'آخر مزامنة:' })} ${formatDate(lastSyncedAt)}`}
            </p>
          </div>
        </div>

        {canMutateCloud && (
          <button
            type="button"
            onClick={() => void pullVetClinics(true)}
            disabled={loading}
            className="btn-outline px-3.5 py-1.5 text-[11px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {L({ en: 'Sync Cloud Directory', ar: 'مزامنة الدليل السحابي' })}
          </button>
        )}
      </div>

      {storeError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-terracotta/30 bg-terracotta/5 p-3.5 text-[11.5px] text-terracotta"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{storeError}</span>
        </div>
      )}

      {/* Controlled Add / Edit & Evidence Form */}
      <Panel
        title={
          editingId
            ? L({ en: 'Review & Update Veterinary Clinic', ar: 'مراجعة وتحديث العيادة البيطرية' })
            : L({ en: 'Add Clinic Submission (Starts Pending)', ar: 'إضافة عيادة جديدة (تبدأ قيد الانتظار)' })
        }
        description={L({
          en: 'New clinics strictly start as Pending and unpublished. Documented identity, address, phone, specialty evidence, and review due date are mandatory before verification.',
          ar: 'تبدأ جميع العيادات الجديدة بحالة «قيد الانتظار» وغير منشورة. يجب توثيق مصادر الهوية والعنوان والهاتف والتخصص وتاريخ المراجعة قبل الاعتماد.',
        })}
      >
        <form onSubmit={(e) => void submit(e)} className="grid gap-3.5 p-4 sm:grid-cols-2">
          <label className="block">
            <span className="field-label">{L({ en: 'Clinic Name *', ar: 'اسم العيادة *' })}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Al Ahsa Avian & Exotic Clinic"
              className="input-field !py-2 text-[12px]"
              required
            />
          </label>

          <label className="block">
            <span className="field-label">{L({ en: 'City *', ar: 'المدينة *' })}</span>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Al Hofuf"
              className="input-field !py-2 text-[12px]"
              required
            />
          </label>

          <label className="block">
            <span className="field-label">{L({ en: 'District / Area', ar: 'الحي / المنطقة' })}</span>
            <input
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="Al Mazrouyah"
              className="input-field !py-2 text-[12px]"
            />
          </label>

          <label className="block">
            <span className="field-label">{L({ en: 'Direct Phone', ar: 'رقم الهاتف المباشر' })}</span>
            <input
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+966 13 XXX XXXX"
              className="input-field !py-2 text-[12px]"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="field-label">{L({ en: 'Full Physical Address *', ar: 'العنوان الكامل *' })}</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, District, City"
              className="input-field !py-2 text-[12px]"
              required
            />
          </label>

          <label className="block">
            <span className="field-label">{L({ en: 'Google Maps Link (https://)', ar: 'رابط خرائط جوجل (https://)' })}</span>
            <input
              dir="ltr"
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/?q=..."
              className="input-field !py-2 text-[12px]"
            />
          </label>

          <label className="block">
            <span className="field-label">{L({ en: 'Opening Hours', ar: 'ساعات العمل' })}</span>
            <input
              value={openingHours}
              onChange={(e) => setOpeningHours(e.target.value)}
              placeholder="Sat–Thu · 9 AM – 9 PM"
              className="input-field !py-2 text-[12px]"
            />
          </label>

          <div className="sm:col-span-2">
            <span className="field-label">{L({ en: 'Verified Specialty Categories *', ar: 'التخصصات المعتمدة *' })}</span>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {CLINIC_SPECIALTY_CATEGORIES.map((cat) => {
                const checked = specialties.includes(cat);
                return (
                  <label
                    key={cat}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition ${
                      checked
                        ? 'border-emerald bg-emerald-mist text-emerald'
                        : 'border-hairline bg-ivory text-stone hover:text-ink'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSpecialty(cat)}
                      className="h-3.5 w-3.5 accent-emerald"
                    />
                    {specialtyLabel(cat)}
                  </label>
                );
              })}
            </div>
          </div>

          <label className="block sm:col-span-2">
            <span className="field-label">{L({ en: 'Services (comma separated)', ar: 'الخدمات المقدمة (مفصولة بفاصلة)' })}</span>
            <input
              value={servicesText}
              onChange={(e) => setServicesText(e.target.value)}
              placeholder="Avian checkups, DNA sexing, Tortoise care"
              className="input-field !py-2 text-[12px]"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="field-label">{L({ en: 'Notes / Description', ar: 'ملاحظات / وصف العيادة' })}</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-field resize-none !py-2 text-[12px]"
            />
          </label>

          {/* Controlled Verification & Evidence Block */}
          <div className="space-y-3 rounded-2xl border border-hairline bg-ivory/70 p-4 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-emerald" aria-hidden="true" />
                <h3 className="text-[12.5px] font-bold text-ink">
                  {L({ en: 'Verification Governance & Evidence Trail', ar: 'حوكمة التوثيق وسجل الأدلة' })}
                </h3>
              </div>
              {editingMeta?.verifiedAt && (
                <span className="text-[10.5px] text-emerald">
                  {L({ en: 'Last verified:', ar: 'آخر توثيق:' })} {formatDate(editingMeta.verifiedAt)}
                  {editingMeta.verifiedByLabel ? ` · ${editingMeta.verifiedByLabel}` : ''}
                </span>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="field-label">{L({ en: 'Lifecycle Status', ar: 'حالة دورة الاعتماد' })}</span>
                <select
                  value={verificationStatus}
                  disabled={!canApproveOrPublish}
                  onChange={(e) => {
                    const next = e.target.value as ClinicVerificationStatus;
                    setVerificationStatus(next);
                    if (next !== 'verified') setActive(false);
                  }}
                  className="input-field !py-2 text-[12px] disabled:opacity-60"
                >
                  {CLINIC_VERIFICATION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {statusLabel(status)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="field-label">
                  {L({ en: 'Next Verification Review Date', ar: 'تاريخ المراجعة الدورية القادمة' })}
                </span>
                <input
                  type="date"
                  dir="ltr"
                  value={reviewDueDate}
                  onChange={(e) => setReviewDueDate(e.target.value)}
                  className="input-field !py-2 text-[12px]"
                />
              </label>

              <label className="block">
                <span className="field-label">
                  {L({ en: 'Identity / License Source * (for Verified)', ar: 'مصدر الهوية / الترخيص * (للاعتماد)' })}
                </span>
                <input
                  value={identitySource}
                  onChange={(e) => setIdentitySource(e.target.value)}
                  placeholder="MEWA clinic license # / CR check"
                  className="input-field !py-2 text-[12px]"
                />
              </label>

              <label className="block">
                <span className="field-label">
                  {L({ en: 'Address Verification Source *', ar: 'مصدر التحقق من العنوان *' })}
                </span>
                <input
                  value={addressSource}
                  onChange={(e) => setAddressSource(e.target.value)}
                  placeholder="Verified building location & Maps pin"
                  className="input-field !py-2 text-[12px]"
                />
              </label>

              <label className="block">
                <span className="field-label">
                  {L({ en: 'Direct Phone / Contact Source *', ar: 'مصدر التحقق من الهاتف *' })}
                </span>
                <input
                  value={contactSource}
                  onChange={(e) => setContactSource(e.target.value)}
                  placeholder="Direct reception call confirmed"
                  className="input-field !py-2 text-[12px]"
                />
              </label>

              <label className="block">
                <span className="field-label">
                  {L({ en: 'Specialty Confirmation Source *', ar: 'مصدر إثبات التخصص *' })}
                </span>
                <input
                  value={specialtySource}
                  onChange={(e) => setSpecialtySource(e.target.value)}
                  placeholder="Confirmed attending avian veterinarian"
                  className="input-field !py-2 text-[12px]"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="field-label">
                  {L({ en: 'Evidence Reference / Audit Link *', ar: 'مرجع الإثبات أو رابط التدقيق *' })}
                </span>
                <input
                  dir="ltr"
                  value={evidenceReference}
                  onChange={(e) => setEvidenceReference(e.target.value)}
                  placeholder="https://... or internal audit file reference"
                  className="input-field !py-2 text-[12px]"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="field-label">
                  {L({
                    en: 'Governance Reason (required for Rejected / Suspended)',
                    ar: 'سبب القرار الإداري (مطلوب للرفض أو الإيقاف)',
                  })}
                </span>
                <input
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder={L({
                    en: 'Explain verification outcome, rejection, or suspension reason…',
                    ar: 'وضّح نتيجة التوثيق أو سبب الرفض أو الإيقاف…',
                  })}
                  className="input-field !py-2 text-[12px]"
                />
              </label>
            </div>

            <label className="flex cursor-pointer items-center gap-2 pt-1 text-[12px] font-semibold text-ink">
              <input
                type="checkbox"
                checked={verificationStatus === 'verified' && canApproveOrPublish ? active : false}
                disabled={verificationStatus !== 'verified' || !canApproveOrPublish}
                onChange={(e) => setActive(e.target.checked)}
                className="h-4 w-4 accent-emerald disabled:opacity-50"
              />
              <span>
                {L({
                  en: 'Publish publicly at /clinics (only allowed when status is Verified by cloud staff)',
                  ar: 'نشر علنًا في /clinics (متاح فقط عند الاعتماد السحابي بحالة موثّقة)',
                })}
              </span>
            </label>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-terracotta/30 bg-terracotta/5 p-3 text-[11.5px] text-terracotta sm:col-span-2"
            >
              <p className="font-semibold">{formError}</p>
              {missingFields.length > 0 && (
                <ul className="mt-1 list-disc ps-5 text-[11px]">
                  {missingFields.map((field) => (
                    <li key={field}>{fieldLabel(field)}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={saving || !canSubmitDraft}
              className="btn-primary px-5 py-2 text-[11.5px] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {editingId
                ? L({ en: 'Update Clinic', ar: 'تحديث العيادة' })
                : L({ en: 'Save Pending Clinic', ar: 'حفظ العيادة (قيد الانتظار)' })}
            </button>
            {editingId && (
              <button type="button" onClick={resetForm} className="btn-outline px-4 py-2 text-[11.5px]">
                {L({ en: 'Cancel Edit', ar: 'إلغاء التعديل' })}
              </button>
            )}
          </div>
        </form>
      </Panel>

      {/* Managed Clinics Directory */}
      <Panel
        title={L({
          en: `Managed Clinics (${clinics.length})`,
          ar: `العيادات المُدارة (${clinics.length})`,
        })}
        description={L({
          en: 'Public visitors see ONLY clinics that are Active + Verified + within review date. New clinics begin as Pending.',
          ar: 'لا يرى الزوار سوى العيادات النشطة والموثّقة والسارية. تبدأ كل عيادة جديدة بحالة «قيد الانتظار».',
        })}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3">
          <Segmented
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { id: 'all', label: L({ en: 'All', ar: 'الكل' }), count: clinics.length },
              ...CLINIC_VERIFICATION_STATUSES.map((status) => ({
                id: status,
                label: statusLabel(status),
                count: statusCounts[status],
              })),
            ]}
          />
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={L({ en: 'Search clinic, city, district…', ar: 'ابحث بالاسم أو المدينة أو الحي…' })}
          />
        </div>

        {filteredClinics.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Stethoscope}
              title={
                clinics.length === 0
                  ? L({ en: 'Zero clinics stored', ar: 'لا توجد عيادات مسجلة' })
                  : L({ en: 'No clinics match this filter', ar: 'لا توجد عيادات تطابق التصفية' })
              }
              body={L({
                en: 'Add verified clinics above. PawNest never generates placeholder clinics or guesses details.',
                ar: 'أضف العيادات الموثّقة أعلاه. لا تنشئ PawNest أي بيانات افتراضية.',
              })}
            />
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {filteredClinics.map((clinic) => {
              const effectiveStatus = effectiveClinicStatus(clinic);
              const isPublished = effectiveStatus === 'verified' && clinic.active;
              const isBusy = busyId === clinic.id;

              return (
                <li
                  key={clinic.id}
                  className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13.5px] font-bold text-ink">{clinic.name}</p>
                      <Pill tone={STATUS_TONE[effectiveStatus]}>{statusLabel(effectiveStatus)}</Pill>
                      {isPublished ? (
                        <Pill tone="emerald">{L({ en: 'Published', ar: 'منشورة' })}</Pill>
                      ) : (
                        <Pill tone="stone">{L({ en: 'Hidden', ar: 'مخفية' })}</Pill>
                      )}
                      <Pill tone={clinic.cloudSynced ? 'sand' : 'stone'}>
                        {clinic.cloudSynced
                          ? L({ en: 'Cloud', ar: 'سحابي' })
                          : L({ en: 'Local draft', ar: 'مسودة محلية' })}
                      </Pill>
                    </div>

                    <p className="text-[11.5px] text-stone">
                      {clinic.area ? `${clinic.city} · ${clinic.area}` : clinic.city} · {clinic.address}
                      {clinic.phone ? (
                        <>
                          {' · '}
                          <span dir="ltr">{clinic.phone}</span>
                        </>
                      ) : null}
                    </p>

                    {clinic.specialties.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {clinic.specialties.map((cat) => (
                          <span
                            key={cat}
                            className="rounded-full bg-sand px-2 py-0.5 text-[10px] font-medium text-ink"
                          >
                            {specialtyLabel(cat)}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-stone">
                      {clinic.verifiedAt && (
                        <span>
                          {L({ en: 'Verified:', ar: 'تاريخ التوثيق:' })} {formatDate(clinic.verifiedAt)}
                          {clinic.verifiedByLabel ? ` (${clinic.verifiedByLabel})` : ''}
                        </span>
                      )}
                      {clinic.reviewDueAt && (
                        <span>
                          {L({ en: 'Review due:', ar: 'المراجعة القادمة:' })} {formatDate(clinic.reviewDueAt)}
                        </span>
                      )}
                    </div>

                    {clinic.statusReason && (
                      <p className="flex items-start gap-1.5 text-[11px] text-terracotta">
                        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{clinic.statusReason}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {effectiveStatus !== 'under_review' && effectiveStatus !== 'verified' && (
                      <button
                        type="button"
                        disabled={isBusy || !canMutateCloud}
                        onClick={() => void handleLifecycleAction(clinic, 'under_review', { active: false })}
                        className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-semibold text-gold-ink hover:border-gold disabled:opacity-45"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {L({ en: 'Start Review', ar: 'بدء المراجعة' })}
                      </button>
                    )}

                    {effectiveStatus !== 'verified' && (
                      <button
                        type="button"
                        disabled={isBusy || !canApproveOrPublish}
                        onClick={() => void handleApproveClick(clinic)}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald/40 bg-emerald-mist/60 px-3 py-1.5 text-[10.5px] font-semibold text-emerald hover:bg-emerald-mist disabled:opacity-45"
                      >
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {L({ en: 'Approve & Publish', ar: 'اعتماد ونشر' })}
                      </button>
                    )}

                    {effectiveStatus === 'verified' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy || !canApproveOrPublish}
                          onClick={() =>
                            void handleLifecycleAction(clinic, 'verified', { active: !clinic.active })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-semibold text-emerald hover:border-emerald disabled:opacity-45"
                        >
                          {clinic.active ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              {L({ en: 'Unpublish', ar: 'إخفاء' })}
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              {L({ en: 'Publish', ar: 'نشر' })}
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || !canApproveOrPublish}
                          onClick={() => {
                            setRenewModal(clinic);
                            setRenewDate(defaultReviewDueInputValue());
                            setModalError('');
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-semibold text-stone hover:text-emerald disabled:opacity-45"
                        >
                          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                          {L({ en: 'Renew', ar: 'تجديد' })}
                        </button>
                      </>
                    )}

                    {effectiveStatus === 'expired' && (
                      <button
                        type="button"
                        disabled={isBusy || !canApproveOrPublish}
                        onClick={() => {
                          setRenewModal(clinic);
                          setRenewDate(defaultReviewDueInputValue());
                          setModalError('');
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald/40 bg-emerald-mist/60 px-3 py-1.5 text-[10.5px] font-semibold text-emerald disabled:opacity-45"
                      >
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        {L({ en: 'Renew', ar: 'تجديد التوثيق' })}
                      </button>
                    )}

                    {effectiveStatus !== 'rejected' && effectiveStatus !== 'suspended' && (
                      <button
                        type="button"
                        disabled={isBusy || !canApproveOrPublish}
                        onClick={() => {
                          setReasonModal({
                            clinic,
                            targetStatus: effectiveStatus === 'verified' ? 'suspended' : 'rejected',
                          });
                          setModalReason('');
                          setModalError('');
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 px-3 py-1.5 text-[10.5px] font-semibold text-terracotta hover:bg-terracotta/5 disabled:opacity-45"
                      >
                        {effectiveStatus === 'verified' ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {L({ en: 'Suspend', ar: 'إيقاف' })}
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {L({ en: 'Reject', ar: 'رفض' })}
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => loadForEdit(clinic)}
                      aria-label={`Edit ${clinic.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-stone hover:text-emerald"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || (clinic.cloudSynced && !cloudAuthorized)}
                      onClick={() => setDeleteTarget(clinic)}
                      aria-label={`Delete ${clinic.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-stone hover:border-terracotta hover:text-terracotta disabled:opacity-45"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* Reject / Suspend Reason Modal */}
      <Modal
        open={Boolean(reasonModal)}
        onClose={() => setReasonModal(null)}
        title={
          reasonModal?.targetStatus === 'suspended'
            ? L({ en: 'Suspend Veterinary Clinic', ar: 'إيقاف العيادة البيطرية' })
            : L({ en: 'Reject Clinic Submission', ar: 'رفض طلب العيادة' })
        }
        description={
          reasonModal
            ? `${reasonModal.clinic.name} — ${L({
                en: 'A documented reason is required and this clinic will be immediately removed from public /clinics.',
                ar: 'يتطلب الإجراء كتابة سبب موثق وستُزال العيادة فورًا من الدليل العام /clinics.',
              })}`
            : undefined
        }
      >
        <form onSubmit={(e) => void submitReasonModal(e)} className="space-y-3">
          <label className="block">
            <span className="field-label">{L({ en: 'Reason *', ar: 'السبب *' })}</span>
            <textarea
              rows={3}
              value={modalReason}
              onChange={(e) => {
                setModalReason(e.target.value);
                setModalError('');
              }}
              placeholder={L({
                en: 'e.g. Phone line unreachable during re-verification audit.',
                ar: 'مثال: تعذر الوصول إلى الهاتف المباشر أثناء مراجعة التوثيق.',
              })}
              className="input-field resize-none text-[12px]"
              required
            />
          </label>
          {modalError && (
            <p role="alert" className="text-[11px] text-terracotta">
              {modalError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReasonModal(null)} className="btn-outline px-4 py-2 text-[11px]">
              {L({ en: 'Cancel', ar: 'إلغاء' })}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full bg-terracotta px-4 py-2 text-[11px] font-semibold text-white"
            >
              {reasonModal?.targetStatus === 'suspended'
                ? L({ en: 'Confirm Suspend', ar: 'تأكيد الإيقاف' })
                : L({ en: 'Confirm Reject', ar: 'تأكيد الرفض' })}
            </button>
          </div>
        </form>
      </Modal>

      {/* Renew Review Due Date Modal */}
      <Modal
        open={Boolean(renewModal)}
        onClose={() => setRenewModal(null)}
        title={L({ en: 'Renew Verification Due Date', ar: 'تجديد موعد مراجعة التوثيق' })}
        description={renewModal?.name}
      >
        <form onSubmit={(e) => void submitRenewModal(e)} className="space-y-3">
          <label className="block">
            <span className="field-label">{L({ en: 'Next Review Due Date *', ar: 'موعد المراجعة القادم *' })}</span>
            <input
              type="date"
              dir="ltr"
              value={renewDate}
              onChange={(e) => {
                setRenewDate(e.target.value);
                setModalError('');
              }}
              className="input-field text-[12px]"
              required
            />
          </label>
          {modalError && (
            <p role="alert" className="text-[11px] text-terracotta">
              {modalError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRenewModal(null)} className="btn-outline px-4 py-2 text-[11px]">
              {L({ en: 'Cancel', ar: 'إلغاء' })}
            </button>
            <button type="submit" className="btn-primary px-4 py-2 text-[11px]">
              {L({ en: 'Save Renewal', ar: 'حفظ التجديد' })}
            </button>
          </div>
        </form>
      </Modal>

      {/* Destructive Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={L({ en: 'Confirm Clinic Deletion', ar: 'تأكيد حذف العيادة' })}
        description={
          deleteTarget
            ? L({
                en: `Permanently delete "${deleteTarget.name}"? Consider using Suspend instead if you want to preserve its audit history.`,
                ar: `هل تريد حذف "${deleteTarget.name}" نهائيًا؟ يُفضّل استخدام الإيقاف للحفاظ على سجل التدقيق.`,
              })
            : undefined
        }
        footer={
          <>
            <button type="button" onClick={() => setDeleteTarget(null)} className="btn-outline px-4 py-2 text-[11px]">
              {L({ en: 'Cancel', ar: 'إلغاء' })}
            </button>
            <button
              type="button"
              onClick={() => void confirmDelete()}
              className="inline-flex items-center gap-1.5 rounded-full bg-terracotta px-4 py-2 text-[11px] font-semibold text-white"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {L({ en: 'Delete Permanently', ar: 'حذف نهائي' })}
            </button>
          </>
        }
      >
        <p className="text-[12px] text-stone">
          {deleteTarget?.city} · {deleteTarget?.address}
        </p>
      </Modal>
    </div>
  );
}
