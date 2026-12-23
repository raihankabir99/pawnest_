import { Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import AnnouncementBar from './components/layout/AnnouncementBar';
import Navbar from './components/layout/Navbar';
import MobileMenu from './components/layout/MobileMenu';
import CartDrawer from './components/layout/CartDrawer';
import SearchDrawer from './components/layout/SearchDrawer';
import Footer from './components/layout/Footer';
import NewsletterPopup from './components/newsletter/NewsletterPopup';
import Toast from './components/ui/Toast';
import VisitBar from './components/layout/VisitBar';
import CompareDrawer from './components/birds/CompareDrawer';
import ChatBot from './components/bot/ChatBot';
import BirdBotAssistant from './components/bot/BirdBotAssistant';
import { PageSkeleton } from './components/ui/Skeleton';
import RouteErrorBoundary from './components/ui/RouteErrorBoundary';
import { lazyWithRetry } from './lib/lazyRoute';
import { useLocale } from './context/LocaleContext';
import { loadMascotConfig } from './lib/botStore';
import { syncPublicKnowledge } from './lib/birdbotConfig';
import { loadRemoteStorefrontConfig } from './lib/storefrontConfig';
import { pullQuestions } from './lib/qaStore';
import { installWhatsAppTracking } from './lib/analytics';
import { initSubmissions } from './lib/submissions';
import { pullPromoRules } from './lib/promoCodes';
import { pullProductDiscounts } from './lib/productDiscounts';
import { ensureCatalogLoaded } from './lib/catalog';
import { pullStoreSettings } from './lib/storeSettings';
import { pullDeliveryZones } from './lib/deliveryZones';
import { pullPublishedLegalPolicies } from './lib/legalStore';

// Route-level code splitting: each page ships its own chunk, so the first
// paint only carries the shell, the hero and the shared UI.
const Home = lazyWithRetry(() => import('./pages/Home'), 'home');
const Shop = lazyWithRetry(() => import('./pages/Shop'), 'shop');
const ProductDetail = lazyWithRetry(() => import('./pages/ProductDetail'), 'product-detail');
const Birds = lazyWithRetry(() => import('./pages/Birds'), 'birds');
const BirdDetail = lazyWithRetry(() => import('./pages/BirdDetail'), 'bird-detail');
const Cart = lazyWithRetry(() => import('./pages/Cart'), 'cart');
const Wishlist = lazyWithRetry(() => import('./pages/Wishlist'), 'wishlist');
const About = lazyWithRetry(() => import('./pages/About'), 'about');
const Contact = lazyWithRetry(() => import('./pages/Contact'), 'contact');
const CareJournal = lazyWithRetry(() => import('./pages/CareJournal'), 'care-journal');
const Gallery = lazyWithRetry(() => import('./pages/Gallery'), 'gallery');
const CareArticle = lazyWithRetry(() => import('./pages/CareArticle'), 'care-article');
const Admin = lazyWithRetry(() => import('./pages/Admin'), 'admin');
const AdminPasswordRecovery = lazyWithRetry(() => import('./pages/AdminPasswordRecovery'), 'admin-password-recovery');
const Unsubscribe = lazyWithRetry(() => import('./pages/Unsubscribe'), 'unsubscribe');
const LegalPolicyPage = lazyWithRetry(() => import('./pages/LegalPolicyPage'), 'legal-policy');
const NotFound = lazyWithRetry(() => import('./pages/NotFound'), 'not-found');

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export default function App() {
  const { t } = useLocale();
  const { pathname } = useLocation();
  // Admin and password recovery use their own header and layout. Public store
  // chrome (announcement bar, navbar, footer, drawers, chat) is never mounted there.
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');

  // The shipped mascot configuration is fetched once; the bird stays hidden
  // until it settles, so no visitor sees a flash of the wrong behaviour.
  // Public active KB entries are synced in parallel with offline fallback.
  useEffect(() => {
    void loadMascotConfig();
    void syncPublicKnowledge();
    void loadRemoteStorefrontConfig();
    void pullQuestions(false);
    // Owner-set codes and product discounts reach every storefront on boot, so
    // a customer never sees a stale price or an old promo rule.
    void pullPromoRules();
    void pullProductDiscounts();
    void ensureCatalogLoaded();
    // Owner-published contact, hours, social and SEO settings reach every device.
    void pullStoreSettings();
    // Delivery zones come from the shared table; cache and fallback are labelled.
    void pullDeliveryZones();
    // Only published, placeholder-free legal policies are ever pulled publicly.
    void pullPublishedLegalPolicies();
  }, []);

  // One delegated listener covers every WhatsApp / phone link in the shop.
  useEffect(() => installWhatsAppTracking(), []);

  // Retries submissions queued while the kiosk was offline.
  useEffect(() => {
    initSubmissions();
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-ivory">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-emerald focus:px-4 focus:py-2 focus:text-[12px] focus:text-ivory"
      >
        {t('common.skipToContent')}
      </a>

      <ScrollToTop />
      {!isAdminRoute && (
        <>
          <AnnouncementBar />
          <Navbar />
        </>
      )}

      <main id="main" className="flex-1">
        <RouteErrorBoundary resetKey={pathname}>
          <Suspense fallback={<PageSkeleton />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/shop" element={<Shop />} />
              <Route path="/product/:id" element={<ProductDetail />} />
              <Route path="/birds" element={<Birds />} />
              <Route path="/birds/:id" element={<BirdDetail />} />
              <Route path="/journal" element={<CareJournal />} />
              <Route path="/journal/:slug" element={<CareArticle />} />
              <Route path="/gallery" element={<Gallery />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/wishlist" element={<Wishlist />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/admin/forgot-password" element={<AdminPasswordRecovery mode="request" />} />
              <Route path="/admin/update-password" element={<AdminPasswordRecovery mode="update" />} />
              <Route path="/admin/*" element={<Admin />} />
              <Route path="/privacy" element={<LegalPolicyPage slug="privacy" />} />
              <Route path="/terms" element={<LegalPolicyPage slug="terms" />} />
              <Route path="/shipping-delivery" element={<LegalPolicyPage slug="shipping-delivery" />} />
              <Route path="/returns-refunds" element={<LegalPolicyPage slug="returns-refunds" />} />
              <Route path="/complaints" element={<LegalPolicyPage slug="complaints" />} />
              <Route path="/unsubscribe" element={<Unsubscribe />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </main>

      {!isAdminRoute && (
        <>
          <Footer />
          <NewsletterPopup />
          <MobileMenu />
          <CartDrawer />
          <SearchDrawer />
          <CompareDrawer />
        </>
      )}
      <Toast />
      {!isAdminRoute && (
        <>
          <VisitBar />
          <BirdBotAssistant />
          <ChatBot />
        </>
      )}
    </div>
  );
}
