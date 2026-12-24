import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Lock,
  Plug,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  GUARDED_ACTIONS,
  SAFE_ACTION_OPTIONS,
  automationStatus,
  fetchAseelStatus,
  testAseelConnection,
  useAutomation,
  type AseelStatusResponse,
} from '../../lib/automation';
import { saveAseelAiConfig, useAseelAiConfig } from '../../lib/storeSettings';
import { getStaffRole } from '../../lib/cloud';
import { canManageStoreSettings } from '../../lib/roles.mjs';
import { Field, Panel, Pill } from './ui';

/**
 * Global Aseel Universal AI & automation control panel.
 *
 * Non-secret policy/routing settings are stored globally in Supabase
 * `public.store_settings` (`settings_json.aseelAi`) and enforced for all
 * visitors. API keys live strictly in Vercel server environment variables.
 */
export default function AutomationView() {
  const globalAi = useAseelAiConfig();
  const automation = useAutomation();
  const status = automationStatus(automation);

  const [isAdmin, setIsAdmin] = useState(false);
  const [roleChecked, setRoleChecked] = useState(false);
  const [serverStatus, setServerStatus] = useState<AseelStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const [form, setForm] = useState({
    enabled: globalAi.enabled,
    routingMode: globalAi.routingMode,
    economicalFirst: globalAi.economicalFirst,
    allowEscalation: globalAi.allowEscalation,
    fallbackEnabled: globalAi.fallbackEnabled,
    providerPriority: globalAi.providerPriority,
    disabledProviders: globalAi.disabledProviders,
    preferredProvider: globalAi.preferredProvider,
    preferredModel: globalAi.preferredModel,
    maxReplyChars: globalAi.maxReplyChars,
    maxInputChars: globalAi.maxInputChars,
    dailyRequestLimit: globalAi.dailyRequestLimit,
    monthlyRequestLimit: globalAi.monthlyRequestLimit,
    citeSources: globalAi.citeSources,
    welcomeEn: globalAi.welcomeEn,
    welcomeAr: globalAi.welcomeAr,
    languages: globalAi.languages,
    safeActions: { ...globalAi.safeActions },
  });

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setForm({
      enabled: globalAi.enabled,
      routingMode: globalAi.routingMode,
      economicalFirst: globalAi.economicalFirst,
      allowEscalation: globalAi.allowEscalation,
      fallbackEnabled: globalAi.fallbackEnabled,
      providerPriority: globalAi.providerPriority,
      disabledProviders: globalAi.disabledProviders,
      preferredProvider: globalAi.preferredProvider,
      preferredModel: globalAi.preferredModel,
      maxReplyChars: globalAi.maxReplyChars,
      maxInputChars: globalAi.maxInputChars,
      dailyRequestLimit: globalAi.dailyRequestLimit,
      monthlyRequestLimit: globalAi.monthlyRequestLimit,
      citeSources: globalAi.citeSources,
      welcomeEn: globalAi.welcomeEn,
      welcomeAr: globalAi.welcomeAr,
      languages: globalAi.languages,
      safeActions: { ...globalAi.safeActions },
    });
  }, [globalAi]);

  const refreshStatus = async (discover = false) => {
    setLoadingStatus(true);
    const next = await fetchAseelStatus(discover);
    setServerStatus(next);
    setLoadingStatus(false);
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      const role = await getStaffRole();
      if (!active) return;
      const admin = canManageStoreSettings(role);
      setIsAdmin(admin);
      setRoleChecked(true);
      if (admin) void refreshStatus(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const saveGlobalSettings = async () => {
    if (!isAdmin) return;
    setSaving(true);
    setSaveMessage(null);
    const res = await saveAseelAiConfig(form);
    setSaving(false);
    if (res.ok && res.synced) {
      setSaveMessage({
        ok: true,
        text: `Published globally to Supabase at ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`,
      });
    } else {
      setSaveMessage({
        ok: false,
        text: res.error || 'Could not publish settings.',
      });
    }
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    const started = performance.now();
    const reply = await testAseelConnection();
    const ms = Math.round(performance.now() - started);
    setTesting(false);
    if (reply.ok && reply.answer) {
      setTestResult({
        ok: true,
        message: `OK (${ms} ms) via ${reply.provider ?? 'provider'} / ${reply.model ?? 'model'}${reply.failoverUsed ? ' (failover used)' : ''} — ${reply.answer.length} chars.`,
      });
      void refreshStatus(false);
    } else {
      setTestResult({
        ok: false,
        message: reply.error || 'Connection test failed. Verify provider env vars on Vercel.',
      });
    }
  };

  const toggleLang = (code: 'en' | 'ar' | 'bn') => {
    if (!isAdmin) return;
    const exists = form.languages.includes(code);
    if (exists && form.languages.length === 1) return;
    setForm({
      ...form,
      languages: exists
        ? form.languages.filter((l) => l !== code)
        : [...form.languages, code],
    });
  };

  const toggleProviderDisabled = (providerId: string) => {
    if (!isAdmin) return;
    const exists = form.disabledProviders.includes(providerId);
    setForm({
      ...form,
      disabledProviders: exists
        ? form.disabledProviders.filter((id) => id !== providerId)
        : [...form.disabledProviders, providerId],
    });
  };

  const togglePriority = (providerId: string) => {
    if (!isAdmin) return;
    const exists = form.providerPriority.includes(providerId);
    setForm({
      ...form,
      providerPriority: exists
        ? form.providerPriority.filter((id) => id !== providerId)
        : [...form.providerPriority, providerId],
    });
  };

  const availableModels = serverStatus?.availableModels ?? [];
  const providers = serverStatus?.providers ?? [];
  const configuredCount = serverStatus?.configuredProvidersCount ?? 0;
  const usage = serverStatus?.usage;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-hairline bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={form.enabled ? 'emerald' : 'gold'}>
            {form.enabled ? status.label : 'AI disabled'}
          </Pill>
          <Pill tone={configuredCount > 0 ? 'emerald' : 'gold'}>
            {configuredCount > 0 ? `${configuredCount} provider${configuredCount === 1 ? '' : 's'} active` : 'No active server provider'}
          </Pill>
          <span className="text-[10.5px] text-stone">
            Global Supabase settings (`store_settings.aseelAi`).
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshStatus(true)}
            disabled={!isAdmin || loadingStatus}
            className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loadingStatus ? 'animate-spin' : ''}`} aria-hidden="true" />
            {loadingStatus ? 'Discovering…' : 'Refresh models'}
          </button>
          <button
            type="button"
            onClick={() => void runTest()}
            disabled={!isAdmin || testing || !form.enabled}
            className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-50"
          >
            <Plug className="h-3 w-3" aria-hidden="true" />
            {testing ? 'Testing…' : 'Test connection'}
          </button>
        </div>
      </div>

      {roleChecked && !isAdmin && (
        <div role="alert" className="rounded-2xl border border-gold/40 bg-sand/70 px-4 py-3 text-[11px] text-stone">
          Read-only view: only an authenticated <strong>Admin</strong> account can modify and publish global Aseel AI settings.
        </div>
      )}

      {testResult && (
        <p
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-[11px] leading-relaxed ${
            testResult.ok
              ? 'border-emerald/25 bg-emerald-mist text-emerald'
              : 'border-gold/40 bg-sand/70 text-stone'
          }`}
        >
          {testResult.message}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel
          title="Engine & routing policy"
          description="Applies globally to all visitors. Aseel enforces PawNest-only domain, promo confidentiality, and privacy rules on the server."
        >
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <label className="flex items-start justify-between gap-3 rounded-2xl border border-hairline px-4 py-3 sm:col-span-2">
              <div>
                <p className="text-[12px] font-bold text-ink">Enable Aseel Universal AI</p>
                <p className="mt-0.5 text-[10.5px] text-stone">
                  When off, Aseel replies from local PawNest catalogue, showroom and KB records only.
                </p>
              </div>
              <input
                type="checkbox"
                checked={form.enabled}
                disabled={!isAdmin}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                className="mt-1 h-4 w-4 accent-emerald"
              />
            </label>

            {(['auto', 'manual'] as const).map((mode) => {
              const active = form.routingMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={!isAdmin}
                  aria-pressed={active}
                  onClick={() => setForm({ ...form, routingMode: mode })}
                  className={`rounded-2xl border px-4 py-3 text-start transition disabled:opacity-60 ${
                    active ? 'border-emerald bg-emerald-mist' : 'border-hairline bg-white hover:border-emerald/40'
                  }`}
                >
                  <span className="flex items-center gap-2 text-[12px] font-bold text-ink">
                    {active ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald" aria-hidden="true" />
                    ) : (
                      <span className="h-3.5 w-3.5 rounded-full border border-hairline" aria-hidden="true" />
                    )}
                    {mode === 'auto' ? 'Auto smart routing' : 'Manual preferred model'}
                  </span>
                  <span className="mt-1 block text-[10.5px] leading-relaxed text-stone">
                    {mode === 'auto'
                      ? 'Automatically picks an available multilingual model, preferring economical tiers first.'
                      : 'Tries your chosen provider/model first, with optional failover if unavailable.'}
                  </span>
                </button>
              );
            })}

            {form.routingMode === 'manual' && (
              <>
                <Field label="Preferred provider" hint="Must be configured on Vercel env vars.">
                  <select
                    value={form.preferredProvider}
                    disabled={!isAdmin}
                    onChange={(e) => setForm({ ...form, preferredProvider: e.target.value, preferredModel: '' })}
                    className="input-field text-[11.5px]"
                  >
                    <option value="">Any configured provider</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.configured ? '(configured)' : '(not set)'}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Preferred model" hint="Only verified non-deprecated models are accepted.">
                  <select
                    value={form.preferredModel}
                    disabled={!isAdmin}
                    onChange={(e) => setForm({ ...form, preferredModel: e.target.value })}
                    className="input-field font-mono text-[11px]"
                  >
                    <option value="">Automatic choice</option>
                    {availableModels
                      .filter((m) => !form.preferredProvider || m.provider === form.preferredProvider)
                      .map((m) => (
                        <option key={`${m.provider}:${m.id}`} value={m.id}>
                          {m.id} ({m.costTier})
                        </option>
                      ))}
                  </select>
                </Field>
              </>
            )}

            <div className="space-y-2.5 sm:col-span-2">
              <label className="flex items-start gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  checked={form.economicalFirst}
                  disabled={!isAdmin}
                  onChange={(e) => setForm({ ...form, economicalFirst: e.target.checked })}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                />
                <span>
                  <strong>Economical-first routing</strong> — prioritize lower-cost models for everyday questions.
                </span>
              </label>
              <label className="flex items-start gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  checked={form.allowEscalation}
                  disabled={!isAdmin}
                  onChange={(e) => setForm({ ...form, allowEscalation: e.target.checked })}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                />
                <span>
                  <strong>Allow complex escalation</strong> — allow standard-tier models for multi-part comparisons when economical-first is off.
                </span>
              </label>
              <label className="flex items-start gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  checked={form.fallbackEnabled}
                  disabled={!isAdmin}
                  onChange={(e) => setForm({ ...form, fallbackEnabled: e.target.checked })}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                />
                <span>
                  <strong>Automatic failover</strong> — switch to the next eligible model/provider on rate limits or outages while keeping all policy guards.
                </span>
              </label>
              <label className="flex items-start gap-2 text-[11px] text-ink">
                <input
                  type="checkbox"
                  checked={form.citeSources}
                  disabled={!isAdmin}
                  onChange={(e) => setForm({ ...form, citeSources: e.target.checked })}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                />
                <span>
                  <strong>Cite public sources</strong> — reference PawNest catalogue, delivery zones, FAQs or care guides.
                </span>
              </label>
            </div>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel
            title="Configured providers"
            description="Detected from server environment variables only. No secrets are ever shown or stored here."
          >
            {providers.length === 0 ? (
              <p className="px-5 py-4 text-[11px] text-stone">
                {serverStatus?.error || (isAdmin ? 'Status unavailable — ensure /api/aseel-ai is deployed.' : 'Admin authorization required to view provider status.')}
              </p>
            ) : (
              <ul className="divide-y divide-hairline">
                {providers.map((provider) => {
                  const isDisabled = form.disabledProviders.includes(provider.id);
                  const priorityIndex = form.providerPriority.indexOf(provider.id);
                  return (
                    <li key={provider.id} className="space-y-2 px-5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold text-ink">{provider.name}</p>
                          <p className="font-mono text-[9.5px] text-stone">
                            Env: {provider.envVars.join(', ')}
                          </p>
                        </div>
                        <Pill tone={provider.configured && !isDisabled ? 'emerald' : 'gold'}>
                          {isDisabled ? 'Disabled' : provider.configured ? 'Configured' : 'Not set'}
                        </Pill>
                      </div>
                      {isAdmin && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleProviderDisabled(provider.id)}
                            className="rounded-full border border-hairline px-2.5 py-0.5 text-[10px] font-semibold text-stone transition hover:border-emerald hover:text-emerald"
                          >
                            {isDisabled ? 'Re-enable' : 'Disable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePriority(provider.id)}
                            className="rounded-full border border-hairline px-2.5 py-0.5 text-[10px] font-semibold text-stone transition hover:border-emerald hover:text-emerald"
                          >
                            {priorityIndex >= 0 ? `Priority #${priorityIndex + 1} (remove)` : 'Add to priority'}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel
            title="Usage & budget status"
            description="Atomic reservations run per serverless instance. Not a hard distributed spending cap."
          >
            <div className="space-y-2 p-5 text-[11px] text-stone">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <Activity className="h-3.5 w-3.5 text-emerald" aria-hidden="true" />
                  Requests today
                </span>
                <span className="font-mono text-ink">
                  {usage ? `${usage.dailyRequests} / ${form.dailyRequestLimit}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Requests this month</span>
                <span className="font-mono text-ink">
                  {usage ? `${usage.monthlyRequests} / ${form.monthlyRequestLimit}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Provider attempts (failed)</span>
                <span className="font-mono text-ink">
                  {usage ? `${usage.totalProviderAttempts ?? 0} (${usage.failedAttempts ?? 0})` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Tokens tracked (day / month)</span>
                <span className="font-mono text-ink">
                  {usage ? `${usage.dailyTokens} / ${usage.monthlyTokens}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-hairline pt-2">
                <span>Estimated cost</span>
                <span className="text-[10.5px] text-stone">Verify in provider dashboard</span>
              </div>
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel
          title="Limits, welcome copy & languages"
          description="Public-safe values delivered to customer browsers via store settings."
        >
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <Field label="Max reply characters" hint="200–2000">
              <input
                type="number"
                min={200}
                max={2000}
                step={50}
                disabled={!isAdmin}
                value={form.maxReplyChars}
                onChange={(e) => setForm({ ...form, maxReplyChars: Number(e.target.value) })}
                className="input-field text-[12px]"
              />
            </Field>
            <Field label="Max input characters" hint="100–1000">
              <input
                type="number"
                min={100}
                max={1000}
                step={50}
                disabled={!isAdmin}
                value={form.maxInputChars}
                onChange={(e) => setForm({ ...form, maxInputChars: Number(e.target.value) })}
                className="input-field text-[12px]"
              />
            </Field>
            <Field label="Daily request cap" hint="10–50,000">
              <input
                type="number"
                min={10}
                max={50000}
                disabled={!isAdmin}
                value={form.dailyRequestLimit}
                onChange={(e) => setForm({ ...form, dailyRequestLimit: Number(e.target.value) })}
                className="input-field text-[12px]"
              />
            </Field>
            <Field label="Monthly request cap" hint="100–500,000">
              <input
                type="number"
                min={100}
                max={500000}
                disabled={!isAdmin}
                value={form.monthlyRequestLimit}
                onChange={(e) => setForm({ ...form, monthlyRequestLimit: Number(e.target.value) })}
                className="input-field text-[12px]"
              />
            </Field>
            <Field label="Public welcome (English)" className="sm:col-span-2">
              <textarea
                rows={2}
                disabled={!isAdmin}
                value={form.welcomeEn}
                onChange={(e) => setForm({ ...form, welcomeEn: e.target.value })}
                className="input-field text-[11.5px]"
              />
            </Field>
            <Field label="Public welcome (Arabic)" className="sm:col-span-2">
              <textarea
                rows={2}
                dir="rtl"
                disabled={!isAdmin}
                value={form.welcomeAr}
                onChange={(e) => setForm({ ...form, welcomeAr: e.target.value })}
                className="input-field text-[11.5px]"
              />
            </Field>
            <div className="sm:col-span-2">
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-stone">
                Active policy languages
              </p>
              <div className="flex flex-wrap gap-2">
                {(['en', 'ar', 'bn'] as const).map((code) => {
                  const active = form.languages.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => toggleLang(code)}
                      className={`rounded-full border px-3 py-1 text-[10.5px] font-semibold uppercase transition ${
                        active
                          ? 'border-emerald bg-emerald text-ivory'
                          : 'border-hairline bg-white text-stone'
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-5 py-3">
            <span className={`text-[10.5px] ${saveMessage?.ok ? 'text-emerald' : 'text-stone'}`}>
              {saveMessage?.text ||
                (globalAi.updatedAt
                  ? `Last published ${new Date(globalAi.updatedAt).toLocaleString('en-GB')}`
                  : 'Using safe defaults until published by Admin.')}
            </span>
            <button
              type="button"
              disabled={!isAdmin || saving}
              onClick={() => void saveGlobalSettings()}
              className="btn-primary px-4 py-2 text-[11px] disabled:opacity-50"
            >
              {saving ? 'Publishing…' : 'Publish global AI settings'}
            </button>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="Safe actions" description="Local-first actions Aseel may prepare for visitors.">
            <ul className="divide-y divide-hairline">
              {SAFE_ACTION_OPTIONS.map((option) => {
                const on = form.safeActions[option.key];
                return (
                  <li key={option.key} className="flex items-start justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-semibold text-ink">{option.label}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-stone">{option.hint}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      disabled={!isAdmin}
                      aria-checked={on}
                      aria-label={`${option.label}: ${on ? 'on' : 'off'}`}
                      onClick={() =>
                        setForm({
                          ...form,
                          safeActions: { ...form.safeActions, [option.key]: !on },
                        })
                      }
                      className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${
                        on ? 'bg-emerald' : 'bg-hairline'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                          on ? 'start-[22px]' : 'start-0.5'
                        }`}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel title="Guarded actions" description="Locked in code and server policy.">
            <ul className="divide-y divide-hairline">
              {GUARDED_ACTIONS.map((action) => (
                <li key={action.label} className="flex items-start gap-2.5 px-5 py-3">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-ink">{action.label}</p>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-stone">{action.reason}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="flex items-start gap-2 border-t border-hairline px-5 py-3 text-[10px] leading-relaxed text-stone">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
              Promo codes, private orders, customer PII and API keys are never sent to AI models or exposed here.
            </p>
          </Panel>
        </div>
      </div>

      {availableModels.length > 0 && (
        <Panel
          title="Available verified models"
          description="Only models matching currently configured server providers are listed. Deprecated models are excluded."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-start text-[11px]">
              <thead className="border-b border-hairline bg-ivory text-[9.5px] uppercase tracking-[0.12em] text-stone">
                <tr>
                  <th className="px-4 py-2.5 text-start">Model</th>
                  <th className="px-4 py-2.5 text-start">Provider</th>
                  <th className="px-4 py-2.5 text-start">Tier</th>
                  <th className="px-4 py-2.5 text-start">Discovery</th>
                  <th className="px-4 py-2.5 text-start">Languages</th>
                  <th className="px-4 py-2.5 text-start">Pricing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {availableModels.map((m) => (
                  <tr key={`${m.provider}:${m.id}`}>
                    <td className="px-4 py-2.5 font-mono text-[10.5px] text-ink">{m.id}</td>
                    <td className="px-4 py-2.5 text-stone">{m.provider}</td>
                    <td className="px-4 py-2.5">
                      <Pill tone={m.costTier === 'economical' ? 'emerald' : 'gold'}>{m.costTier}</Pill>
                    </td>
                    <td className="px-4 py-2.5">
                      <Pill tone={m.liveConfirmed ? 'emerald' : 'gold'}>
                        {m.liveConfirmed ? 'Live-verified' : 'Unverified'}
                      </Pill>
                    </td>
                    <td className="px-4 py-2.5 uppercase text-stone">{m.supportedLanguages.join(', ')}</td>
                    <td className="px-4 py-2.5 text-stone">
                      {m.pricingVerified ? 'Verified' : 'See provider dashboard'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="flex items-start gap-2 border-t border-hairline px-5 py-3 text-[10px] text-stone">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
            Configure server-only keys in Vercel Environment Variables (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`). Never prefix AI keys with `VITE_`.
          </p>
        </Panel>
      )}
    </div>
  );
}
