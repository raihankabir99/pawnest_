import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CartBundleLine, CartLine, WishlistEntry, WishlistType } from '../types';
import { products } from '../data/products';
import { STORAGE_KEYS, driver } from '../lib/persistence';
import { announceMascotAction } from '../lib/mascotEvents';
import {
  addBundleLineSafely,
  normalizePromoCode,
  validatePromoCode,
  type PromoValidationResult,
} from '../lib/promotions';
import { useStorefrontConfig } from '../lib/storefrontConfig';

const MAX_COMPARE = 3;

export type CompareToggleResult = 'added' | 'removed' | 'limited';
export type BundleAddStatus = 'added' | 'duplicate' | 'expired' | 'disabled';

interface StoreValue {
  cart: CartLine[];
  bundleCart: CartBundleLine[];
  cartCount: number;
  cartItemsSubtotal: number;
  bundleSubtotal: number;
  cartSubtotal: number;
  promoCode: string;
  promoResult: PromoValidationResult;
  discountAmount: number;
  cartFinalSubtotal: number;
  addToCart: (productId: string, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  addBundleToCart: () => BundleAddStatus;
  removeBundleFromCart: (bundleId: string) => void;
  hasBundle: (bundleId: string) => boolean;
  applyPromoCode: (rawCode: string) => PromoValidationResult;
  clearPromoCode: () => void;
  clearCart: () => void;
  wishlist: WishlistEntry[];
  wishlistCount: number;
  toggleWishlist: (type: WishlistType, id: string) => void;
  isWishlisted: (type: WishlistType, id: string) => boolean;
  compare: string[];
  toggleCompare: (birdId: string) => CompareToggleResult;
  isComparing: (birdId: string) => boolean;
  clearCompare: () => void;
  compareOpen: boolean;
  openCompare: () => void;
  closeCompare: () => void;
  cartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  searchOpen: boolean;
  openSearch: () => void;
  closeSearch: () => void;
  menuOpen: boolean;
  openMenu: () => void;
  closeMenu: () => void;
  toast: string | null;
  notify: (message: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

function readList<T>(key: string): T[] {
  const parsed = driver.read<T[]>(key, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const storefrontConfig = useStorefrontConfig();

  const [cart, setCart] = useState<CartLine[]>(() => readList<CartLine>(STORAGE_KEYS.cart));
  const [bundleCart, setBundleCart] = useState<CartBundleLine[]>(() =>
    readList<CartBundleLine>(STORAGE_KEYS.bundleCart),
  );
  const [promoCode, setPromoCode] = useState<string>(() =>
    normalizePromoCode(driver.read<string>(STORAGE_KEYS.promoCode, '')),
  );
  const [wishlist, setWishlist] = useState<WishlistEntry[]>(() =>
    readList<WishlistEntry>(STORAGE_KEYS.wishlist),
  );
  const [compare, setCompare] = useState<string[]>(() => readList<string>(STORAGE_KEYS.compare));
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    driver.write(STORAGE_KEYS.cart, cart);
  }, [cart]);

  useEffect(() => {
    driver.write(STORAGE_KEYS.bundleCart, bundleCart);
  }, [bundleCart]);

  useEffect(() => {
    driver.write(STORAGE_KEYS.promoCode, promoCode);
  }, [promoCode]);

  useEffect(() => {
    driver.write(STORAGE_KEYS.wishlist, wishlist);
  }, [wishlist]);

  useEffect(() => {
    driver.write(STORAGE_KEYS.compare, compare);
  }, [compare]);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    const locked = cartOpen || searchOpen || menuOpen || compareOpen;
    document.body.style.overflow = locked ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [cartOpen, searchOpen, menuOpen, compareOpen]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const addToCart = useCallback((productId: string, quantity = 1) => {
    setCart((prev) => {
      const existing = prev.find((line) => line.productId === productId);
      if (existing) {
        return prev.map((line) =>
          line.productId === productId
            ? { ...line, quantity: Math.min(line.quantity + quantity, 20) }
            : line,
        );
      }
      return [...prev, { productId, quantity }];
    });
    announceMascotAction('cart-add');
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    setCart((prev) =>
      quantity <= 0
        ? prev.filter((line) => line.productId !== productId)
        : prev.map((line) => (line.productId === productId ? { ...line, quantity } : line)),
    );
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((line) => line.productId !== productId));
  }, []);

  const addBundleToCart = useCallback((): BundleAddStatus => {
    const result = addBundleLineSafely(bundleCart, storefrontConfig.royalBundle);
    if (result.status === 'added') {
      setBundleCart(result.next);
      announceMascotAction('cart-add');
    }
    return result.status;
  }, [bundleCart, storefrontConfig.royalBundle]);

  const removeBundleFromCart = useCallback((bundleId: string) => {
    setBundleCart((prev) => prev.filter((line) => line.bundleId !== bundleId));
  }, []);

  const hasBundle = useCallback(
    (bundleId: string) => bundleCart.some((line) => line.bundleId === bundleId),
    [bundleCart],
  );

  const clearCart = useCallback(() => {
    setCart([]);
    setBundleCart([]);
    setPromoCode('');
  }, []);

  const { cartCount, cartItemsSubtotal, bundleSubtotal, cartSubtotal } = useMemo(() => {
    let count = 0;
    let itemsSubtotal = 0;
    for (const line of cart) {
      const product = products.find((item) => item.id === line.productId);
      if (!product) continue;
      count += line.quantity;
      itemsSubtotal += product.price * line.quantity;
    }

    let bundlesTotal = 0;
    for (const line of bundleCart) {
      if (line.bundleId === storefrontConfig.royalBundle.id) {
        count += line.quantity;
        bundlesTotal += storefrontConfig.royalBundle.price * line.quantity;
      }
    }

    return {
      cartCount: count,
      cartItemsSubtotal: itemsSubtotal,
      bundleSubtotal: bundlesTotal,
      cartSubtotal: itemsSubtotal + bundlesTotal,
    };
  }, [cart, bundleCart, storefrontConfig.royalBundle]);

  const promoResult = useMemo(
    () => validatePromoCode(promoCode, storefrontConfig.promoCodes, cartSubtotal),
    [promoCode, storefrontConfig.promoCodes, cartSubtotal],
  );

  const discountAmount = promoResult.valid ? promoResult.discount : 0;
  const cartFinalSubtotal = Math.max(0, cartSubtotal - discountAmount);

  const applyPromoCode = useCallback(
    (rawCode: string): PromoValidationResult => {
      const clean = normalizePromoCode(rawCode);
      const evaluation = validatePromoCode(clean, storefrontConfig.promoCodes, cartSubtotal);
      if (evaluation.valid) {
        setPromoCode(clean);
      } else if (!clean) {
        setPromoCode('');
      }
      return evaluation;
    },
    [storefrontConfig.promoCodes, cartSubtotal],
  );

  const clearPromoCode = useCallback(() => {
    setPromoCode('');
  }, []);

  const toggleWishlist = useCallback((type: WishlistType, id: string) => {
    setWishlist((prev) => {
      const exists = prev.some((entry) => entry.type === type && entry.id === id);
      return exists
        ? prev.filter((entry) => !(entry.type === type && entry.id === id))
        : [...prev, { type, id }];
    });
  }, []);

  const isWishlisted = useCallback(
    (type: WishlistType, id: string) => wishlist.some((entry) => entry.type === type && entry.id === id),
    [wishlist],
  );

  const toggleCompare = useCallback(
    (birdId: string): CompareToggleResult => {
      if (compare.includes(birdId)) {
        setCompare((prev) => prev.filter((id) => id !== birdId));
        return 'removed';
      }
      if (compare.length >= MAX_COMPARE) return 'limited';
      setCompare((prev) => [...prev, birdId]);
      return 'added';
    },
    [compare],
  );

  const isComparing = useCallback((birdId: string) => compare.includes(birdId), [compare]);
  const clearCompare = useCallback(() => setCompare([]), []);

  const value = useMemo<StoreValue>(
    () => ({
      cart,
      bundleCart,
      cartCount,
      cartItemsSubtotal,
      bundleSubtotal,
      cartSubtotal,
      promoCode,
      promoResult,
      discountAmount,
      cartFinalSubtotal,
      addToCart,
      setQuantity,
      removeFromCart,
      addBundleToCart,
      removeBundleFromCart,
      hasBundle,
      applyPromoCode,
      clearPromoCode,
      clearCart,
      wishlist,
      wishlistCount: wishlist.length,
      toggleWishlist,
      isWishlisted,
      compare,
      toggleCompare,
      isComparing,
      clearCompare,
      compareOpen,
      openCompare: () => setCompareOpen(true),
      closeCompare: () => setCompareOpen(false),
      cartOpen,
      openCart: () => setCartOpen(true),
      closeCart: () => setCartOpen(false),
      searchOpen,
      openSearch: () => setSearchOpen(true),
      closeSearch: () => setSearchOpen(false),
      menuOpen,
      openMenu: () => setMenuOpen(true),
      closeMenu: () => setMenuOpen(false),
      toast,
      notify,
    }),
    [
      cart,
      bundleCart,
      cartCount,
      cartItemsSubtotal,
      bundleSubtotal,
      cartSubtotal,
      promoCode,
      promoResult,
      discountAmount,
      cartFinalSubtotal,
      addToCart,
      setQuantity,
      removeFromCart,
      addBundleToCart,
      removeBundleFromCart,
      hasBundle,
      applyPromoCode,
      clearPromoCode,
      clearCart,
      wishlist,
      toggleWishlist,
      isWishlisted,
      compare,
      toggleCompare,
      isComparing,
      clearCompare,
      compareOpen,
      cartOpen,
      searchOpen,
      menuOpen,
      toast,
      notify,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
