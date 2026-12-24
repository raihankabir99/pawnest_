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
import { useLocale } from '../../context/LocaleContext';
import { Field, Panel, Pill } from './ui';
import { localizeError, type Bilingual } from './adminMessages';

/**
 * Global Aseel Universal AI & automation control panel.
 *
 * Non-secret policy/routing settings are stored globally in Supabase
 * `public.store_settings` (`settings_json.aseelAi`) and enforced for all
 * visitors. API keys live strictly in Vercel server environment variables.
 */
export default function AutomationView() {
  const { L, lang } = useLocale();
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
      const time = new Date().toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setSaveMessage({
        ok: true,
        text: L({
          en: `Published globally to Supabase at ${time}.`,
          ar: `تم النشر في Supabase للجميع الساعة ${time}.`,
        }),
      });
    } else {
      setSaveMessage({
        ok: false,
        text: localizeError(res.error, { en: 'Could not publish settings.', ar: 'تعذّر نشر الإعدادات.' }, L),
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
        message: L({
          en: `OK (${ms} ms) via ${reply.provider ?? 'provider'} / ${reply.model ?? 'model'}${reply.failoverUsed ? ' (failover used)' : ''} — ${reply.answer.length} chars.`,
          ar: `نجح الاختبار (${ms} مللي ثانية) عبر ${reply.provider ?? 'المزوّد'} / ${reply.model ?? 'النموذج'}${reply.failoverUsed ? ' (مع التحويل الاحتياطي)' : ''} — ${reply.answer.length} حرفًا.`,
        }),
      });
      void refreshStatus(false);
    } else {
      setTestResult({
        ok: false,
        message: localizeError(
          reply.error,
          {
            en: 'Connection test failed. Verify provider env vars on Vercel.',
            ar: 'فشل اختبار الاتصال. تحقق من متغيرات المزوّد في Vercel.',
          },
          L,
        ),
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

  const statusLabel =
    status.label === 'AI engine enabled'
      ? L({ en: 'AI engine enabled', ar: 'محرك الذكاء الاصطناعي مفعّل' })
      : status.label === 'AI endpoint invalid'
        ? L({ en: 'AI endpoint invalid', ar: 'رابط خدمة الذكاء الاصطناعي غير صالح' })
        : L({ en: 'Grounded only', ar: 'ردود من مصادر المتجر فقط' });

  const safeActionCopy: Record<string, { label: Bilingual; hint: Bilingual }> = {
    inquiryDraft: {
      label: { en: 'Save an unanswered chat as an inquiry draft', ar: 'حفظ محادثة دون رد كمسودة استفسار' },
      hint: {
        en: 'Writes the question and the last messages into the desk as a new inquiry until a member of staff follows up.',
        ar: 'يكتب السؤال وآخر الرسائل في مكتب الخدمة كاستفسار جديد إلى أن يتابعه أحد الموظفين.',
      },
    },
    visitSlots: {
      label: { en: 'Check a proposed visit slot', ar: 'التحقق من موعد زيارة مقترح' },
      hint: {
        en: 'Compares the date a visitor asks about with the showroom’s own hours table. Nothing is ever reserved.',
        ar: 'يقارن التاريخ الذي يسأل عنه الزائر بجدول ساعات المعرض. ولا يتم أي حجز.',
      },
    },
    missLogging: {
      label: { en: 'Log and group unanswered questions', ar: 'تسجيل الأسئلة دون رد وتجميعها' },
      hint: {
        en: 'Groups the same question however it is phrased, so the desk can turn it into a knowledge-base answer.',
        ar: 'يجمع السؤال نفسه مهما اختلفت صياغته، ليتمكن مكتب الخدمة من تحويله إلى رد في قاعدة المعرفة.',
      },
    },
    whatsappHandoff: {
      label: { en: 'Prepare the WhatsApp handoff', ar: 'تحضير التحويل إلى واتساب' },
      hint: {
        en: 'Builds the message with the question, recent chat and page. The visitor still presses send on their own phone.',
        ar: 'يجهّز الرسالة مع السؤال وآخر المحادثة والصفحة. ويبقى على الزائر الضغط على زر الإرسال في هاتفه.',
      },
    },
  };

  const guardedCopy: Record<string, { label: Bilingual; reason: Bilingual }> = {
    'Send WhatsApp messages to a customer': {
      label: { en: 'Send WhatsApp messages to a customer', ar: 'إرسال رسائل واتساب إلى العميل' },
      reason: {
        en: 'Outbound messaging runs server-side after a staff action, so a visitor can never trigger a message from the shop.',
        ar: 'تُرسل الرسائل من الخادم بعد إجراء من الموظف، لذلك لا يستطيع الزائر أبدًا إطلاق رسالة من المتجر.',
      },
    },
    'Confirm stock, price or availability': {
      label: { en: 'Confirm stock, price or availability', ar: 'تأكيد المخزون أو السعر أو التوفر' },
      reason: {
        en: 'Aseel may quote the catalogue and say a specialist confirms it — it may never promise a piece is held.',
        ar: 'يمكن لأصيل ذكر ما في الكتالوج وأن يوضح أن موظفًا مختصًا يؤكد الطلب — ولا يَعِد أبدًا بحجز القطعة.',
      },
    },
    'Confirm or change an order': {
      label: { en: 'Confirm or change an order', ar: 'تأكيد الطلب أو تعديله' },
      reason: {
        en: 'Order status changes need the signed-in staff session; the storefront only drafts the intent.',
        ar: 'تغيير حالة الطلب يتطلب جلسة دخول الموظف؛ والمتجر يجهّز الطلب فقط.',
      },
    },
    'Reveal promo codes or private customer data': {
      label: { en: 'Reveal promo codes or private customer data', ar: 'إفشاء أكواد الخصم أو بيانات العملاء الخاصة' },
      reason: {
        en: 'Blocked in code on both client and server before any AI provider is contacted.',
        ar: 'محجوب في الكود على العميل والخادم قبل الاتصال بأي مزوّد ذكاء اصطناعي.',
      },
    },
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-hairline bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={form.enabled ? 'emerald' : 'gold'}>
            {form.enabled ? statusLabel : L({ en: 'AI disabled', ar: 'الذكاء الاصطناعي معطّل' })}
          </Pill>
          <Pill tone={configuredCount > 0 ? 'emerald' : 'gold'}>
            {configuredCount > 0
              ? L({
                  en: `${configuredCount} provider${configuredCount === 1 ? '' : 's'} active`,
                  ar:
                    configuredCount === 1
                      ? 'مزوّد واحد مفعّل'
                      : configuredCount === 2
                        ? 'مزوّدان مفعّلان'
                        : `${configuredCount} مزوّدين مفعّلين`,
                })
              : L({ en: 'No active server provider', ar: 'لا يوجد مزوّد مفعّل على الخادم' })}
          </Pill>
          <span className="text-[10.5px] text-stone">
            {L({
              en: 'Global Supabase settings (`store_settings.aseelAi`).',
              ar: 'إعدادات عامة في Supabase (`store_settings.aseelAi`).',
            })}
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
            {loadingStatus
              ? L({ en: 'Discovering…', ar: 'جارٍ البحث…' })
              : L({ en: 'Refresh models', ar: 'تحديث النماذج' })}
          </button>
          <button
            type="button"
            onClick={() => void runTest()}
            disabled={!isAdmin || testing || !form.enabled}
            className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-50"
          >
            <Plug className="h-3 w-3" aria-hidden="true" />
            {testing
              ? L({ en: 'Testing…', ar: 'جارٍ الاختبار…' })
              : L({ en: 'Test connection', ar: 'اختبار الاتصال' })}
          </button>
        </div>
      </div>

      {roleChecked && !isAdmin && (
        <div role="alert" className="rounded-2xl border border-gold/40 bg-sand/70 px-4 py-3 text-[11px] text-stone">
          {L({
            en: 'Read-only view: only an authenticated Admin account can modify and publish global Aseel AI settings.',
            ar: 'عرض للقراءة فقط: لا يمكن تعديل إعدادات أصيل للذكاء الاصطناعي العامة ونشرها إلا من حساب المسؤول المسجّل الدخول.',
          })}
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
          title={L({ en: 'Engine & routing policy', ar: 'المحرك وسياسة التوجيه' })}
          description={L({
            en: 'Applies globally to all visitors. Aseel enforces PawNest-only domain, promo confidentiality, and privacy rules on the server.',
            ar: 'يُطبّق على جميع الزوار. ويفرض أصيل على الخادم قواعد قصر النطاق على PawNest وسرية العروض والخصوصية.',
          })}
        >
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <label className="flex items-start justify-between gap-3 rounded-2xl border border-hairline px-4 py-3 sm:col-span-2">
              <div>
                <p className="text-[12px] font-bold text-ink">
                  {L({ en: 'Enable Aseel Universal AI', ar: 'تفعيل الذكاء الاصطناعي لأصيل' })}
                </p>
                <p className="mt-0.5 text-[10.5px] text-stone">
                  {L({
                    en: 'When off, Aseel replies from local PawNest catalogue, showroom and KB records only.',
                    ar: 'عند الإيقاف، يجيب أصيل من كتالوج PawNest المحلي وسجلات المعرض وقاعدة المعرفة فقط.',
                  })}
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
                    {mode === 'auto'
                      ? L({ en: 'Auto smart routing', ar: 'توجيه ذكي تلقائي' })
                      : L({ en: 'Manual preferred model', ar: 'نموذج مفضّل يدوي' })}
                  </span>
                  <span className="mt-1 block text-[10.5px] leading-relaxed text-stone">
                    {mode === 'auto'
                      ? L({
                          en: 'Automatically picks an available multilingual model, preferring economical tiers first.',
                          ar: 'يختار تلقائيًا نموذجًا متعدد اللغات متاحًا، مع تفضيل الفئات الأقل تكلفة أولًا.',
                        })
                      : L({
                          en: 'Tries your chosen provider/model first, with optional failover if unavailable.',
                          ar: 'يجرّب المزوّد أو النموذج الذي اخترته أولًا، مع إمكانية التحويل الاحتياطي عند عدم توفره.',
                        })}
                  </span>
                </button>
              );
            })}

            {form.routingMode === 'manual' && (
              <>
                <Field
                  label={L({ en: 'Preferred provider', ar: 'المزوّد المفضّل' })}
                  hint={L({
                    en: 'Must be configured on Vercel env vars.',
                    ar: 'يجب ضبطه في متغيرات البيئة على Vercel.',
                  })}
                >
                  <select
                    value={form.preferredProvider}
                    disabled={!isAdmin}
                    onChange={(e) => setForm({ ...form, preferredProvider: e.target.value, preferredModel: '' })}
                    className="input-field text-[11.5px]"
                  >
                    <option value="">{L({ en: 'Any configured provider', ar: 'أي مزوّد مهيأ' })}</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}{' '}
                        {p.configured
                          ? L({ en: '(configured)', ar: '(مهيأ)' })
                          : L({ en: '(not set)', ar: '(غير مضبوط)' })}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label={L({ en: 'Preferred model', ar: 'النموذج المفضّل' })}
                  hint={L({
                    en: 'Only verified non-deprecated models are accepted.',
                    ar: 'لا تُقبل إلا النماذج الموثقة غير الملغاة.',
                  })}
                >
                  <select
                    value={form.preferredModel}
                    disabled={!isAdmin}
                    onChange={(e) => setForm({ ...form, preferredModel: e.target.value })}
                    dir="ltr"
                    className="input-field font-mono text-[11px]"
                  >
                    <option value="">{L({ en: 'Automatic choice', ar: 'اختيار تلقائي' })}</option>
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
                  <strong>{L({ en: 'Economical-first routing', ar: 'التوجيه نحو الأقل تكلفة أولًا' })}</strong>{' '}
                  {L({
                    en: '— prioritize lower-cost models for everyday questions.',
                    ar: '— إعطاء الأولوية للنماذج الأقل تكلفة في الأسئلة اليومية.',
                  })}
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
                  <strong>{L({ en: 'Allow complex escalation', ar: 'السماح بالتصعيد للأسئلة المعقدة' })}</strong>{' '}
                  {L({
                    en: '— allow standard-tier models for multi-part comparisons when economical-first is off.',
                    ar: '— السماح بنماذج الفئة القياسية للمقارنات متعددة الأجزاء عند إيقاف خيار الأقل تكلفة أولًا.',
                  })}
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
                  <strong>{L({ en: 'Automatic failover', ar: 'التحويل الاحتياطي التلقائي' })}</strong>{' '}
                  {L({
                    en: '— switch to the next eligible model/provider on rate limits or outages while keeping all policy guards.',
                    ar: '— الانتقال إلى النموذج أو المزوّد التالي المؤهل عند تجاوز الحدود أو انقطاع الخدمة مع الحفاظ على جميع ضوابط السياسة.',
                  })}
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
                  <strong>{L({ en: 'Cite public sources', ar: 'ذكر المصادر العامة' })}</strong>{' '}
                  {L({
                    en: '— reference PawNest catalogue, delivery zones, FAQs or care guides.',
                    ar: '— الإشارة إلى كتالوج PawNest أو مناطق التوصيل أو الأسئلة الشائعة أو أدلة العناية.',
                  })}
                </span>
              </label>
            </div>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel
            title={L({ en: 'Configured providers', ar: 'المزوّدون المهيأون' })}
            description={L({
              en: 'Detected from server environment variables only. No secrets are ever shown or stored here.',
              ar: 'تُكتشف من متغيرات بيئة الخادم فقط. ولا تُعرض أو تُحفظ هنا أي مفاتيح سرية.',
            })}
          >
            {providers.length === 0 ? (
              <p className="px-5 py-4 text-[11px] text-stone">
                {serverStatus?.error
                  ? localizeError(
                      serverStatus.error,
                      { en: 'Status unavailable.', ar: 'الحالة غير متاحة.' },
                      L,
                    )
                  : isAdmin
                    ? L({
                        en: 'Status unavailable — ensure /api/aseel-ai is deployed.',
                        ar: 'الحالة غير متاحة — تأكد من نشر /api/aseel-ai.',
                      })
                    : L({
                        en: 'Admin authorization required to view provider status.',
                        ar: 'يلزم تسجيل دخول المسؤول لعرض حالة المزوّدين.',
                      })}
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
                          <p dir="ltr" className="font-mono text-[9.5px] text-stone">
                            {L({ en: 'Env', ar: 'المتغيرات' })}: {provider.envVars.join(', ')}
                          </p>
                        </div>
                        <Pill tone={provider.configured && !isDisabled ? 'emerald' : 'gold'}>
                          {isDisabled
                            ? L({ en: 'Disabled', ar: 'معطّل' })
                            : provider.configured
                              ? L({ en: 'Configured', ar: 'مهيأ' })
                              : L({ en: 'Not set', ar: 'غير مضبوط' })}
                        </Pill>
                      </div>
                      {isAdmin && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleProviderDisabled(provider.id)}
                            className="rounded-full border border-hairline px-2.5 py-0.5 text-[10px] font-semibold text-stone transition hover:border-emerald hover:text-emerald"
                          >
                            {isDisabled
                              ? L({ en: 'Re-enable', ar: 'إعادة التفعيل' })
                              : L({ en: 'Disable', ar: 'تعطيل' })}
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePriority(provider.id)}
                            className="rounded-full border border-hairline px-2.5 py-0.5 text-[10px] font-semibold text-stone transition hover:border-emerald hover:text-emerald"
                          >
                            {priorityIndex >= 0
                              ? L({
                                  en: `Priority #${priorityIndex + 1} (remove)`,
                                  ar: `الأولوية رقم ${priorityIndex + 1} (إزالة)`,
                                })
                              : L({ en: 'Add to priority', ar: 'إضافة إلى الأولوية' })}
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
            title={L({ en: 'Usage & budget status', ar: 'الاستخدام وحالة الميزانية' })}
            description={L({
              en: 'Atomic reservations run per serverless instance. Not a hard distributed spending cap.',
              ar: 'تُنفَّذ الحجوزات الذرية لكل نسخة خادم. وهي ليست حدًا صارمًا موزعًا للإنفاق.',
            })}
          >
            <div className="space-y-2 p-5 text-[11px] text-stone">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <Activity className="h-3.5 w-3.5 text-emerald" aria-hidden="true" />
                  {L({ en: 'Requests today', ar: 'طلبات اليوم' })}
                </span>
                <span dir="ltr" className="font-mono text-ink">
                  {usage ? `${usage.dailyRequests} / ${form.dailyRequestLimit}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{L({ en: 'Requests this month', ar: 'طلبات هذا الشهر' })}</span>
                <span dir="ltr" className="font-mono text-ink">
                  {usage ? `${usage.monthlyRequests} / ${form.monthlyRequestLimit}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{L({ en: 'Provider attempts (failed)', ar: 'محاولات المزوّد (الفاشلة)' })}</span>
                <span dir="ltr" className="font-mono text-ink">
                  {usage ? `${usage.totalProviderAttempts ?? 0} (${usage.failedAttempts ?? 0})` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{L({ en: 'Tokens tracked (day / month)', ar: 'الرموز المحتسبة (يوم / شهر)' })}</span>
                <span dir="ltr" className="font-mono text-ink">
                  {usage ? `${usage.dailyTokens} / ${usage.monthlyTokens}` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-hairline pt-2">
                <span>{L({ en: 'Estimated cost', ar: 'التكلفة التقديرية' })}</span>
                <span className="text-[10.5px] text-stone">
                  {L({ en: 'Verify in provider dashboard', ar: 'تحقق في لوحة المزوّد' })}
                </span>
              </div>
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel
          title={L({ en: 'Limits, welcome copy & languages', ar: 'الحدود ونص الترحيب واللغات' })}
          description={L({
            en: 'Public-safe values delivered to customer browsers via store settings.',
            ar: 'قيم عامة آمنة تُرسل إلى متصفحات العملاء عبر إعدادات المتجر.',
          })}
        >
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <Field label={L({ en: 'Max reply characters', ar: 'أقصى عدد أحرف للرد' })} hint="200–2000">
              <input
                type="number"
                dir="ltr"
                min={200}
                max={2000}
                step={50}
                disabled={!isAdmin}
                value={form.maxReplyChars}
                onChange={(e) => setForm({ ...form, maxReplyChars: Number(e.target.value) })}
                className="input-field text-[12px]"
              />
            </Field>
            <Field label={L({ en: 'Max input characters', ar: 'أقصى عدد أحرف للسؤال' })} hint="100–1000">
              <input
                type="number"
                dir="ltr"
                min={100}
                max={1000}
                step={50}
                disabled={!isAdmin}
                value={form.maxInputChars}
                onChange={(e) => setForm({ ...form, maxInputChars: Number(e.target.value) })}
                className="input-field text-[12px]"
              />
            </Field>
            <Field label={L({ en: 'Daily request cap', ar: 'الحد اليومي للطلبات' })} hint="10–50,000">
              <input
                type="number"
                dir="ltr"
                min={10}
                max={50000}
                disabled={!isAdmin}
                value={form.dailyRequestLimit}
                onChange={(e) => setForm({ ...form, dailyRequestLimit: Number(e.target.value) })}
                className="input-field text-[12px]"
              />
            </Field>
            <Field label={L({ en: 'Monthly request cap', ar: 'الحد الشهري للطلبات' })} hint="100–500,000">
              <input
                type="number"
                dir="ltr"
                min={100}
                max={500000}
                disabled={!isAdmin}
                value={form.monthlyRequestLimit}
                onChange={(e) => setForm({ ...form, monthlyRequestLimit: Number(e.target.value) })}
                className="input-field text-[12px]"
              />
            </Field>
            <Field label={L({ en: 'Public welcome (English)', ar: 'نص الترحيب العام (بالإنجليزية)' })} className="sm:col-span-2">
              <textarea
                rows={2}
                dir="ltr"
                disabled={!isAdmin}
                value={form.welcomeEn}
                onChange={(e) => setForm({ ...form, welcomeEn: e.target.value })}
                className="input-field text-[11.5px]"
              />
            </Field>
            <Field label={L({ en: 'Public welcome (Arabic)', ar: 'نص الترحيب العام (بالعربية)' })} className="sm:col-span-2">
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
                {L({ en: 'Active policy languages', ar: 'لغات السياسة المفعّلة' })}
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
                  ? L({
                      en: `Last published ${new Date(globalAi.updatedAt).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB')}`,
                      ar: `آخر نشر ${new Date(globalAi.updatedAt).toLocaleString('ar-SA-u-nu-latn')}`,
                    })
                  : L({
                      en: 'Using safe defaults until published by Admin.',
                      ar: 'تُستخدم الإعدادات الافتراضية الآمنة إلى أن ينشرها المسؤول.',
                    }))}
            </span>
            <button
              type="button"
              disabled={!isAdmin || saving}
              onClick={() => void saveGlobalSettings()}
              className="btn-primary px-4 py-2 text-[11px] disabled:opacity-50"
            >
              {saving
                ? L({ en: 'Publishing…', ar: 'جارٍ النشر…' })
                : L({ en: 'Publish global AI settings', ar: 'نشر إعدادات الذكاء الاصطناعي العامة' })}
            </button>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel
            title={L({ en: 'Safe actions', ar: 'الإجراءات الآمنة' })}
            description={L({
              en: 'Local-first actions Aseel may prepare for visitors.',
              ar: 'إجراءات محلية أولًا يمكن لأصيل تجهيزها للزوار.',
            })}
          >
            <ul className="divide-y divide-hairline">
              {SAFE_ACTION_OPTIONS.map((option) => {
                const on = form.safeActions[option.key];
                const copy = safeActionCopy[option.key];
                const label = copy ? L(copy.label) : option.label;
                const hint = copy ? L(copy.hint) : option.hint;
                return (
                  <li key={option.key} className="flex items-start justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-semibold text-ink">{label}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-stone">{hint}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      disabled={!isAdmin}
                      aria-checked={on}
                      aria-label={`${label}: ${on ? L({ en: 'on', ar: 'مفعّل' }) : L({ en: 'off', ar: 'متوقف' })}`}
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

          <Panel
            title={L({ en: 'Guarded actions', ar: 'الإجراءات المحمية' })}
            description={L({ en: 'Locked in code and server policy.', ar: 'مقفلة في الكود وسياسة الخادم.' })}
          >
            <ul className="divide-y divide-hairline">
              {GUARDED_ACTIONS.map((action) => {
                const copy = guardedCopy[action.label];
                return (
                  <li key={action.label} className="flex items-start gap-2.5 px-5 py-3">
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-ink">
                        {copy ? L(copy.label) : action.label}
                      </p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-stone">
                        {copy ? L(copy.reason) : action.reason}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="flex items-start gap-2 border-t border-hairline px-5 py-3 text-[10px] leading-relaxed text-stone">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
              {L({
                en: 'Promo codes, private orders, customer PII and API keys are never sent to AI models or exposed here.',
                ar: 'لا تُرسل أكواد الخصم أو الطلبات الخاصة أو البيانات الشخصية للعملاء أو مفاتيح API إلى نماذج الذكاء الاصطناعي ولا تُعرض هنا.',
              })}
            </p>
          </Panel>
        </div>
      </div>

      {availableModels.length > 0 && (
        <Panel
          title={L({ en: 'Available verified models', ar: 'النماذج الموثقة المتاحة' })}
          description={L({
            en: 'Only models matching currently configured server providers are listed. Deprecated models are excluded.',
            ar: 'تُعرض فقط النماذج المطابقة لمزوّدي الخادم المهيأين حاليًا. ولا تُدرج النماذج الملغاة.',
          })}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-start text-[11px]">
              <thead className="border-b border-hairline bg-ivory text-[9.5px] uppercase tracking-[0.12em] text-stone">
                <tr>
                  <th className="px-4 py-2.5 text-start">{L({ en: 'Model', ar: 'النموذج' })}</th>
                  <th className="px-4 py-2.5 text-start">{L({ en: 'Provider', ar: 'المزوّد' })}</th>
                  <th className="px-4 py-2.5 text-start">{L({ en: 'Tier', ar: 'الفئة' })}</th>
                  <th className="px-4 py-2.5 text-start">{L({ en: 'Discovery', ar: 'الاكتشاف' })}</th>
                  <th className="px-4 py-2.5 text-start">{L({ en: 'Languages', ar: 'اللغات' })}</th>
                  <th className="px-4 py-2.5 text-start">{L({ en: 'Pricing', ar: 'التسعير' })}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {availableModels.map((m) => (
                  <tr key={`${m.provider}:${m.id}`}>
                    <td dir="ltr" className="px-4 py-2.5 font-mono text-[10.5px] text-ink">{m.id}</td>
                    <td className="px-4 py-2.5 text-stone">{m.provider}</td>
                    <td className="px-4 py-2.5">
                      <Pill tone={m.costTier === 'economical' ? 'emerald' : 'gold'}>{m.costTier}</Pill>
                    </td>
                    <td className="px-4 py-2.5">
                      <Pill tone={m.liveConfirmed ? 'emerald' : 'gold'}>
                        {m.liveConfirmed
                          ? L({ en: 'Live-verified', ar: 'موثّق مباشرة' })
                          : L({ en: 'Unverified', ar: 'غير موثّق' })}
                      </Pill>
                    </td>
                    <td dir="ltr" className="px-4 py-2.5 uppercase text-stone">{m.supportedLanguages.join(', ')}</td>
                    <td className="px-4 py-2.5 text-stone">
                      {m.pricingVerified
                        ? L({ en: 'Verified', ar: 'موثّق' })
                        : L({ en: 'See provider dashboard', ar: 'راجع لوحة المزوّد' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="flex items-start gap-2 border-t border-hairline px-5 py-3 text-[10px] text-stone">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
            {L({
              en: 'Configure server-only keys in Vercel Environment Variables (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`). Never prefix AI keys with `VITE_`.',
              ar: 'اضبط مفاتيح الخادم فقط في متغيرات البيئة على Vercel (`GEMINI_API_KEY` و`OPENAI_API_KEY` و`ANTHROPIC_API_KEY`). ولا تضع البادئة `VITE_` أمام مفاتيح الذكاء الاصطناعي أبدًا.',
            })}
          </p>
        </Panel>
      )}
    </div>
  );
}
