import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Heart, Menu, Search, ShoppingBag } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { navLinks } from '../../data/content';
import { useStoreSettings } from '../../lib/storeSettings';
import BrandMark from '../brand/BrandMark';

export default function Navbar() {
  const { t } = useLocale();
  const { cartCount, wishlistCount, openCart, openSearch, openMenu } = useStore();
  const { storeName } = useStoreSettings();
  const brandName = storeName.trim() || 'PawNest';
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setScrolled(window.scrollY > 24);
  }, [location.pathname]);

  const isActive = (to: string) => {
    if (to.includes('?')) {
      return `${location.pathname}${location.search}` === to;
    }
    return location.pathname === to;
  };

  return (
    <header className="sticky top-0 z-40">
      <div
        className={`border-b transition-all duration-500 ${
          scrolled
            ? 'border-hairline bg-ivory/95 shadow-[0_18px_40px_-34px_rgba(8,42,32,0.55)] backdrop-blur-xl'
            : 'border-transparent bg-ivory/80 backdrop-blur-md'
        }`}
      >
        <div className="container-page flex h-[64px] items-center justify-between gap-2 sm:h-[76px] sm:gap-3">
          <div className="flex min-w-0 items-center gap-2 lg:gap-6">
            <button
              type="button"
              onClick={openMenu}
              className="btn-icon h-9 w-9 shrink-0 sm:h-10 sm:w-10 lg:hidden"
              aria-label={t('common.menu')}
            >
              <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            <Link
              to="/"
              className="group flex min-w-0 items-center gap-2.5"
              aria-label={`${brandName} — ${t('common.home')}`}
            >
              <BrandMark className="h-9 w-9 shrink-0 transition-transform duration-500 group-hover:rotate-[-4deg] sm:h-[42px] sm:w-[42px]" />
              <span className="font-editorial text-[18px] font-bold leading-tight tracking-tight text-emerald sm:text-[21px]">
                {brandName}
              </span>
            </Link>
          </div>

          <nav className="hidden items-center gap-7 lg:flex" aria-label={t('nav.menuTitle')}>
            {navLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={`nav-link ${isActive(link.to) ? 'nav-link-active' : ''}`}
              >
                {t(link.labelKey)}
              </NavLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={openSearch}
              className="btn-icon h-9 w-9 sm:h-10 sm:w-10"
              aria-label={t('nav.searchPlaceholder')}
            >
              <Search className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            <Link
              to="/wishlist"
              className="btn-icon relative h-9 w-9 sm:h-10 sm:w-10"
              aria-label={
                wishlistCount > 0
                  ? `${t('common.wishlist')} — ${wishlistCount}`
                  : t('common.wishlist')
              }
            >
              <Heart className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" aria-hidden="true" />
              {wishlistCount > 0 && (
                <span className="absolute -top-0.5 -end-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-terracotta px-1 text-[10px] font-bold text-white">
                  {wishlistCount}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={openCart}
              className="relative ms-0.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald px-3 text-ivory transition hover:bg-emerald-deep sm:ms-1 sm:h-10 sm:gap-2 sm:px-4"
              aria-label={`${t('common.cart')} — ${cartCount}`}
            >
              <ShoppingBag className="h-[17px] w-[17px]" aria-hidden="true" />
              <span className="hidden text-[12px] font-semibold sm:inline">{t('common.cart')}</span>
              <span className="flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-emerald-deep">
                {cartCount}
              </span>
            </button>

          </div>
        </div>
      </div>
    </header>
  );
}
