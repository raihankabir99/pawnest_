import { useState } from 'react';
import { BadgeCheck, Edit3, Plus, Stethoscope, Trash2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  deleteVetClinic,
  saveVetClinic,
  toggleClinicVerified,
  useVetClinics,
} from '../../lib/clinicsStore';
import { sanitizeMapsUrl } from '../../lib/promotions';
import type { VetClinic } from '../../types';
import { EmptyState, Panel, Pill } from './ui';

export default function ClinicsManager() {
  const clinics = useVetClinics();
  const { notify } = useStore();

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [servicesText, setServicesText] = useState('');
  const [description, setDescription] = useState('');
  const [verified, setVerified] = useState(false);
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setCity('');
    setAddress('');
    setPhone('');
    setMapsUrl('');
    setOpeningHours('');
    setServicesText('');
    setDescription('');
    setVerified(false);
    setActive(true);
    setError('');
  };

  const loadForEdit = (clinic: VetClinic) => {
    setEditingId(clinic.id);
    setName(clinic.name);
    setCity(clinic.city);
    setAddress(clinic.address);
    setPhone(clinic.phone ?? '');
    setMapsUrl(clinic.mapsUrl ?? '');
    setOpeningHours(clinic.openingHours ?? '');
    setServicesText(clinic.services.join(', '));
    setDescription(clinic.description ?? '');
    setVerified(clinic.verified);
    setActive(clinic.active);
    setError('');
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || !city.trim() || !address.trim()) {
      setError('Clinic name, city, and address are required.');
      return;
    }
    if (mapsUrl.trim() && !sanitizeMapsUrl(mapsUrl)) {
      setError('Google Maps URL must start with https:// or http://.');
      return;
    }
    setError('');
    const result = await saveVetClinic({
      id: editingId,
      name,
      city,
      address,
      phone,
      mapsUrl,
      openingHours,
      services: servicesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      description,
      verified,
      active,
    });
    notify(result.synced ? 'Clinic saved & synced to Supabase.' : 'Clinic saved locally.');
    resetForm();
  };

  return (
    <div className="space-y-6">
      <Panel
        title={editingId ? 'Edit Veterinary Clinic' : 'Add Veterinary Clinic'}
        description="Clinics start strictly empty. Only verified contact details and addresses entered by staff appear at /clinics."
      >
        <form onSubmit={(e) => void submit(e)} className="grid gap-3 p-4 sm:grid-cols-2">
          <label className="block">
            <span className="field-label">Clinic Name *</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Al Ahsa Avian & Exotic Clinic"
              className="input-field !py-2 text-[12px]"
              required
            />
          </label>
          <label className="block">
            <span className="field-label">City *</span>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Al Hofuf"
              className="input-field !py-2 text-[12px]"
              required
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="field-label">Full Address *</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, District, City"
              className="input-field !py-2 text-[12px]"
              required
            />
          </label>
          <label className="block">
            <span className="field-label">Phone Number</span>
            <input
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+966 13 XXX XXXX"
              className="input-field !py-2 text-[12px]"
            />
          </label>
          <label className="block">
            <span className="field-label">Google Maps Link (https://)</span>
            <input
              dir="ltr"
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/?q=..."
              className="input-field !py-2 text-[12px]"
            />
          </label>
          <label className="block">
            <span className="field-label">Opening Hours</span>
            <input
              value={openingHours}
              onChange={(e) => setOpeningHours(e.target.value)}
              placeholder="Sat–Thu · 9 AM – 9 PM"
              className="input-field !py-2 text-[12px]"
            />
          </label>
          <label className="block">
            <span className="field-label">Services (comma separated)</span>
            <input
              value={servicesText}
              onChange={(e) => setServicesText(e.target.value)}
              placeholder="Avian checkups, DNA sexing, Exotic care"
              className="input-field !py-2 text-[12px]"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="field-label">Notes / Description</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-field resize-none !py-2 text-[12px]"
            />
          </label>

          <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-ink">
              <input
                type="checkbox"
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
                className="h-4 w-4 accent-emerald"
              />
              Mark as Verified Clinic
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-ink">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="h-4 w-4 accent-emerald"
              />
              Published on /clinics
            </label>
          </div>

          {error && (
            <p role="alert" className="text-[11px] text-terracotta sm:col-span-2">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" className="btn-primary px-5 py-2 text-[11.5px]">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {editingId ? 'Update Clinic' : 'Save Clinic'}
            </button>
            {editingId && (
              <button type="button" onClick={resetForm} className="btn-outline px-4 py-2 text-[11.5px]">
                Cancel Edit
              </button>
            )}
          </div>
        </form>
      </Panel>

      <Panel
        title={`Managed Clinics (${clinics.length})`}
        description="Toggle Verified vs Not Verified directly. Visitors see active clinics at /clinics."
      >
        {clinics.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Stethoscope}
              title="Zero clinics stored"
              body="Add a clinic above when verified details are confirmed. PawNest never generates placeholder clinics."
            />
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {clinics.map((clinic) => (
              <li key={clinic.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13px] font-bold text-ink">{clinic.name}</p>
                    <Pill tone={clinic.verified ? 'emerald' : 'stone'}>
                      {clinic.verified ? 'Verified' : 'Not Verified'}
                    </Pill>
                    {!clinic.active && <Pill tone="terracotta">Hidden</Pill>}
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone">
                    {clinic.city} · {clinic.address}
                    {clinic.phone ? ` · ${clinic.phone}` : ''}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void toggleClinicVerified(clinic.id)}
                    className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-semibold text-emerald hover:border-emerald"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {clinic.verified ? 'Set Not Verified' : 'Verify Clinic'}
                  </button>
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
                    onClick={() => void deleteVetClinic(clinic.id)}
                    aria-label={`Delete ${clinic.name}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-stone hover:border-terracotta hover:text-terracotta"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
