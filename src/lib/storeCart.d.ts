import type { CartBundleLine, CartLine, Product, WishlistEntry, WishlistType } from '../types';

export function applyAddToCart(
  cart: CartLine[],
  product: Pick<Product, 'id' | 'stock'> | undefined,
  quantity?: number,
): { cart: CartLine[]; added: boolean };

export function applyToggleWishlist(
  wishlist: WishlistEntry[],
  type: WishlistType,
  id: string,
): { wishlist: WishlistEntry[]; saved: boolean };

export function calculateCartSummary(
  cart: CartLine[],
  bundleCart: CartBundleLine[],
  catalogProducts: Product[],
  royalBundle?: { id: string; price: number } | null,
  priceOf?: (product: Product) => number,
): {
  cartCount: number;
  cartItemsSubtotal: number;
  bundleSubtotal: number;
  cartSubtotal: number;
};
