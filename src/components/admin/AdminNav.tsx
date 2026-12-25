import { useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  ClipboardList,
  DatabaseBackup,
  Globe,
  LayoutDashboard,
  LayoutTemplate,
  Menu,
  Scale,
  LogOut,
  MailPlus,
  Package,
  Percent,
  Settings2,
  Star,
  Truck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { cx } from '../../lib/format';
import type { DeskRole } from '../../lib/roles.mjs';
import BrandMark from '../brand/BrandMark';
import LanguageSwitcher from '../layout/LanguageSwitcher';

export type AdminSection =
  | 'overview'
  | 'desk'
  | 'delivery'
  | 'marketing'
  | 'newsletter'
  | 'products'
  | 'moderation'
  | 'storefront'
  | 'content'
  | 'legal'
  | 'bots'
  | 'staff'
  | 'settings'
  | 'analytics'
  | 'activity'
  | 'backup';

export const ADMIN_SECTIONS: AdminSection[] = [
  'overview',
  'desk',
  'delivery',
  'marketing',
  'newsletter',
  'products',
  'moderation',
  'storefront',
  'content',
  'legal',
  'bots',
  'staff',
  'settings',
  'analytics',
  'activity',
  'backup',
];

interface NavItem {
  id: AdminSection;
  path: string;
  icon: LucideIcon;
  ownerOnly: boolean;
  label: { en: string; ar: string };
}

interface NavGroup {
  id: string;
  label: { en: string; ar: string } | null;
  items: NavItem[];
}

const GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: null,
    items: [
      {
        id: 'overview',
        path: '/admin',
        icon: LayoutDashboard,
        ownerOnly: false,
        label: { en: 'Overview', ar: 'نظرة عامة' },
      },
    ],
  },
  {
    id: 'operations',
    label: { en: 'Operations', ar: 'العمليات' },
    items: [
      {
        id: 'desk',
        path: '/admin/desk',
        icon: ClipboardList,
        ownerOnly: false,
        label: { en: 'Order desk', ar: 'مكتب الطلبات' },
      },
      {
        id: 'delivery',
        path: '/admin/delivery',
        icon: Truck,
        ownerOnly: true,
        label: { en: 'Delivery zones', ar: 'مناطق التوصيل' },
      },
    ],
  },
  {
    id: 'catalog',
    label: { en: 'Catalogue', ar: 'الكتالوج' },
    items: [
      {
        id: 'products',
        path: '/admin/products',
        icon: Package,
        ownerOnly: true,
        label: { en: 'Products & pricing', ar: 'المنتجات والأسعار' },
      },
    ],
  },
  {
    id: 'marketing',
    label: { en: 'Marketing', ar: 'التسويق' },
    items: [
      {
        id: 'marketing',
        path: '/admin/marketing',
        icon: Percent,
        ownerOnly: true,
        label: { en: 'Promo codes', ar: 'رموز الخصم' },
      },
      {
        id: 'newsletter',
        path: '/admin/newsletter',
        icon: MailPlus,
        ownerOnly: true,
        label: { en: 'Email subscribers', ar: 'مشتركو البريد' },
      },
    ],
  },
  {
    id: 'content',
    label: { en: 'Content', ar: 'المحتوى' },
    items: [
      {
        id: 'storefront',
        path: '/admin/storefront',
        icon: LayoutTemplate,
        ownerOnly: true,
        label: { en: 'Homepage', ar: 'الصفحة الرئيسية' },
      },
      {
        id: 'content',
        path: '/admin/content',
        icon: BookOpen,
        ownerOnly: true,
        label: { en: 'Journal, About & FAQ', ar: 'المجلة ومن نحن والأسئلة' },
      },
      {
        id: 'legal',
        path: '/admin/legal',
        icon: Scale,
        ownerOnly: true,
        label: { en: 'Legal & Policies', ar: 'السياسات القانونية' },
      },
    ],
  },
  {
    id: 'care',
    label: { en: 'Customer care', ar: 'رعاية العملاء' },
    items: [
      {
        id: 'moderation',
        path: '/admin/moderation',
        icon: Star,
        ownerOnly: true,
        label: { en: 'Reviews & Q&A', ar: 'التقييمات والأسئلة' },
      },
    ],
  },
  {
    id: 'automation',
    label: { en: 'Automation', ar: 'الأتمتة' },
    items: [
      {
        id: 'bots',
        path: '/admin/bots',
        icon: Bot,
        ownerOnly: true,
        label: { en: 'Bot Management', ar: 'إدارة البوتات' },
      },
    ],
  },
  {
    id: 'system',
    label: { en: 'System', ar: 'النظام' },
    items: [
      {
        id: 'staff',
        path: '/admin/staff',
        icon: Users,
        ownerOnly: true,
        label: { en: 'Staff & roles', ar: 'الموظفون والأدوار' },
      },
      {
        id: 'settings',
        path: '/admin/settings',
        icon: Settings2,
        ownerOnly: true,
        label: { en: 'Store settings', ar: 'إعدادات المتجر' },
      },
      {
        id: 'analytics',
        path: '/admin/analytics',
        icon: BarChart3,
        ownerOnly: true,
        label: { en: 'Business analytics', ar: 'تحليلات الأعمال' },
      },
      {
        id: 'activity',
        path: '/admin/activity',
        icon: Activity,
        ownerOnly: true,
        label: { en: 'Activity log', ar: 'سجل النشاط' },
      },
      {
        id: 'backup',
        path: '/admin/backup',
        icon: DatabaseBackup,
        ownerOnly: true,
        label: { en: 'Backup & export', ar: 'النسخ الاحتياطي والتصدير' },
      },
    ],
  },
];

function canSee(item: NavItem, role: DeskRole | null): boolean {
  return !item.ownerOnly || role === 'admin';
}

function NavList({ role, onNavigate }: { role: DeskRole | null; onNavigate?: () => void }) {
  const { L } = useLocale();
  return (
    <nav aria-label={L({ en: 'Admin sections', ar: 'أقسام الإدارة' })} className="flex flex-col gap-4">
      {GROUPS.map((group) => {
        const items = group.items.filter((item) => canSee(item, role));
        if (items.length === 0) return null;
        return (
          <div key={group.id}>
            {group.label && (
              <p className="px-3 text-[9px] font-semibold uppercase tracking-[0.16em] text-stone/70">
                {L(group.label)}
              </p>
            )}
            <ul className="mt-1.5 space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <NavLink
                      to={item.path}
                      end={item.path === '/admin'}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cx(
                          'flex min-h-[40px] items-center gap-2.5 rounded-xl px-3 text-[12px] font-semibold transition',
                          isActive
                            ? 'bg-emerald text-ivory shadow-sm'
                            : 'text-ink/75 hover:bg-sand hover:text-emerald',
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{L(item.label)}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function Identity({ role, staffLabel }: { role: DeskRole | null; staffLabel: string }) {
  const { L } = useLocale();
  return (
    <div className="rounded-xl border border-hairline bg-ivory/70 px-3 py-2.5">
      <p className="truncate text-[11px] font-semibold text-ink" dir="ltr">
        {staffLabel || '—'}
      </p>
      <p className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-emerald">
        {role === 'admin' ? L({ en: 'Owner', ar: 'المالك' }) : L({ en: 'Shop staff', ar: 'موظف المتجر' })}
      </p>
    </div>
  );
}

/** Compact Admin header. Mobile has one menu button; public navigation is never shown. */

function ViewWebsiteLink({
  onClick,
  compact = false,
}: {
  onClick?: () => void;
  compact?: boolean;
}) {
  const { L } = useLocale();
  return (
    <Link
      to="/"
      onClick={onClick}
      className={cx(
        'inline-flex items-center justify-center gap-2 font-semibold transition',
        compact
          ? 'hidden h-9 shrink-0 rounded-full border border-hairline bg-white px-3 text-[11px] text-emerald hover:border-emerald/40 hover:bg-emerald-mist sm:inline-flex'
          : 'flex min-h-[38px] w-full rounded-xl border border-emerald/25 bg-emerald-mist/60 px-3 text-[11.5px] text-emerald hover:border-emerald hover:bg-emerald hover:text-ivory',
      )}
    >
      <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="whitespace-nowrap">{L({ en: 'View Website', ar: 'عرض الموقع' })}</span>
    </Link>
  );
}

/** Compact Admin header. Mobile has one menu button; public store links stay limited to View Website. */
export function AdminHeader({
  title,
  drawerOpen,
  onOpenMenu,
}: {
  title: { en: string; ar: string };
  drawerOpen: boolean;
  onOpenMenu: () => void;
}) {
  const { L } = useLocale();
  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-ivory/95 backdrop-blur-xl">
      <div className="container-page flex h-14 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label={L({ en: 'Open admin menu', ar: 'فتح قائمة الإدارة' })}
            aria-expanded={drawerOpen}
            aria-controls="admin-mobile-nav"
            className="btn-icon h-9 w-9 shrink-0 lg:hidden"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          <Link to="/admin" className="flex shrink-0 items-center gap-2">
            <BrandMark className="h-7 w-7" />
            <span className="font-editorial text-[16px] font-bold leading-none text-emerald">PawNest</span>
          </Link>
          <span className="hidden shrink-0 text-[9px] font-semibold uppercase tracking-[0.16em] text-gold-ink sm:inline">
            {L({ en: 'Admin', ar: 'الإدارة' })}
          </span>
          <span className="min-w-0 truncate border-hairline text-[11.5px] font-semibold text-ink/70 sm:border-s sm:ps-3">
            {L(title)}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ViewWebsiteLink compact />
          <div className="shrink-0 rounded-full bg-emerald-deep p-0.5">
            <LanguageSwitcher variant="pill" />
          </div>
        </div>
      </div>
    </header>
  );
}

export function AdminSidebar({
  role,
  staffLabel,
  onSignOut,
}: {
  role: DeskRole | null;
  staffLabel: string;
  onSignOut: () => void;
}) {
  const { L } = useLocale();
  return (
    <aside className="sticky top-[4.5rem] hidden h-[calc(100dvh-6rem)] min-h-[26rem] flex-col rounded-[22px] border border-hairline bg-white p-4 lg:flex">
      <div className="flex items-center gap-2.5 px-1.5">
        <BrandMark className="h-8 w-8" />
        <div className="min-w-0">
          <p className="font-editorial text-[15px] leading-none text-emerald">PawNest</p>
          <p className="mt-1 text-[8.5px] font-semibold uppercase tracking-[0.16em] text-gold-ink">
            {L({ en: 'Control center', ar: 'مركز التحكم' })}
          </p>
        </div>
      </div>

      <div className="mt-5 flex-1 overflow-y-auto">
        <NavList role={role} />
      </div>

      <div className="mt-4 space-y-2.5 border-t border-hairline pt-3">
        <ViewWebsiteLink />
        <Identity role={role} staffLabel={staffLabel} />
        <button
          type="button"
          onClick={onSignOut}
          className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-hairline px-3 text-[11px] font-semibold text-stone transition hover:border-terracotta/40 hover:text-terracotta"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          {L({ en: 'Sign out', ar: 'تسجيل الخروج' })}
        </button>
      </div>
    </aside>
  );
}

export function AdminDrawer({
  open,
  role,
  staffLabel,
  onClose,
  onSignOut,
}: {
  open: boolean;
  role: DeskRole | null;
  staffLabel: string;
  onClose: () => void;
  onSignOut: () => void;
}) {
  const { L } = useLocale();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[75] lg:hidden">
      <button
        type="button"
        aria-label={L({ en: 'Close menu', ar: 'إغلاق القائمة' })}
        onClick={onClose}
        className="absolute inset-0 bg-emerald-deep/45 backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        id="admin-mobile-nav"
        role="dialog"
        aria-modal="true"
        aria-label={L({ en: 'Admin menu', ar: 'قائمة الإدارة' })}
        style={{ insetInlineStart: 0 }}
        className="absolute inset-y-0 flex w-[82%] max-w-[17rem] flex-col bg-white p-4 shadow-drawer"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-8 w-8" />
            <p className="font-editorial text-[15px] text-emerald">PawNest</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={L({ en: 'Close menu', ar: 'إغلاق القائمة' })}
            className="btn-icon h-9 w-9"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 flex-1 overflow-y-auto">
          <NavList role={role} onNavigate={onClose} />
        </div>

        <div className="mt-4 space-y-2.5 border-t border-hairline pt-3">
          <ViewWebsiteLink onClick={onClose} />
          <Identity role={role} staffLabel={staffLabel} />
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-hairline px-3 text-[11.5px] font-semibold text-stone"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {L({ en: 'Sign out', ar: 'تسجيل الخروج' })}
          </button>
        </div>
      </div>
    </div>
  );
}

export function adminSectionTitle(section: AdminSection): { en: string; ar: string } {
  for (const group of GROUPS) {
    for (const item of group.items) {
      if (item.id === section) return item.label;
    }
  }
  return { en: 'Overview', ar: 'نظرة عامة' };
}
