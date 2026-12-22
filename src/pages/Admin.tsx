import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import {
  Download,
  Loader2,
  Mail,
  Menu,
  RefreshCw,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { useStore } from '../context/StoreContext';
import { useReviews } from '../context/ReviewsContext';
import { STORAGE_KEYS, driver } from '../lib/persistence';
import {
  confirmOrder,
  previewConfirmOrder,
  previewOrderPayment,
  previewOrderStatus,
  updateOrderPayment,
  updateOrderStatus,
  useOrders,
} from '../lib/orders';
import { commitStaffOrderChange } from '../lib/staffOrderActions.mjs';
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
  currentStaffLabel,
  getStaffRole,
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
import { loadRemoteStorefrontConfig } from '../lib/storefrontConfig';
import {
  canDeleteRecords,
  canManageStoreSettings,
  canReadCustomerEnquiries,
  visibleAdminTabs,
  type DeskRole,
} from '../lib/roles.mjs';
import BotView from '../components/admin/Bot';
import StaffAccounts from '../components/admin/StaffAccounts';
import MascotView from '../components/admin/Mascot';
import ModerationPanel from '../components/admin/ModerationPanel';
import StorefrontControls from '../components/admin/StorefrontControls';
import PromoManager from '../components/admin/PromoManager';
import ProductPricing from '../components/admin/ProductPricing';
import ProductManager from '../components/admin/ProductManager';
import { pullPromoRedemptions, pullPromoRules } from '../lib/promoCodes';
import { pullProductDiscounts } from '../lib/productDiscounts';
import { InquiryCard, OrderCard } from '../components/admin/Desk';
import {
  ADMIN_SECTIONS,
  AdminDrawer,
  AdminSidebar,
  adminSectionTitle,
  type AdminSection,
} from '../components/admin/AdminNav';
import Overview from '../components/admin/Overview';
import NewsletterPanel from '../components/admin/NewsletterPanel';
import InvoiceDialog from '../components/admin/InvoiceDialog';
import ContentStudio from '../components/admin/ContentStudio';
import LegalPoliciesPanel from '../components/admin/LegalPoliciesPanel';
import StoreSettingsPanel from '../components/admin/StoreSettingsPanel';
import DeliveryZonesPanel from '../components/admin/DeliveryZonesPanel';
import AnalyticsPanel from '../components/admin/AnalyticsPanel';
import ActivityLogPanel from '../components/admin/ActivityLogPanel';
import BackupPanel from '../components/admin/BackupPanel';
import { pullCmsArticles, pullFaqs, pullSiteContent } from '../lib/contentCms';
import { pullStoreSettings } from '../lib/storeSettings';
import { pullDeliveryZones } from '../lib/deliveryZones';
import { pullActivity, recordActivity } from '../lib/activityLog';
import { pullAdminLegalPolicies } from '../lib/legalStore';
import { supabase } from '../lib/supabase';
import type { Inquiry, OrderStatus, PaymentStatus, StoredOrder } from '../types';

const INQUIRY_FILTERS: Array<Inquiry['status']> = ['new', 'contacted', 'closed'];
const ORDER_FILTERS: OrderStatus[] = [
  'draft',
  'sent_whatsapp',
  'confirmed',
  'packed',
  'ready_for_pickup',
  'shipped',
  'delivered',
  'cancelled',
];

const csvDate = (): string => new Date().toISOString().slice(0, 10);

/**
 * The desk reads the same local cache as the storefront, so a kiosk with no
 * network still shows every inquiry and WhatsApp draft. When Supabase is
 * configured and a staff account signs in, the refresh button pulls the shared
 * inbox through RLS and merges it into that cache.
 */
export default function Admin() {
  const { t, L } = useLocale();
  const location = useLocation();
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

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cloudUnlocked, setCloudUnlocked] = useState(false);
  const [checkingSession, setCheckingSession] = useState(isCloudEnabled);
  const [sessionEnded, setSessionEnded] = useState(false);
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
  const [orderPage, setOrderPage] = useState(1);
  const [invoiceOrder, setInvoiceOrder] = useState<StoredOrder | null>(null);

  useEffect(() => {
    setOrderPage(1);
  }, [orderQuery, orderStatus]);
  /** Who is signed in at the desk — recorded on confirmation and payment. */
  const [staffLabel, setStaffLabel] = useState<string>('');
  /** Server-issued role: `admin` is the owner, `staff` is the shop team. */
  const [role, setRole] = useState<DeskRole | null>(null);
  /** A signed-in session that ended (expiry or sign-out elsewhere). */
  const wasSignedIn = useRef(false);
  const manualSignOut = useRef(false);

  const unlocked = cloudUnlocked;

  /** The role comes only from the signed-in Supabase token. */
  const effectiveRole: DeskRole | null = cloudUnlocked ? role : null;
  const allowedTabs = visibleAdminTabs(effectiveRole);
  const isOwner = canManageStoreSettings(effectiveRole);
  const canSeeEnquiries = canReadCustomerEnquiries(effectiveRole);
  const mayDelete = canDeleteRecords(effectiveRole);

  useEffect(() => {
    installCloudSync();
    if (!isCloudEnabled || !supabase) {
      setCheckingSession(false);
      return;
    }
    let cancelled = false;

    const readSession = async () => {
      const [signedIn, staffRole] = await Promise.all([hasStaffAccess(), getStaffRole()]);
      if (cancelled) return;
      setCloudUnlocked(signedIn);
      setRole(staffRole);
      setCheckingSession(false);
      if (signedIn) {
        wasSignedIn.current = true;
        const label = await currentStaffLabel();
        if (!cancelled) setStaffLabel(label);
      } else {
        setRole(null);
        setStaffLabel('');
        if (wasSignedIn.current && !manualSignOut.current) setSessionEnded(true);
      }
    };

    void readSession();

    /* Expiry, a sign-out in another tab, or a refused refresh must lock the
       desk. The callback is the only place that can see those events. */
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        const expired = wasSignedIn.current && !manualSignOut.current;
        setCloudUnlocked(false);
        setRole(null);
        setStaffLabel('');
        setSessionEnded(expired);
        wasSignedIn.current = false;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') void readSession();
    });

    /* Coming back to the tab re-checks the session, so a laptop left open
       does not keep a dead session on screen. */
    const onVisible = () => {
      if (document.visibilityState === 'visible') void readSession();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
      document.removeEventListener('visibilitychange', onVisible);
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
        loadRemoteStorefrontConfig(),
        pullPromoRules(),
        pullPromoRedemptions(),
        pullProductDiscounts(),
        pullSiteContent(),
        pullFaqs(),
        pullCmsArticles(),
        pullStoreSettings(),
        pullDeliveryZones(),
        pullActivity(),
        pullAdminLegalPolicies(),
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
    const [staff, staffRole] = await Promise.all([hasStaffAccess(), getStaffRole()]);
    setSigningIn(false);
    if (!staff || !staffRole) {
      await signOutStaff();
      setSignInError(t('admin.notStaff'));
      return;
    }
    setRole(staffRole);
    setCloudUnlocked(true);
    setPassword('');
    void currentStaffLabel().then(setStaffLabel);
  };

  const lock = async () => {
    manualSignOut.current = true;
    await signOutStaff();
    setCloudUnlocked(false);
    setRole(null);
    setStaffLabel('');
    setSessionEnded(false);
    wasSignedIn.current = false;
    manualSignOut.current = false;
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
    if (updated) {
      void syncInquiryRecord(updated);
      void recordActivity({
        action: 'inquiry.status',
        targetType: 'inquiry',
        targetId: inquiry.reference ?? inquiry.id,
        detail: `${inquiry.status} → ${status}`,
        actorLabel: staffLabel || 'desk',
      });
    }
  };

  const saveInquiryNotes = (inquiry: Inquiry, notes: string) => {
    const updated = setInquiryNotes(inquiry.id, notes);
    if (updated) void syncInquiryRecord(updated);
  };

  /** The signed-in staff member, or a generic desk label when running locally. */
  const actor = staffLabel || (cloudUnlocked ? 'staff' : 'desk');

  type StaffOrderResult = { ok: boolean; reason?: string };

  /**
   * Every desk change is saved to the shared database first. The local order
   * changes only after the server accepts it; on failure it stays at its last
   * confirmed state and the card shows the error for a safe retry.
   */
  const saveOrderStatus = async (order: StoredOrder, status: OrderStatus): Promise<StaffOrderResult> => {
    const outcome = await commitStaffOrderChange({
      preview: previewOrderStatus(order, status, actor),
      sync: (candidate: StoredOrder) => syncOrderRecord(candidate),
      apply: () => updateOrderStatus(order.id, status, actor),
    });
    if (!outcome.ok) {
      notify(
        outcome.reason === 'not_allowed'
          ? t('admin.actionNotAllowed')
          : outcome.reason === 'conflict'
            ? L({
                en: 'Another staff member changed this order first. Refresh the desk and try again.',
                ar: 'قام عضو آخر من الفريق بتغيير هذا الطلب أولًا. حدّث المكتب وحاول مرة أخرى.',
              })
            : outcome.reason === 'timeout'
              ? L({
                  en: 'The shop system did not answer in time. The order was not changed on this device.',
                  ar: 'لم يجب نظام المعرض في الوقت المحدد. لم يتغيّر الطلب على هذا الجهاز.',
                })
              : L({
                  en: 'Could not save the order status. The order was not changed. Try again.',
                  ar: 'تعذّر حفظ حالة الطلب. لم يتغيّر الطلب. حاول مرة أخرى.',
                }),
      );
      return { ok: false, reason: outcome.reason };
    }
    void recordActivity({
      action: 'order.status',
      targetType: 'order',
      targetId: order.reference,
      detail: `${order.status} → ${status}`,
      actorLabel: actor,
    });
    notify(t('admin.statusSaved'));
    return { ok: true };
  };

  const saveOrderPayment = async (order: StoredOrder, status: PaymentStatus): Promise<StaffOrderResult> => {
    const outcome = await commitStaffOrderChange({
      preview: previewOrderPayment(order, status, actor),
      sync: (candidate: StoredOrder) => syncOrderRecord(candidate),
      apply: () => updateOrderPayment(order.id, status, actor),
    });
    if (!outcome.ok) {
      notify(
        outcome.reason === 'not_allowed'
          ? t('admin.actionNotAllowed')
          : outcome.reason === 'conflict'
            ? L({
                en: 'Another staff member changed this order first. Refresh the desk and try again.',
                ar: 'قام عضو آخر من الفريق بتغيير هذا الطلب أولًا. حدّث المكتب وحاول مرة أخرى.',
              })
            : outcome.reason === 'timeout'
              ? L({
                  en: 'The shop system did not answer in time. The order was not changed on this device.',
                  ar: 'لم يجب نظام المعرض في الوقت المحدد. لم يتغيّر الطلب على هذا الجهاز.',
                })
              : L({
                  en: 'Could not save the payment status. The order was not changed. Try again.',
                  ar: 'تعذّر حفظ حالة الدفع. لم يتغيّر الطلب. حاول مرة أخرى.',
                }),
      );
      return { ok: false, reason: outcome.reason };
    }
    void recordActivity({
      action: 'order.payment',
      targetType: 'order',
      targetId: order.reference,
      detail: `${order.paymentStatus ?? 'unpaid'} → ${status}`,
      actorLabel: actor,
    });
    notify(
      status === 'paid'
        ? `${t('admin.paymentStatuses.paid')} — ${order.reference}`
        : `${t('admin.paymentStatuses.unpaid')} — ${order.reference}`,
    );
    return { ok: true };
  };

  const confirmDraft = async (order: StoredOrder): Promise<StaffOrderResult> => {
    const outcome = await commitStaffOrderChange({
      preview: previewConfirmOrder(order, actor),
      sync: (candidate: StoredOrder) => syncOrderRecord(candidate),
      apply: () => confirmOrder(order.id, actor),
    });
    if (!outcome.ok) {
      notify(
        outcome.reason === 'not_allowed'
          ? t('admin.actionNotAllowed')
          : outcome.reason === 'conflict'
            ? L({
                en: 'Another staff member changed this order first. Refresh the desk and try again.',
                ar: 'قام عضو آخر من الفريق بتغيير هذا الطلب أولًا. حدّث المكتب وحاول مرة أخرى.',
              })
            : outcome.reason === 'timeout'
              ? L({
                  en: 'The shop system did not answer in time. The order was not changed on this device.',
                  ar: 'لم يجب نظام المعرض في الوقت المحدد. لم يتغيّر الطلب على هذا الجهاز.',
                })
              : L({
                  en: 'Could not confirm the order. The order was not changed. Try again.',
                  ar: 'تعذّر تأكيد الطلب. لم يتغيّر الطلب. حاول مرة أخرى.',
                }),
      );
      return { ok: false, reason: outcome.reason };
    }
    void recordActivity({
      action: 'order.confirm',
      targetType: 'order',
      targetId: order.reference,
      actorLabel: actor,
    });
    return { ok: true };
  };

  if (!isCloudEnabled) {
    return (
      <div className="container-page flex min-h-[60vh] items-center justify-center py-16">
        <div className="w-full max-w-md rounded-[24px] border border-hairline bg-white p-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald text-gold-soft">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="mt-3 text-[18px] font-bold text-emerald">
            {L({ en: 'The desk needs the shared database', ar: 'يحتاج المكتب قاعدة البيانات المشتركة' })}
          </h1>
          <p className="mt-1 text-[11.5px] leading-relaxed text-stone">
            {L({
              en: 'Desk sign-in is online only. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then reload this page.',
              ar: 'تسجيل الدخول إلى المكتب عبر الإنترنت فقط. أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY ثم أعد تحميل الصفحة.',
            })}
          </p>
        </div>
      </div>
    );
  }

  if (checkingSession) {
    return (
      <div className="container-page flex min-h-[60vh] items-center justify-center py-16">
        <p role="status" className="flex items-center gap-2 text-[12px] text-stone">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {L({ en: 'Checking your staff session…', ar: 'جارٍ التحقق من جلسة الفريق…' })}
        </p>
      </div>
    );
  }

  if (!cloudUnlocked) {
    return (
      <div className="container-page flex min-h-[60vh] items-center justify-center py-16">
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
              placeholder={L({ en: 'Enter your email', ar: 'أدخل بريدك الإلكتروني' })}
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
              placeholder={L({ en: 'Enter your password', ar: 'أدخل كلمة المرور' })}
              className="input-field"
              required
            />

            {sessionEnded && (
              <p role="status" className="mt-3 rounded-xl border border-gold/40 bg-sand/60 p-2.5 text-[10.5px] leading-relaxed text-ink">
                {L({
                  en: 'Your session ended. Sign in again to continue.',
                  ar: 'انتهت جلستك. سجّل الدخول من جديد للمتابعة.',
                })}
              </p>
            )}

            {signInError && (
              <p role="alert" className="mt-2 text-[11px] text-terracotta">
                {signInError}
              </p>
            )}

            <div className="mt-3 text-end">
              <Link to="/admin/forgot-password" className="text-[11px] font-semibold text-emerald underline underline-offset-4">
                {t('admin.forgotPassword')}
              </Link>
            </div>

            <button type="submit" disabled={signingIn} className="btn-primary mt-4 w-full">
              {signingIn ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {t('admin.signIn')}
            </button>

            <p className="mt-3 text-[10px] leading-relaxed text-stone">
              {L({
                en: 'Admin and Staff accounts require an internet connection. No local passcode.',
                ar: 'يتطلب حسابا المسؤول والموظف اتصالاً بالإنترنت. لا يوجد رمز دخول محلي.',
              })}
            </p>
          </form>
      </div>
    );
  }

  const rawSection = location.pathname.replace(/^\/admin\/?/, '').split('/')[0];
  const knownSection = (ADMIN_SECTIONS as string[]).includes(rawSection);
  if (rawSection !== '' && !knownSection) return <Navigate to="/admin" replace />;
  const section: AdminSection = (knownSection ? rawSection : 'overview') as AdminSection;
  const canOpenSection = section === 'overview' || allowedTabs.includes(section);
  if (!canOpenSection) return <Navigate to="/admin" replace />;
  const sectionTitle = adminSectionTitle(section);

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

  const ORDERS_PER_PAGE = 10;
  const orderPageCount = Math.max(1, Math.ceil(visibleOrders.length / ORDERS_PER_PAGE));
  const safeOrderPage = Math.min(orderPage, orderPageCount);
  const pageOrders = visibleOrders.slice(
    (safeOrderPage - 1) * ORDERS_PER_PAGE,
    safeOrderPage * ORDERS_PER_PAGE,
  );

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
          fulfilment: order.fulfilment ?? 'delivery',
          address:
            order.fulfilment === 'pickup'
              ? [order.pickup?.showroom, order.pickup?.date, order.pickup?.time].filter(Boolean).join(' · ')
              : [order.delivery?.city, order.delivery?.area, order.delivery?.address]
                  .filter(Boolean)
                  .join(' · ') || order.zoneName.en,
          items: order.lines
            .map((line) => `${line.quantity}× ${line.productId}${line.options?.size ? ` (${line.options.size})` : ''}`)
            .join('; '),
          status: order.status,
          payment: order.paymentStatus ?? 'unpaid',
          paidBy: order.paidBy ?? '',
          subtotal: order.subtotal,
          delivery: order.deliveryFee,
          total: order.total,
          notes: order.customer.notes ?? '',
          source: order.sourcePage ?? '',
        })),
      ),
    );
  };

  return (
    <div className="container-page py-6 sm:py-8">
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6">
        <AdminSidebar
          role={effectiveRole}
          staffLabel={staffLabel}
          onSignOut={() => void lock()}
        />

        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label={L({ en: 'Open admin menu', ar: 'فتح قائمة الإدارة' })}
                aria-expanded={drawerOpen}
                aria-controls="admin-mobile-nav"
                className="btn-icon h-9 w-9 shrink-0 lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <p className="eyebrow">{t('admin.title')}</p>
                <h1 className="mt-1 truncate text-[20px] font-bold text-emerald sm:text-[22px]">
                  {L(sectionTitle)}
                </h1>
              </div>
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
              {isOwner && (
                <button
                  type="button"
                  onClick={exportAll}
                  className="btn-outline px-4 py-2 text-[11px]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('admin.export')}
                </button>
              )}
              {mayDelete && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/30 px-4 py-2 text-[11px] font-semibold text-terracotta"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('admin.clear')}
                </button>
              )}
            </div>
          </div>

          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] text-stone">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-mist px-2 py-0.5 font-semibold text-emerald">
              {t('admin.liveData')}
            </span>
            {effectiveRole && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald/25 px-2 py-0.5 font-semibold text-emerald">
                {effectiveRole === 'admin' ? t('admin.roles.admin') : t('admin.roles.staff')}
              </span>
            )}
            {syncedAt ? `${t('admin.lastSynced')} ${formatDate(syncedAt)}` : null}
          </p>

          {syncError && (
            <p role="status" className="mt-4 rounded-xl border border-gold/30 bg-sand/60 p-3 text-[10.5px] leading-relaxed text-stone">
              {syncError}
            </p>
          )}

          <div className="mt-5">
            {section === 'overview' && <Overview canSeeEnquiries={canSeeEnquiries} />}

      {section === 'marketing' && isOwner && (
        <div className="mt-6">
          <PromoManager />
        </div>
      )}

      {section === 'newsletter' && isOwner && (
        <div className="mt-6">
          <NewsletterPanel />
        </div>
      )}

      {section === 'products' && isOwner && (
        <div className="mt-6 space-y-6">
          <ProductManager />
          <ProductPricing />
        </div>
      )}

      {section === 'moderation' && (
        <div className="mt-6">
          <ModerationPanel />
        </div>
      )}

      {section === 'content' && isOwner && (
        <div className="mt-6">
          <ContentStudio />
        </div>
      )}

      {section === 'legal' && isOwner && (
        <div className="mt-6">
          <LegalPoliciesPanel actorLabel={staffLabel || 'Store Owner'} />
        </div>
      )}

      {section === 'delivery' && isOwner && (
        <div className="mt-6">
          <DeliveryZonesPanel />
        </div>
      )}

      {section === 'settings' && isOwner && (
        <div className="mt-6">
          <StoreSettingsPanel />
        </div>
      )}

      {section === 'analytics' && isOwner && (
        <div className="mt-6">
          <AnalyticsPanel />
        </div>
      )}

      {section === 'activity' && isOwner && (
        <div className="mt-6">
          <ActivityLogPanel />
        </div>
      )}

      {section === 'backup' && isOwner && (
        <div className="mt-6">
          <BackupPanel />
        </div>
      )}

      {section === 'storefront' && (
        <div className="mt-6">
          <StorefrontControls />
        </div>
      )}

      {section === 'staff' && isOwner && (
        <section className="mt-6">
          <p className="eyebrow">{t('admin.title')}</p>
          <h2 className="mt-1 text-[20px] font-bold text-emerald">{t('admin.roles.title')}</h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">
            {t('admin.roles.body')}
          </p>
          <div className="mt-4">
            <StaffAccounts />
          </div>
        </section>
      )}

      {section === 'bot' && (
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

      {section === 'mascot' && (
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

      {section === 'desk' && (
        <>
          {canSeeEnquiries && (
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
      )}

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
            {pageOrders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                onStatus={saveOrderStatus}
                onConfirm={confirmDraft}
                onPayment={saveOrderPayment}
                canManage={unlocked}
                staffLabel={staffLabel || undefined}
                onInvoice={setInvoiceOrder}
              />
            ))}
          </ul>
        )}
        {orderPageCount > 1 && (
          <div className="mt-3 flex items-center justify-center gap-2 text-[10.5px] text-stone">
            <button
              type="button"
              disabled={safeOrderPage <= 1}
              onClick={() => setOrderPage((page) => Math.max(1, page - 1))}
              className="rounded-full border border-hairline bg-white px-3 py-1 font-semibold disabled:opacity-40"
            >
              {L({ en: 'Previous', ar: 'السابق' })}
            </button>
            <span className="tabular-nums">
              {safeOrderPage} / {orderPageCount}
            </span>
            <button
              type="button"
              disabled={safeOrderPage >= orderPageCount}
              onClick={() => setOrderPage((page) => Math.min(orderPageCount, page + 1))}
              className="rounded-full border border-hairline bg-white px-3 py-1 font-semibold disabled:opacity-40"
            >
              {L({ en: 'Next', ar: 'التالي' })}
            </button>
          </div>
        )}
      </section>

      {isOwner && (<>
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
      </>)}
        </>
      )}

            <p className="mt-8 flex items-start gap-2 rounded-xl border border-gold/30 bg-sand/60 p-3 text-[10.5px] leading-relaxed text-stone">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
              {t('admin.hint')}
            </p>
          </div>
        </div>
      </div>

      {invoiceOrder && (
        <InvoiceDialog order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />
      )}

      <AdminDrawer
        open={drawerOpen}
        role={effectiveRole}
        staffLabel={staffLabel}
        onClose={() => setDrawerOpen(false)}
        onSignOut={() => void lock()}
      />
    </div>
  );
}
