/**
 * Phase 5 store settings. The owner edits the shop's public facts here; the
 * shipped showroom table stays the default for any field left empty.
 */
import { useEffect, useState } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import type { StoreSettings } from '../../types/system';
import {
  resetStoreSettingsLocal,
  saveStoreSettings,
  useStoreSettings,
} from '../../lib/storeSettings';
import { recordActivity } from '../../lib/activityLog';
import { Panel } from './ui';

const textField = 'input-field !py-1.5 text-[11.5px]';

export default function StoreSettingsPanel() {
  const settings = useStoreSettings();
  const [draft, setDraft] = useState<StoreSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => setDraft(settings), [settings]);

  const save = async () => {
    setError('');
    setStatus('');
    if (!draft.phone.trim() || !draft.whatsapp.trim()) {
      setError('Phone and WhatsApp are required.');
      return;
    }
    setSaving(true);
    const result = await saveStoreSettings({
      storeName: draft.storeName,
      logoUrl: draft.logoUrl,
      whatsapp: draft.whatsapp,
      phone: draft.phone,
      email: draft.email,
      address: draft.address,
      openingHours: draft.openingHours,
      socialLinks: draft.socialLinks,
      seoTitle: draft.seoTitle,
      seoDescription: draft.seoDescription,
    });
    setSaving(false);
    setStatus(result.synced ? 'Published to Supabase.' : result.error ?? 'Saved on this device only.');
    void recordActivity({ action: 'settings.save', targetType: 'store_settings', targetId: 'global' });
  };

  const reset = () => {
    if (!window.confirm('Restore the shipped store defaults on this device? Publish again to apply them everywhere.')) return;
    const next = resetStoreSettingsLocal();
    setDraft(next);
    setStatus('Shipped defaults restored on this device. Publish to apply them everywhere.');
    void recordActivity({ action: 'settings.reset', targetType: 'store_settings', targetId: 'global' });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-white px-5 py-4">
        <div>
          <h2 className="text-[14px] font-bold text-ink">Store settings</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-stone">
            Store name, logo, contact details, hours and SEO copy. Delivery zones are managed in Delivery zones.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={reset} className="btn-outline px-4 py-2 text-[11px]">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
          <button type="button" disabled={saving} onClick={() => void save()} className="btn-primary px-4 py-2 text-[11px]">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
            Save & publish
          </button>
        </div>
      </div>

      {status && (
        <p role="status" className="rounded-xl border border-emerald/25 bg-emerald-mist px-4 py-2.5 text-[11.5px] text-emerald">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-terracotta/30 bg-terracotta/5 px-4 py-2.5 text-[11.5px] text-terracotta">
          {error}
        </p>
      )}

      <Panel title="Store identity and contact" description="Used on invoices, the footer and the storefront contact points.">
        <div className="grid gap-2.5 p-4 sm:grid-cols-2">
          <label className="block">
            <span className="field-label">Store name</span>
            <input
              value={draft.storeName}
              onChange={(event) => setDraft({ ...draft, storeName: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">Logo URL / path</span>
            <input
              dir="ltr"
              value={draft.logoUrl}
              onChange={(event) => setDraft({ ...draft, logoUrl: event.target.value })}
              placeholder="/images/logo.png"
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">WhatsApp</span>
            <input
              dir="ltr"
              value={draft.whatsapp}
              onChange={(event) => setDraft({ ...draft, whatsapp: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">Phone</span>
            <input
              dir="ltr"
              value={draft.phone}
              onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">Email</span>
            <input
              dir="ltr"
              type="email"
              value={draft.email}
              onChange={(event) => setDraft({ ...draft, email: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">Address</span>
            <input
              value={draft.address}
              onChange={(event) => setDraft({ ...draft, address: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="field-label">Opening hours</span>
            <input
              value={draft.openingHours}
              onChange={(event) => setDraft({ ...draft, openingHours: event.target.value })}
              className={textField}
            />
          </label>
        </div>
      </Panel>

      <Panel title="Social links" description="Public profile links. Leave any field empty to hide it.">
        <div className="grid gap-2.5 p-4 sm:grid-cols-2">
          {([
            ['instagram', 'Instagram'],
            ['tiktok', 'TikTok'],
            ['x', 'X / Twitter'],
            ['facebook', 'Facebook'],
            ['snapchat', 'Snapchat'],
          ] as const).map(([key, label]) => (
            <label key={key} className="block">
              <span className="field-label">{label}</span>
              <input
                dir="ltr"
                type="url"
                value={draft.socialLinks[key]}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    socialLinks: { ...draft.socialLinks, [key]: event.target.value },
                  })
                }
                placeholder={`https://${key === 'x' ? 'x.com' : `${key}.com`}/...`}
                className={textField}
              />
            </label>
          ))}
        </div>
      </Panel>

      <Panel title="Search engine title and description" description="Default storefront SEO copy for the home page.">
        <div className="grid gap-2.5 p-4">
          <label className="block">
            <span className="field-label">SEO title</span>
            <input
              value={draft.seoTitle}
              maxLength={200}
              onChange={(event) => setDraft({ ...draft, seoTitle: event.target.value })}
              className={textField}
            />
          </label>
          <label className="block">
            <span className="field-label">SEO description</span>
            <textarea
              value={draft.seoDescription}
              maxLength={500}
              rows={3}
              onChange={(event) => setDraft({ ...draft, seoDescription: event.target.value })}
              className={textField}
            />
          </label>
        </div>
      </Panel>

      <p className="text-[10px] leading-relaxed text-stone">
        Saving writes to Supabase when a staff session exists. Without a session the edit stays on this device and the
        status line says so.
      </p>
    </div>
  );
}
