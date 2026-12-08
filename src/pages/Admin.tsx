import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Inbox,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Star,
  Trash2,
  Unplug,
} from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { useStore } from '../context/StoreContext';
import { useReviews } from '../context/ReviewsContext';
import { STORAGE_KEYS, driver } from '../lib/persistence';
import { confirmOrder, updateOrderStatus, useOrders } from '../lib/orders';
import { setInquiryNotes, setInquiryStatus, useInquiries } from '../lib/inquiries';
import { readFollowUps } from '../lib/commerce';
import { downloadFile, toCsv } from '../lib/export';
import { formatDate } from '../lib/format';
import { useDocumentMeta } from '../lib/meta';
import {
  mergeCloudConversations,
  mergeCloudMisses,
  replaceKnowledge,
  topUnanswered,
  useBotState,
} from '../lib/botStore';
import {
  hasStaffAccess,
  installCloudSync,
  isCloudEnabled,
  pullDesk,
  signInStaff,
  signOutStaff,
  syncInquiryRecord,
  syncOrderRecord,
} from '../lib/cloud';
import { pullQuestions } from '../lib/qaStore';
import { pullVetClinics } from '../lib/clinicsStore';
import { loadRemoteStorefrontConfig } from '../lib/storefrontConfig';
import BotView from '../components/admin/Bot';
import MascotView from '../components/admin/Mascot';
import ModerationPanel from '../components/admin/ModerationPanel';
import StorefrontControls from '../components/admin/StorefrontControls';
import ClinicsManager from '../components/admin/ClinicsManager';
import { Segmented } from '../components/admin/ui';
import { InquiryCard, OrderCard } from '../components/admin/Desk';
import type { Inquiry, OrderStatus, StoredOrder } from '../types';

type AdminTab = 'desk' | 'moderation' | 'storefront' | 'clinics' | 'bot' | 'mascot';

const DEV_DEMO_CODE = 'boutique-2026';

const INQUIRY_FILTERS: Array<Inquiry['status']> = ['new', 'contacted', 'closed'];
const ORDER_FILTERS: OrderStatus[] = [
  'draft',
  'sent_whatsapp',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
];

const csvDate = (): string => new Date().toISOString().slice(0, 10);

function configuredPasscode(): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_ADMIN_PASSCODE ?? '').trim();
}

function isProdBuild(): boolean {
  const env = (import.meta as ImportMeta & { env?: { PROD?: boolean } }).env;
  return Boolean(env?.PROD);
}

function accessCode(): string | null {
  const configured = configuredPasscode();
  if (configured) return configured;
  // Never rely on the default demo code in production builds or when Supabase cloud auth is active.
  if (!isProdBuild() && !isCloudEnabled) return DEV_DEMO_CODE;
  return null;
}

function readSession(): boolean {
  if (!accessCode()) return false;
  return driver.read<boolean>(STORAGE_KEYS.adminSession, false) === true;
}

/**
 * The desk reads the same local cache as the storefront, so a kiosk with no
 * network still shows every inquiry and WhatsApp draft. When Supabase is
 * configured and a staff account signs in, the refresh button pulls the shared
 * inbox through RLS and merges it into that cache.
 */
export default function Admin() {
  const { t } = useLocale();
  const { reviews, pullReviews } = useReviews();
  const { notify } = useStore();
  const inquiries = useInquiries();
  const orders = useOrders();
  const bot = useBotState();

  useDocumentMeta({
    title: { en: 'Boutique desk · PawNest' },
    description: { en: 'Inquiry and order desk.' },
    path: '/admin',
    noindex: true,
  });

  const [tab, setTab] = useState<AdminTab>('desk');
  const [localUnlocked, setLocalUnlocked] = useState(readSession);
  const [cloudUnlocked, setCloudUnlocked] = useState(false);
  const [checkingSession, setCheckingSession] = useState(isCloudEnabled);
  const [useLocal, setUseLocal] = useState(!isCloudEnabled);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signInError, setSignInError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [inquiryQuery, setInquiryQuery] = useState('');
  const [inquiryFilter, setInquiryFilter] = useState<Inquiry['status'] | 'all'>('all');
  const [orderQuery, setOrderQuery] = useState('');
  const [orderStatus, setOrderStatus] = useState<OrderStatus | 'all'>('all');

  const unlocked = localUnlocked || cloudUnlocked;

  useEffect(() => {
    installCloudSync();
    if (!isCloudEnabled) return;
    let cancelled = false;
    void hasStaffAccess().then((signedIn) => {
      if (cancelled) return;
      setCloudUnlocked(signedIn);
      setCheckingSession(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!isCloudEnabled || !cloudUnlocked) {
      // Local desk: the cache is already the source of truth.
      setSyncedAt(new Date().toISOString());
      return;
    }
    setSyncing(true);
    setSyncError('');
    try {
      const [snapshot] = await Promise.all([
        pullDesk(),
        pullReviews(true),
        pullQuestions(true),
        pullVetClinics(true),
        loadRemoteStorefrontConfig(),
      ]);
      if (!snapshot) {
        setSyncError(t('admin.syncError'));
        return;
      }
      if (snapshot.knowledge.length > 0) replaceKnowledge(snapshot.knowledge);
      mergeCloudConversations(snapshot.conversations);
      mergeCloudMisses(snapshot.misses);
      setSyncedAt(snapshot.fetchedAt);
    } finally {
      setSyncing(false);
    }
  }, [t, cloudUnlocked, pullReviews]);

  useEffect(() => {
    if (cloudUnlocked) void refresh();
  }, [cloudUnlocked, refresh]);

  // Live-enough desk: one quiet poll a minute while the tab is visible, so a
  // new inquiry appears without a manual refresh, and nothing runs in the
  // background on a laptop that was left open.
  useEffect(() => {
    if (!cloudUnlocked || !autoRefresh) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 60000);
    return () => window.clearInterval(id);
  }, [cloudUnlocked, autoRefresh, refresh]);

  const submitCode = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const expected = accessCode();
    if (!expected || code.trim() !== expected) {
      setCodeError(true);
      return;
    }
    driver.write(STORAGE_KEYS.adminSession, true);
    setCodeError(false);
    setLocalUnlocked(true);
    setCode('');
  };

  const submitSignIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSigningIn(true);
    setSignInError('');
    const result = await signInStaff(email, password);
    if (!result.ok) {
      setSigningIn(false);
      setSignInError(t('admin.signInFailed'));
      return;
    }
    const staff = await hasStaffAccess();
    setSigningIn(false);
    if (!staff) {
      await signOutStaff();
      setSignInError(t('admin.notStaff'));
      return;
    }
    setCloudUnlocked(true);
    setPassword('');
  };

  const lock = async () => {
    if (cloudUnlocked) {
      await signOutStaff();
      setCloudUnlocked(false);
    }
    driver.write(STORAGE_KEYS.adminSession, false);
    setLocalUnlocked(false);
  };

  const exportAll = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      inquiries,
      orders,
      reviews,
      followUps: readFollowUps(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `pawnest-export-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const clearAll = () => {
    if (!window.confirm(t('admin.confirmClear'))) return;
    driver.remove(STORAGE_KEYS.inquiries);
    driver.remove(STORAGE_KEYS.orders);
    notify(t('admin.clear'));
    window.location.reload();
  };

  const saveInquiryStatus = (inquiry: Inquiry, status: Inquiry['status']) => {
    const updated = setInquiryStatus(inquiry.id, status);
    if (updated) void syncInquiryRecord(updated);
  };

  const saveInquiryNotes = (inquiry: Inquiry, notes: string) => {
    const updated = setInquiryNotes(inquiry.id, notes);
    if (updated) void syncInquiryRecord(updated);
  };

  const saveOrderStatus = (order: StoredOrder, status: OrderStatus) => {
    const updated = updateOrderStatus(order.id, status);
    if (updated) void syncOrderRecord(updated);
  };

  const confirmDraft = (order: StoredOrder) => {
    const updated = confirmOrder(order.id);
    if (updated) void syncOrderRecord(updated);
  };

  if (!unlocked) {
    if (checkingSession) {
      return (
        <div className="container-page flex min-h-[60vh] items-center justify-center py-16">
          <p role="status" className="flex items-center gap-2 text-[12px] text-stone">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Checking your staff session…
          </p>
        </div>
      );
    }

    return (
      <div className="container-page flex min-h-[60vh] items-center justify-center py-16">
        {isCloudEnabled && !useLocal ? (
          <form onSubmit={submitSignIn} className="w-full max-w-sm rounded-[24px] border border-hairline bg-white p-6">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald text-gold-soft">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <h1 className="mt-3 text-[18px] font-bold text-emerald">{t('admin.signInTitle')}</h1>
            <p className="mt-1 text-[11.5px] leading-relaxed text-stone">{t('admin.signInBody')}</p>

            <label htmlFor="staff-email" className="field-label mt-4">
              {t('admin.email')}
            </label>
            <input
              id="staff-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setSignInError('');
              }}
              className="input-field"
              required
            />

            <label htmlFor="staff-password" className="field-label mt-3">
              {t('admin.password')}
            </label>
            <input
              id="staff-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setSignInError('');
              }}
              className="input-field"
              required
            />

            {signInError && (
              <p role="alert" className="mt-2 text-[11px] text-terracotta">
                {signInError}
              </p>
            )}

            <button type="submit" disabled={signingIn} className="btn-primary mt-4 w-full">
              {signingIn ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {t('admin.signIn')}
            </button>

            {accessCode() && (
              <button
                type="button"
                onClick={() => setUseLocal(true)}
                className="mt-3 inline-flex items-center gap-1 text-[10.5px] font-semibold text-stone underline underline-offset-4"
              >
                <Unplug className="h-3 w-3" aria-hidden="true" />
                {t('admin.localFallback')}
              </button>
            )}
          </form>
        ) : (
          <form onSubmit={submitCode} className="w-full max-w-sm rounded-[24px] border border-hairline bg-white p-6">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald text-gold-soft">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </span>
            <h1 className="mt-3 text-[18px] font-bold text-emerald">{t('admin.title')}</h1>
            <p className="mt-1 text-[11.5px] leading-relaxed text-stone">{t('admin.subtitle')}</p>

            {accessCode() ? (
              <>
                <label htmlFor="admin-code" className="field-label mt-4">
                  {t('admin.passcode')}
                </label>
                <input
                  id="admin-code"
                  type="password"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value);
                    setCodeError(false);
                  }}
                  placeholder={t('admin.passcodePlaceholder')}
                  className="input-field"
                  autoComplete="current-password"
                />
                {codeError && (
                  <p role="alert" className="mt-2 text-[11px] text-terracotta">
                    {t('admin.wrong')}
                  </p>
                )}
                <button type="submit" className="btn-primary mt-4 w-full">
                  {t('admin.unlock')}
                </button>
              </>
            ) : (
              <p role="alert" className="mt-4 rounded-xl border border-terracotta/25 bg-terracotta/5 p-3 text-[11px] leading-relaxed text-terracotta">
                {t('admin.localDisabled')}
              </p>
            )}

            {isCloudEnabled ? (
              <button
                type="button"
                onClick={() => setUseLocal(false)}
                className="mt-3 text-[10.5px] font-semibold text-emerald underline underline-offset-4"
              >
                {t('admin.useSignIn')}
              </button>
            ) : null}
            <p className="mt-3 text-[10px] leading-relaxed text-stone">{t('admin.hint')}</p>
          </form>
        )}
      </div>
    );
  }

  const topMisses = topUnanswered(bot, 5);

  const inquiryNeedle = inquiryQuery.trim().toLowerCase();
  const visibleInquiries = inquiries.filter((inquiry) => {
    if (inquiryFilter !== 'all' && inquiry.status !== inquiryFilter) return false;
    if (!inquiryNeedle) return true;
    return [
      inquiry.fullName,
      inquiry.phone,
      inquiry.email ?? '',
      inquiry.referenceId ?? '',
      inquiry.message,
      inquiry.staffNotes ?? '',
    ]
      .join(' ')
      .toLowerCase()
      .includes(inquiryNeedle);
  });

  const orderNeedle = orderQuery.trim().toLowerCase();
  const visibleOrders = orders.filter((order) => {
    if (orderStatus !== 'all' && order.status !== orderStatus) return false;
    if (!orderNeedle) return true;
    return [
      order.reference,
      order.customer.fullName,
      order.customer.phone,
      order.zoneName.en,
      order.customer.notes ?? '',
    ]
      .join(' ')
      .toLowerCase()
      .includes(orderNeedle);
  });

  /** Exports exactly what the filter is showing, so the file matches the desk. */
  const exportInquiries = () => {
    if (visibleInquiries.length === 0) return;
    downloadFile(
      `pawnest-inquiries-${csvDate()}.csv`,
      toCsv(
        visibleInquiries.map((inquiry) => ({
          reference: inquiry.referenceId ?? '',
          created: inquiry.createdAt,
          name: inquiry.fullName,
          phone: inquiry.phone,
          email: inquiry.email ?? '',
          city: inquiry.city ?? '',
          type: inquiry.type,
          status: inquiry.status,
          source: inquiry.sourcePage ?? '',
          notes: (inquiry.staffNotes ?? '').replace(/\s+/g, ' '),
          message: inquiry.message.replace(/\s+/g, ' '),
        })),
      ),
    );
  };

  const exportOrders = () => {
    if (visibleOrders.length === 0) return;
    downloadFile(
      `pawnest-orders-${csvDate()}.csv`,
      toCsv(
        visibleOrders.map((order) => ({
          reference: order.reference,
          created: order.createdAt,
          customer: order.customer.fullName,
          phone: order.customer.phone,
          zone: order.zoneName.en,
          status: order.status,
          items: order.lines.length,
          subtotal: order.subtotal,
          delivery: order.deliveryFee,
          total: order.total,
          source: order.sourcePage ?? '',
        })),
      ),
    );
  };

  return (
    <div className="container-page py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{t('admin.title')}</p>
          <h1 className="mt-1.5 text-[24px] font-bold text-emerald">{t('admin.subtitle')}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[10.5px] text-stone">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                cloudUnlocked ? 'bg-emerald-mist text-emerald' : 'bg-sand text-stone'
              }`}
            >
              {cloudUnlocked ? t('admin.liveData') : t('admin.localData')}
            </span>
            {syncedAt ? `${t('admin.lastSynced')} ${formatDate(syncedAt)}` : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cloudUnlocked && (
            <label className="flex items-center gap-1.5 text-[10px] text-stone">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(event) => setAutoRefresh(event.target.checked)}
                className="h-3 w-3 accent-emerald"
              />
              {t('admin.autoRefresh')}
            </label>
          )}
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={syncing}
            className="btn-outline px-4 py-2 text-[11px]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncing ? t('admin.refreshing') : t('admin.refresh')}
          </button>
          <button type="button" onClick={exportAll} className="btn-outline px-4 py-2 text-[11px]">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t('admin.export')}
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/30 px-4 py-2 text-[11px] font-semibold text-terracotta"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('admin.clear')}
          </button>
          <button type="button" onClick={() => void lock()} className="btn-primary px-4 py-2 text-[11px]">
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {cloudUnlocked ? t('admin.signOut') : t('admin.lock')}
          </button>
        </div>
      </div>

      {syncError && (
        <p role="status" className="mt-4 rounded-xl border border-gold/30 bg-sand/60 p-3 text-[10.5px] leading-relaxed text-stone">
          {syncError}
        </p>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        {[
          { icon: Inbox, label: t('admin.inquiries'), value: inquiries.length },
          { icon: ShoppingBag, label: t('admin.orders'), value: orders.length },
          { icon: Star, label: t('admin.reviews'), value: reviews.length },
          { icon: MessageSquare, label: t('admin.unanswered'), value: bot.misses.length },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex items-center gap-3 rounded-2xl border border-hairline bg-white p-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sand text-gold-ink">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10.5px] text-stone">{label}</p>
              <p className="text-[20px] font-bold tabular-nums text-emerald">{value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { id: 'desk', label: 'Desk', count: inquiries.length + orders.length },
            {
              id: 'moderation',
              label: 'Reviews & Q&A',
              count: reviews.filter((r) => r.status === 'pending').length,
            },
            { id: 'storefront', label: 'Hero & Shop' },
            { id: 'clinics', label: 'Vet Clinics' },
            { id: 'bot', label: 'Aseel Bot', count: bot.misses.length },
            { id: 'mascot', label: 'Mascot' },
          ]}
        />
      </div>

      {tab === 'moderation' && (
        <div className="mt-6">
          <ModerationPanel />
        </div>
      )}

      {tab === 'storefront' && (
        <div className="mt-6">
          <StorefrontControls />
        </div>
      )}

      {tab === 'clinics' && (
        <div className="mt-6">
          <ClinicsManager cloudAuthorized={cloudUnlocked} />
        </div>
      )}

      {tab === 'bot' && (
        <section id="aseel" className="mt-6">
          <p className="eyebrow">{t('admin.aseelEyebrow')}</p>
          <h2 className="mt-1 text-[20px] font-bold text-emerald">{t('admin.aseelTitle')}</h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">
            {t('admin.aseelBody')}
          </p>
          <div className="mt-4">
            <BotView />
          </div>
        </section>
      )}

      {tab === 'mascot' && (
        <section className="mt-6">
          <p className="eyebrow">{t('admin.mascotEyebrow')}</p>
          <h2 className="mt-1 text-[20px] font-bold text-emerald">{t('admin.mascotTitle')}</h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">
            {t('admin.mascotBody')}
          </p>
          <div className="mt-4">
            <MascotView />
          </div>
        </section>
      )}

      {tab === 'desk' && (
        <>
          <section className="mt-8" aria-labelledby="desk-inquiries">
            <div className="flex items-center justify-between gap-2">
              <h2 id="desk-inquiries" className="text-[15px] font-bold text-ink">
                {t('admin.inquiries')}
              </h2>
          <p className="text-[10px] text-stone">{t('admin.statusHint')}</p>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={inquiryQuery}
            onChange={(event) => setInquiryQuery(event.target.value)}
            placeholder={t('admin.searchInquiriesPlaceholder')}
            aria-label={t('admin.searchInquiries')}
            className="input-field h-9 max-w-xs py-1.5 text-[12px]"
          />
          <select
            value={inquiryFilter}
            onChange={(event) =>
              setInquiryFilter(event.target.value as Inquiry['status'] | 'all')
            }
            aria-label={t('admin.filterInquiries')}
            className="input-field h-9 w-auto py-1.5 text-[12px]"
          >
            <option value="all">{t('admin.allStatuses')}</option>
            {INQUIRY_FILTERS.map((status) => (
              <option key={status} value={status}>
                {t(`admin.statuses.${status}`)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={exportInquiries}
            disabled={visibleInquiries.length === 0}
            className="btn-outline px-3 py-1.5 text-[10.5px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t('admin.exportCsv')}
          </button>
          <span className="text-[10px] tabular-nums text-stone">
            {visibleInquiries.length} {t('admin.of')} {inquiries.length}
          </span>
        </div>
        {inquiries.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-hairline bg-white p-6 text-[11.5px] text-stone">
            {t('admin.emptyInquiries')}
          </p>
        ) : visibleInquiries.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-hairline bg-white p-6 text-[11.5px] text-stone">
            {t('admin.noInquiryMatch')}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-white">
            {visibleInquiries.map((inquiry) => (
              <InquiryCard
                key={inquiry.id}
                inquiry={inquiry}
                onStatus={saveInquiryStatus}
                onNotes={saveInquiryNotes}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="desk-orders">
        <h2 id="desk-orders" className="text-[15px] font-bold text-ink">
          {t('admin.orders')}
        </h2>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={orderQuery}
            onChange={(event) => setOrderQuery(event.target.value)}
            placeholder={t('admin.searchOrdersPlaceholder')}
            aria-label={t('admin.searchOrders')}
            className="input-field h-9 max-w-xs py-1.5 text-[12px]"
          />
          <select
            value={orderStatus}
            onChange={(event) => setOrderStatus(event.target.value as OrderStatus | 'all')}
            aria-label={t('admin.filterOrders')}
            className="input-field h-9 w-auto py-1.5 text-[12px]"
          >
            <option value="all">{t('admin.allStatuses')}</option>
            {ORDER_FILTERS.map((status) => (
              <option key={status} value={status}>
                {t(`admin.statuses.${status}`)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={exportOrders}
            disabled={visibleOrders.length === 0}
            className="btn-outline px-3 py-1.5 text-[10.5px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t('admin.exportCsv')}
          </button>
          <span className="text-[10px] tabular-nums text-stone">
            {visibleOrders.length} {t('admin.of')} {orders.length}
          </span>
        </div>
        {orders.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-hairline bg-white p-6 text-[11.5px] text-stone">
            {t('admin.emptyOrders')}
          </p>
        ) : visibleOrders.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-hairline bg-white p-6 text-[11.5px] text-stone">
            {t('admin.noOrderMatch')}
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {visibleOrders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                onStatus={saveOrderStatus}
                onConfirm={confirmDraft}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="desk-reviews">
        <h2 id="desk-reviews" className="text-[15px] font-bold text-ink">
          {t('admin.reviews')}
        </h2>
        {reviews.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-hairline bg-white p-6 text-[11.5px] text-stone">
            {t('admin.emptyReviews')}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-white">
            {reviews.map((review) => (
              <li key={review.id} className="flex items-center gap-3 p-4">
                {review.photo ? (
                  <img src={review.photo} alt="" className="h-12 w-12 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-sand text-gold-ink">
                    <Star className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink">
                    {review.name} — {review.rating}/5 {review.verified ? '· ✓' : ''}
                  </p>
                  <p className="text-[10.5px] text-stone">
                    {review.targetType}: {review.targetId}
                  </p>
                  <p className="line-clamp-2 text-[11px] text-ink/75">{review.text}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="desk-misses">
        <h2 id="desk-misses" className="text-[15px] font-bold text-ink">
          {t('admin.topMisses')}
        </h2>
        {topMisses.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-hairline bg-white p-6 text-[11.5px] text-stone">
            {t('admin.emptyMisses')}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-white">
            {topMisses.map((miss) => (
              <li key={miss.key} className="flex flex-wrap items-center justify-between gap-2 p-3.5">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink">{miss.query}</p>
                  <p className="text-[10px] text-stone">
                    {miss.count}× · {miss.path} · {formatDate(miss.lastAt)}
                  </p>
                </div>
                <a href="#aseel" className="text-[10.5px] font-semibold text-emerald underline underline-offset-4">
                  {t('admin.turnIntoAnswer')}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="desk-followups">
        <h2 id="desk-followups" className="text-[15px] font-bold text-ink">
          {t('admin.followUps')}
        </h2>
        {readFollowUps().length === 0 ? (
          <p className="mt-2 rounded-2xl border border-dashed border-hairline bg-white p-6 text-[11.5px] text-stone">
            {t('admin.emptyFollowUps')}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-white">
            {readFollowUps().map((followUp) => (
              <li key={followUp.id} className="flex flex-wrap items-center justify-between gap-2 p-3.5">
                <div>
                  <p className="text-[12px] font-semibold text-ink">{followUp.name}</p>
                  <p className="text-[10px] text-stone">
                    <span dir="ltr">{followUp.phone}</span> · {t(`admin.channels.${followUp.channel}`)} ·{' '}
                    {formatDate(followUp.createdAt)}
                    {followUp.reference ? ` · ${followUp.reference}` : ''}
                  </p>
                </div>
                <span className="rounded-full bg-emerald-mist px-2 py-0.5 text-[9.5px] font-semibold text-emerald">
                  {t('admin.consentOnFile')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
        </>
      )}

      <p className="mt-8 flex items-start gap-2 rounded-xl border border-gold/30 bg-sand/60 p-3 text-[10.5px] leading-relaxed text-stone">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
        {t('admin.hint')}
      </p>
    </div>
  );
}
