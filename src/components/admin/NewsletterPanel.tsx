import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  Inbox,
  Loader2,
  Mail,
  RefreshCw,
  Save,
  Send,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { formatDate } from '../../lib/format';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  DEFAULT_NEWSLETTER_SETTINGS,
  createCampaign,
  fetchCampaigns,
  fetchNewsletterSettings,
  fetchSubscribers,
  saveNewsletterSettings,
  sendCampaign,
  setSubscriberStatus,
  subscribersToCsv,
  type Campaign,
  type NewsletterSettings,
  type Subscriber,
} from '../../lib/newsletter';
import { EmptyState, Field, Panel, Pill, Segmented, StatTile } from './ui';
import { localizeError } from './adminMessages';

type Tab = 'subscribers' | 'campaigns' | 'settings';
type StatusFilter = 'all' | 'active' | 'unsubscribed';

const KIND_OPTIONS: Array<{ id: Campaign['kind']; label: { en: string; ar: string } }> = [
  { id: 'product', label: { en: 'Product news', ar: 'أخبار المنتجات' } },
  { id: 'offer', label: { en: 'Offer', ar: 'عرض' } },
  { id: 'journal', label: { en: 'Care Journal', ar: 'مجلة العناية' } },
  { id: 'general', label: { en: 'General', ar: 'عام' } },
];

function campaignStatusLabel(status: Campaign['status'], L: (value: { en: string; ar: string }) => string): string {
  switch (status) {
    case 'draft':
      return L({ en: 'Draft', ar: 'مسودة' });
    case 'sending':
      return L({ en: 'Sending', ar: 'جارٍ الإرسال' });
    case 'sent':
      return L({ en: 'Sent', ar: 'أُرسلت' });
    case 'partial':
      return L({ en: 'Partial', ar: 'جزئية' });
    case 'failed':
      return L({ en: 'Failed', ar: 'فشلت' });
    default:
      return status;
  }
}

const STATUS_TONE: Record<string, 'emerald' | 'stone' | 'gold' | 'terracotta'> = {
  active: 'emerald',
  unsubscribed: 'stone',
  draft: 'stone',
  sending: 'gold',
  sent: 'emerald',
  partial: 'gold',
  failed: 'terracotta',
};

export default function NewsletterPanel() {
  const { L } = useLocale();
  const [tab, setTab] = useState<Tab>('subscribers');
  const [rows, setRows] = useState<Subscriber[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [settings, setSettings] = useState<NewsletterSettings>(DEFAULT_NEWSLETTER_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<Campaign['kind']>('product');
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState('');
  const [settingsSaved, setSettingsSaved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    if (!isSupabaseConfigured) {
      setError(L({ en: 'The shared database is not configured on this build.', ar: 'قاعدة البيانات المشتركة غير مهيأة في هذا الإصدار.' }));
      setLoading(false);
      return;
    }
    const [nextRows, nextCampaigns, nextSettings] = await Promise.all([
      fetchSubscribers(),
      fetchCampaigns(),
      fetchNewsletterSettings(),
    ]);
    setRows(nextRows);
    setCampaigns(nextCampaigns);
    setSettings(nextSettings);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const active = rows.filter((row) => row.status === 'active').length;
    return { total: rows.length, active, unsubscribed: rows.length - active };
  }, [rows]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (status !== 'all' && row.status !== status) return false;
      if (!needle) return true;
      return [row.email, row.sourcePage ?? ''].join(' ').toLowerCase().includes(needle);
    });
  }, [rows, query, status]);

  const exportCsv = () => {
    if (visible.length === 0) return;
    const blob = new Blob([subscribersToCsv(visible)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pawnest-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const changeStatus = async (row: Subscriber, next: 'active' | 'unsubscribed') => {
    setBusyId(row.id);
    setNotice('');
    const ok = await setSubscriberStatus(row.id, next);
    setBusyId('');
    if (!ok) {
      setNotice(L({ en: 'The change did not save. Try again.', ar: 'لم يُحفظ التغيير. حاول مرة أخرى.' }));
      return;
    }
    setRows((current) =>
      current.map((item) =>
        item.id === row.id
          ? {
              ...item,
              status: next,
              unsubscribedAt: next === 'unsubscribed' ? new Date().toISOString() : null,
            }
          : item,
      ),
    );
  };

  const saveDraft = async () => {
    if (!title.trim() || !subject.trim() || body.trim().length < 10) {
      setNotice(
        L({
          en: 'Add a title, a subject and a message of at least 10 characters.',
          ar: 'أضف عنوانًا وموضوعًا ورسالة من 10 أحرف على الأقل.',
        }),
      );
      return;
    }
    setSaving(true);
    setNotice('');
    const created = await createCampaign({ title, subject, body, kind });
    setSaving(false);
    if (!created) {
      setNotice(L({ en: 'The campaign did not save. Try again.', ar: 'لم تُحفظ الحملة. حاول مرة أخرى.' }));
      return;
    }
    setCampaigns((current) => [created, ...current]);
    setTitle('');
    setSubject('');
    setBody('');
    setNotice(L({ en: 'Draft saved.', ar: 'حُفظت المسودة.' }));
  };

  const send = async (campaign: Campaign) => {
    setSendingId(campaign.id);
    setNotice('');
    const result = await sendCampaign(campaign.id);
    setSendingId('');
    if (result.ok) {
      setNotice(
        L({
          en: `Sent to ${result.message} subscribers.`,
          ar: `أُرسلت إلى ${result.message} مشتركًا.`,
        }),
      );
    } else if (result.message === 'provider_not_configured') {
      setNotice(
        L({
          en: 'No email provider is configured. Add the provider secret before sending — nothing was sent.',
          ar: 'لا يوجد مزوّد بريد مهيأ. أضف مفتاح المزوّد قبل الإرسال — لم يُرسل شيء.',
        }),
      );
    } else {
      setNotice(
        L({
          en: 'The send failed. Nothing is marked as sent.',
          ar: 'فشل الإرسال. لم يُسجَّل شيء كمرسل.',
        }),
      );
    }
    setCampaigns(await fetchCampaigns());
  };

  const saveSettings = async () => {
    setSettingsSaved(false);
    const ok = await saveNewsletterSettings(settings);
    setSettingsSaved(ok);
    if (!ok) {
      setNotice(L({ en: 'The popup settings did not save.', ar: 'لم تُحفظ إعدادات النافذة.' }));
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile
          label={L({ en: 'Total subscribers', ar: 'كل المشتركين' })}
          value={counts.total}
          hint={L({ en: 'All records, including unsubscribed', ar: 'كل السجلات، بما فيها الملغاة' })}
          icon={Users}
          tone="sand"
        />
        <StatTile
          label={L({ en: 'Active', ar: 'نشط' })}
          value={counts.active}
          hint={L({ en: 'Eligible for campaigns', ar: 'مؤهلون للحملات' })}
          icon={UserCheck}
          tone="emerald"
        />
        <StatTile
          label={L({ en: 'Unsubscribed', ar: 'ملغى' })}
          value={counts.unsubscribed}
          hint={L({ en: 'Suppressed from every campaign', ar: 'مستبعدون من كل حملة' })}
          icon={UserX}
          tone="gold"
        />
      </div>

      {error && (
        <p role="status" className="rounded-xl border border-gold/30 bg-sand/60 p-3 text-[11px] text-stone">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          value={tab}
          onChange={(next) => setTab(next as Tab)}
          options={[
            { id: 'subscribers', label: L({ en: 'Subscribers', ar: 'المشتركون' }), count: counts.total },
            { id: 'campaigns', label: L({ en: 'Campaigns', ar: 'الحملات' }), count: campaigns.length },
            { id: 'settings', label: L({ en: 'Popup settings', ar: 'إعدادات النافذة' }) },
          ]}
        />
        <button
          type="button"
          onClick={() => void load()}
          className="btn-outline px-4 py-2 text-[11px]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {L({ en: 'Refresh', ar: 'تحديث' })}
        </button>
      </div>

      {notice && (
        <p role="status" className="rounded-xl border border-hairline bg-ivory p-3 text-[11px] text-stone">
          {notice}
        </p>
      )}

      {tab === 'subscribers' && (
        <Panel
          title={L({ en: 'Email subscribers', ar: 'مشتركو البريد' })}
          description={L({
            en: 'Single opt-in. Every unsubscribe is kept for the record.',
            ar: 'اشتراك مباشر. يُحفظ كل إلغاء للسجل.',
          })}
          action={
            <button
              type="button"
              onClick={exportCsv}
              disabled={visible.length === 0}
              className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {L({ en: 'Export CSV', ar: 'تصدير CSV' })}
            </button>
          }
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-hairline px-5 py-3">
            <label htmlFor="subscriber-search" className="sr-only">
              {L({ en: 'Search subscribers', ar: 'البحث في المشتركين' })}
            </label>
            <input
              id="subscriber-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={L({ en: 'Search email or source…', ar: 'ابحث بالبريد أو المصدر…' })}
              className="input-field max-w-xs text-[11.5px]"
            />
            <select
              aria-label={L({ en: 'Filter by status', ar: 'التصفية بالحالة' })}
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
              className="input-field w-auto text-[11.5px]"
            >
              <option value="all">{L({ en: 'All statuses', ar: 'كل الحالات' })}</option>
              <option value="active">{L({ en: 'Active', ar: 'نشط' })}</option>
              <option value="unsubscribed">{L({ en: 'Unsubscribed', ar: 'ملغى' })}</option>
            </select>
            <span className="text-[10.5px] text-stone">
              {visible.length} {L({ en: 'shown', ar: 'معروض' })}
            </span>
          </div>

          {loading ? (
            <p role="status" className="flex items-center gap-2 px-5 py-8 text-[11.5px] text-stone">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {L({ en: 'Loading subscribers…', ar: 'جارٍ تحميل المشتركين…' })}
            </p>
          ) : visible.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={Inbox}
                title={
                  rows.length === 0
                    ? L({ en: 'No subscribers yet', ar: 'لا مشتركين بعد' })
                    : L({ en: 'No subscriber matches', ar: 'لا مشترك مطابق' })
                }
                body={
                  rows.length === 0
                    ? L({
                        en: 'A new subscription appears here as soon as it is sent.',
                        ar: 'يظهر الاشتراك الجديد هنا فور إرساله.',
                      })
                    : L({ en: 'Change the search or the status filter.', ar: 'غيّر البحث أو تصفية الحالة.' })
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {visible.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold text-ink" dir="ltr">
                      {row.email}
                    </p>
                    <p className="mt-0.5 text-[10px] text-stone">
                      {formatDate(row.consentAt)} ·{' '}
                      {row.sourcePage ?? L({ en: 'unknown source', ar: 'مصدر غير معروف' })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Pill tone={STATUS_TONE[row.status] ?? 'stone'}>
                      {row.status === 'active'
                        ? L({ en: 'Active', ar: 'نشط' })
                        : L({ en: 'Unsubscribed', ar: 'ملغى' })}
                    </Pill>
                    <button
                      type="button"
                      disabled={busyId === row.id}
                      onClick={() => void changeStatus(row, row.status === 'active' ? 'unsubscribed' : 'active')}
                      className="rounded-full border border-hairline px-3 py-1 text-[10px] font-semibold text-stone transition hover:border-terracotta/40 hover:text-terracotta disabled:opacity-50"
                    >
                      {busyId === row.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : row.status === 'active' ? (
                        L({ en: 'Unsubscribe', ar: 'إلغاء الاشتراك' })
                      ) : (
                        L({ en: 'Allow again', ar: 'السماح مجددًا' })
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'campaigns' && (
        <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
          <Panel
            title={L({ en: 'New campaign', ar: 'حملة جديدة' })}
            description={L({
              en: 'Marketing email only. Order updates stay separate.',
              ar: 'بريد تسويقي فقط. تبقى تحديثات الطلبات منفصلة.',
            })}
          >
            <div className="space-y-3 p-5">
              <Field label={L({ en: 'Internal title', ar: 'العنوان الداخلي' })} htmlFor="campaign-title">
                <input
                  id="campaign-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={120}
                  className="input-field text-[12px]"
                />
              </Field>
              <Field label={L({ en: 'Email subject', ar: 'موضوع البريد' })} htmlFor="campaign-subject">
                <input
                  id="campaign-subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  maxLength={160}
                  className="input-field text-[12px]"
                />
              </Field>
              <Field label={L({ en: 'Type', ar: 'النوع' })} htmlFor="campaign-kind">
                <select
                  id="campaign-kind"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as Campaign['kind'])}
                  className="input-field text-[12px]"
                >
                  {KIND_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {L(option.label)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label={L({ en: 'Message', ar: 'الرسالة' })}
                hint={L({
                  en: 'Plain text. Every email gets an unsubscribe link automatically.',
                  ar: 'نص عادي. يُضاف رابط إلغاء الاشتراك تلقائيًا إلى كل بريد.',
                })}
                htmlFor="campaign-body"
              >
                <textarea
                  id="campaign-body"
                  rows={7}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  maxLength={20000}
                  className="input-field resize-y text-[12px]"
                />
              </Field>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void saveDraft()}
                  disabled={saving}
                  className="btn-primary px-4 py-2 text-[11px]"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                  {L({ en: 'Save draft', ar: 'حفظ المسودة' })}
                </button>
                <p className="text-[10.5px] text-stone">
                  {L({
                    en: `${counts.active} active subscribers will be the audience.`,
                    ar: `${counts.active} مشتركًا نشطًا سيكونون الجمهور.`,
                  })}
                </p>
              </div>
            </div>
          </Panel>

          <Panel
            title={L({ en: 'Campaign history', ar: 'سجل الحملات' })}
            description={L({ en: 'A send is marked sent only after the provider accepts it.', ar: 'لا تُسجَّل الحملة مرسلة إلا بعد قبول المزوّد.' })}
          >
            {campaigns.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={Mail}
                  title={L({ en: 'No campaigns yet', ar: 'لا حملات بعد' })}
                  body={L({ en: 'Save a draft to start the history.', ar: 'احفظ مسودة لبدء السجل.' })}
                />
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {campaigns.map((campaign) => (
                  <li key={campaign.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold text-ink">{campaign.title}</p>
                        <p className="mt-0.5 truncate text-[10.5px] text-stone">{campaign.subject}</p>
                        <p className="mt-1 text-[10px] text-stone">
                          {formatDate(campaign.createdAt)} ·{' '}
                          {campaign.status === 'sent'
                            ? `${campaign.sentCount} ${L({ en: 'sent', ar: 'أُرسلت' })}`
                            : campaign.status === 'partial'
                              ? `${campaign.sentCount} ${L({ en: 'sent', ar: 'أُرسلت' })} / ${campaign.failedCount} ${L({ en: 'failed', ar: 'فشلت' })}`
                              : campaign.status === 'failed'
                                ? L({ en: 'Failed', ar: 'فشلت' })
                                : L({ en: 'Draft', ar: 'مسودة' })}
                        </p>
                        {campaign.error && (
                          <p className="mt-1 text-[10px] text-terracotta">
                            {localizeError(campaign.error, { en: 'The send failed.', ar: 'فشل الإرسال.' }, L)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Pill tone={STATUS_TONE[campaign.status] ?? 'stone'}>{campaignStatusLabel(campaign.status, L)}</Pill>
                        {(campaign.status === 'draft' || campaign.status === 'failed') && (
                          <button
                            type="button"
                            disabled={sendingId === campaign.id || counts.active === 0}
                            onClick={() => void send(campaign)}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald px-3 py-1.5 text-[10px] font-semibold text-ivory disabled:opacity-50"
                          >
                            {sendingId === campaign.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Send className="h-3 w-3" aria-hidden="true" />
                            )}
                            {L({ en: 'Send', ar: 'إرسال' })}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}

      {tab === 'settings' && (
        <Panel
          title={L({ en: 'Newsletter popup', ar: 'نافذة الاشتراك' })}
          description={L({
            en: 'The popup never appears on the cart, the admin desk or the unsubscribe page.',
            ar: 'لا تظهر النافذة في السلة أو مكتب الإدارة أو صفحة إلغاء الاشتراك.',
          })}
        >
          <div className="space-y-4 p-5">
            <label htmlFor="popup-enabled" className="flex items-start gap-2 text-[11.5px] text-ink">
              <input
                id="popup-enabled"
                type="checkbox"
                checked={settings.popupEnabled}
                onChange={(event) =>
                  setSettings((current) => ({ ...current, popupEnabled: event.target.checked }))
                }
                className="mt-0.5 h-4 w-4 accent-emerald"
              />
              <span>
                {L({ en: 'Show the newsletter popup', ar: 'إظهار نافذة الاشتراك' })}
              </span>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={L({ en: 'Delay before it appears (seconds)', ar: 'التأخير قبل الظهور (ثوانٍ)' })}
                htmlFor="popup-delay"
              >
                <input
                  id="popup-delay"
                  type="number"
                  min={3}
                  max={120}
                  value={settings.delaySeconds}
                  onChange={(event) =>
                    setSettings((current) => ({
                      ...current,
                      delaySeconds: Math.max(3, Math.min(120, Number(event.target.value) || 12)),
                    }))
                  }
                  className="input-field text-[12px]"
                />
              </Field>
              <Field
                label={L({ en: 'Days before a dismissed popup returns', ar: 'الأيام قبل عودة النافذة بعد إغلاقها' })}
                htmlFor="popup-frequency"
              >
                <input
                  id="popup-frequency"
                  type="number"
                  min={1}
                  max={365}
                  value={settings.frequencyDays}
                  onChange={(event) =>
                    setSettings((current) => ({
                      ...current,
                      frequencyDays: Math.max(1, Math.min(365, Number(event.target.value) || 14)),
                    }))
                  }
                  className="input-field text-[12px]"
                />
              </Field>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => void saveSettings()} className="btn-primary px-4 py-2 text-[11px]">
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {L({ en: 'Save settings', ar: 'حفظ الإعدادات' })}
              </button>
              {settingsSaved && (
                <span role="status" className="text-[11px] text-emerald">
                  {L({ en: 'Saved', ar: 'محفوظ' })}
                </span>
              )}
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
