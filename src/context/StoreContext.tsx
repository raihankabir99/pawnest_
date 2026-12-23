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
import type { CartBundleLine, CartLine, CartLineOptions, WishlistEntry, WishlistType } from '../types';
import { useCatalog } from '../lib/catalog';
import { STORAGE_KEYS, driver } from '../lib/persistence';
import { announceMascotAction } from '../lib/mascotEvents';
import { addBundleLineSafely, normalizePromoCode } from '../lib/promotions';
import { evaluatePromo, type PromoEvaluation, type PromoLine } from '../lib/promoRules.mjs';
import { findPromoRule, usePromoRules } from '../lib/promoCodes';
import { priceFor, useProductDiscounts } from '../lib/productDiscounts';
import type { PromoRule } from '../types';

/** A promo answer with the rule it came from, for the cart's copy. */
export type PromoResult = PromoEvaluation & { promo: PromoRule | null };
import { applyToggleWishlist, calculateCartSummary } from '../lib/storeCart.mjs';
import {
  addLineToCart,
  firstLineForProduct,
  lineKey,
  removeLine as removeLineFromCart,
  setLineQuantity as setCartLineQuantity,
  withLineIdentity,
} from '../lib/orderWorkflow.mjs';
import { useStorefrontConfig } from '../lib/storefrontConfig';

const MAX_COMPARE = 3;

export type CompareToggleResult = 'added' | 'removed' | 'limited';
export type BundleAddStatus = 'added' | 'duplicate' | 'expired' | 'disabled' | 'hidden';

interface StoreValue {
  cart: CartLine[];
  bundleCart: CartBundleLine[];
  cartCount: number;
  cartItemsSubtotal: number;
  bundleSubtotal: number;
  cartSubtotal: number;
  promoCode: string;
  promoResult: PromoResult;
  discountAmount: number;
  /** The part of the bag a promo code may discount. Bundles are excluded. */
  promoEligibleSubtotal: number;
  cartFinalSubtotal: number;
  addToCart: (productId: string, quantity?: number, options?: CartLineOptions) => void;
  /** Legacy id-based update: acts on the first line of that product. */
  setQuantity: (productId: string, quantity: number) => void;
  /** Legacy id-based removal: acts on the first line of that product. */
  removeFromCart: (productId: string) => void;
  /** Variant-aware update and removal, keyed by `lineKey(line)`. */
  setLineQuantity: (key: string, quantity: number) => void;
  removeCartLine: (key: string) => void;
  addBundleToCart: () => BundleAddStatus;
  removeBundleFromCart: (bundleId: string) => void;
  hasBundle: (bundleId: string) => boolean;
  applyPromoCode: (rawCode: string) => PromoResult;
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
  const { products } = useCatalog();
  const storefrontConfig = useStorefrontConfig();
  const promoRules = usePromoRules();
  const productDiscounts = useProductDiscounts();

  const [cart, setCart] = useState<CartLine[]>(() =>
    readList<CartLine>(STORAGE_KEYS.cart).map(withLineIdentity),
  );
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

  const addToCart = useCallback(
    (productId: string, quantity = 1, options?: CartLineOptions) => {
      const product = products.find((item) => item.id === productId);
      if (!product) return;
      const result = addLineToCart(cart, product, quantity, options);
      if (!result.added) return;
      setCart(result.cart);
      announceMascotAction('cart-add');
    },
    [cart, products],
  );

  const setQuantity = useCallback((productId: string, quantity: number) => {
    setCart((prev) => {
      const line = firstLineForProduct(prev, productId);
      if (!line) return prev;
      return setCartLineQuantity(prev, lineKey(line), quantity);
    });
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => {
      const line = firstLineForProduct(prev, productId);
      if (!line) return prev;
      return removeLineFromCart(prev, lineKey(line));
    });
  }, []);

  const setLineQuantity = useCallback((key: string, quantity: number) => {
    setCart((prev) => setCartLineQuantity(prev, key, quantity));
  }, []);

  const removeCartLine = useCallback((key: string) => {
    setCart((prev) => removeLineFromCart(prev, key));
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

  /** Today's selling price for one product, which honours a live discount. */
  const priceOf = useCallback(
    (product: { id: string; price: number }) => priceFor(product, productDiscounts).finalPrice,
    [productDiscounts],
  );

  const { cartCount, cartItemsSubtotal, bundleSubtotal, cartSubtotal } = useMemo(
    () => calculateCartSummary(cart, bundleCart, products, storefrontConfig.royalBundle, priceOf),
    [cart, bundleCart, products, storefrontConfig.royalBundle, priceOf],
  );

  /** Cart lines as the promo rules see them: price, category, bundle flag. */
  const promoLines = useMemo<PromoLine[]>(() => {
    const lines: PromoLine[] = cart.flatMap((line) => {
      const product = products.find((item) => item.id === line.productId);
      if (!product) return [];
      const price = priceFor(product, productDiscounts);
      return [
        {
          productId: product.id,
          quantity: line.quantity,
          unitPrice: price.finalPrice,
          regularPrice: price.regularPrice,
          category: product.category,
        },
      ];
    });
    for (const bundleLine of bundleCart) {
      if (bundleLine.bundleId !== storefrontConfig.royalBundle.id) continue;
      lines.push({
        productId: storefrontConfig.royalBundle.id,
        quantity: bundleLine.quantity,
        unitPrice: storefrontConfig.royalBundle.price,
        regularPrice: storefrontConfig.royalBundle.compareAt,
        isBundle: true,
      });
    }
    return lines;
  }, [cart, bundleCart, products, productDiscounts, storefrontConfig.royalBundle]);

  const promoResult = useMemo<PromoResult>(() => {
    const promo = promoCode ? (findPromoRule(promoRules, promoCode) ?? null) : null;
    return { ...evaluatePromo({ promo, lines: promoLines }), promo };
  }, [promoCode, promoRules, promoLines]);

  const discountAmount = promoResult.valid ? promoResult.discount : 0;
  const promoEligibleSubtotal = promoResult.eligibleSubtotal;
  const cartFinalSubtotal = Math.max(0, cartSubtotal - discountAmount);

  const applyPromoCode = useCallback(
    (rawCode: string): PromoResult => {
      const clean = normalizePromoCode(rawCode);
      const promo = clean ? (findPromoRule(promoRules, clean) ?? null) : null;
      const evaluation: PromoResult = { ...evaluatePromo({ promo, lines: promoLines }), promo };
      if (evaluation.valid) {
        setPromoCode(clean);
      } else if (!clean) {
        setPromoCode('');
      }
      return evaluation;
    },
    [promoRules, promoLines],
  );

  const clearPromoCode = useCallback(() => {
    setPromoCode('');
  }, []);

  const toggleWishlist = useCallback((type: WishlistType, id: string) => {
    setWishlist((prev) => applyToggleWishlist(prev, type, id).wishlist);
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
      promoEligibleSubtotal,
      cartFinalSubtotal,
      addToCart,
      setQuantity,
      removeFromCart,
      setLineQuantity,
      removeCartLine,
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
      promoEligibleSubtotal,
      cartFinalSubtotal,
      addToCart,
      setQuantity,
      removeFromCart,
      setLineQuantity,
      removeCartLine,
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
