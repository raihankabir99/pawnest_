import type { ReactNode } from 'react';
import { useLocale } from '../../context/LocaleContext';
import BrandMark from '../brand/BrandMark';
import LanguageSwitcher from '../layout/LanguageSwitcher';

/**
 * Clean standalone layout for Admin sign-in and password recovery. The public
 * store header, footer and floating widgets are not rendered on /admin routes.
 */
export default function AdminAuthLayout({ children }: { children: ReactNode }) {
  const { L } = useLocale();
  return (
    <div className="flex min-h-screen flex-col bg-ivory">
      <header className="border-b border-hairline bg-white/70">
        <div className="container-page flex h-14 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="h-8 w-8" />
            <div className="min-w-0 leading-tight">
              <p className="font-editorial text-[16px] text-emerald">PawNest</p>
              <p className="truncate text-[9px] font-semibold uppercase tracking-[0.16em] text-gold-ink">
                {L({ en: 'Admin & Staff', ar: 'الإدارة والفريق' })}
              </p>
            </div>
          </div>
          <div className="shrink-0 rounded-full bg-emerald-deep p-0.5">
            <LanguageSwitcher variant="pill" />
          </div>
        </div>
      </header>
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
