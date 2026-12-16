export function applyAddToCart(cart, product, quantity = 1) {
  if (!product || typeof product.stock !== 'number' || product.stock <= 0) {
    return { cart, added: false };
  }
  const safeQty = Math.max(1, Math.floor(Number.isFinite(quantity) ? quantity : 1));
  const maxAllowed = Math.min(product.stock, 20);
  const existing = cart.find((line) => line.productId === product.id);
  if (existing) {
    const nextQuantity = Math.min(existing.quantity + safeQty, maxAllowed);
    if (nextQuantity === existing.quantity) {
      return { cart, added: false };
    }
    return {
      cart: cart.map((line) =>
        line.productId === product.id ? { ...line, quantity: nextQuantity } : line,
      ),
      added: true,
    };
  }
  return {
    cart: [...cart, { productId: product.id, quantity: Math.min(safeQty, maxAllowed) }],
    added: true,
  };
}

export function applyToggleWishlist(wishlist, type, id) {
  const exists = wishlist.some((entry) => entry.type === type && entry.id === id);
  const next = exists
    ? wishlist.filter((entry) => !(entry.type === type && entry.id === id))
    : [...wishlist, { type, id }];
  return {
    wishlist: next,
    saved: !exists,
  };
}

/**
 * Totals for the bag. `priceOf` supplies today's selling price, which may be
 * below the catalogue price while a product discount is live.
 */
export function calculateCartSummary(cart, bundleCart, catalogProducts, royalBundle, priceOf) {
  const unitPrice = (product) =>
    typeof priceOf === 'function' ? Math.max(0, Number(priceOf(product)) || 0) : product.price;
  let count = 0;
  let itemsSubtotal = 0;
  for (const line of cart) {
    const product = catalogProducts.find((item) => item.id === line.productId);
    if (!product) continue;
    count += line.quantity;
    itemsSubtotal += unitPrice(product) * line.quantity;
  }

  let bundlesTotal = 0;
  for (const line of bundleCart) {
    if (royalBundle && line.bundleId === royalBundle.id) {
      count += line.quantity;
      bundlesTotal += royalBundle.price * line.quantity;
    }
  }

  return {
    cartCount: count,
    cartItemsSubtotal: itemsSubtotal,
    bundleSubtotal: bundlesTotal,
    cartSubtotal: itemsSubtotal + bundlesTotal,
  };
}
