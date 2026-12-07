import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { useDismiss } from '../../lib/useDismiss';
import { waLink, waMessages } from '../../lib/whatsapp';
import { navLinks } from '../../data/content';
import BrandMark from '../brand/BrandMark';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import LanguageSwitcher from './LanguageSwitcher';

export default function MobileMenu() {
  const { menuOpen, closeMenu } = useStore();
  const { t } = useLocale();
  useDismiss(menuOpen, closeMenu);

  if (!menuOpen) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={closeMenu}
        className="absolute inset-0 h-full w-full cursor-default bg-ink/45 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('nav.menuTitle')}
        className="drawer-panel absolute inset-y-0 start-0 flex w-[86%] max-w-[340px] flex-col bg-ivory shadow-drawer"
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <Link to="/" onClick={closeMenu} className="flex items-center gap-2.5">
            <BrandMark className="h-9 w-9" />
            <span className="font-editorial text-[17px] font-bold leading-tight text-emerald">
              PawNest
              <span className="mt-0.5 block text-[9px] font-medium uppercase tracking-[0.2em] text-stone">
                AL HOFUF · AL AHSA
              </span>
            </span>
          </Link>
          <button type="button" onClick={closeMenu} className="btn-icon" aria-label={t('common.close')}>
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label={t('nav.menuTitle')}>
          <ul className="space-y-1">
            <li>
              <Link
                to="/"
                onClick={closeMenu}
                className="flex items-center justify-between rounded-xl px-3 py-3 text-[14px] font-medium text-ink transition hover:bg-sand"
              >
                {t('common.home')}
              </Link>
            </li>
            {navLinks.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  onClick={closeMenu}
                  className="flex items-center justify-between rounded-xl px-3 py-3 text-[14px] font-medium text-ink transition hover:bg-sand"
                >
                  {t(link.labelKey)}
                </Link>
              </li>
            ))}
            <li>
              <Link
                to="/wishlist"
                onClick={closeMenu}
                className="flex items-center justify-between rounded-xl px-3 py-3 text-[14px] font-medium text-ink transition hover:bg-sand"
              >
                {t('common.wishlist')}
              </Link>
            </li>
            <li>
              <Link
                to="/cart"
                onClick={closeMenu}
                className="flex items-center justify-between rounded-xl px-3 py-3 text-[14px] font-medium text-ink transition hover:bg-sand"
              >
                {t('common.cart')}
              </Link>
            </li>
          </ul>

          <div className="mt-5 rounded-2xl bg-sand p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone">
              {t('common.visit')}
            </p>
            <p className="mt-2 text-[12px] leading-relaxed text-ink/75">{t('visit.addressValue')}</p>
            <p className="mt-1 text-[12px] text-ink/75">
              {t('visit.hoursSatThu')} · {t('visit.hoursSatThuValue')}
            </p>
            <p className="mt-0.5 text-[11px] text-ink/60">
              {t('visit.hoursFri')} · {t('visit.hoursFriValue')}
            </p>
          </div>
        </nav>

        <div className="space-y-2 border-t border-hairline p-4">
          <div className="mb-3 flex items-center justify-between rounded-2xl bg-sand px-4 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone">
              {t('language.label')}
            </span>
            <LanguageSwitcher variant="block" className="!p-1" />
          </div>
          <a
            href={waLink(waMessages.general())}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-whatsapp w-full"
          >
            <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
            {t('visit.whatsappCta')}
          </a>
        </div>
      </div>
    </div>
  );
}
