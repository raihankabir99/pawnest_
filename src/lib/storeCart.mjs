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

export function calculateCartSummary(cart, bundleCart, catalogProducts, royalBundle) {
  let count = 0;
  let itemsSubtotal = 0;
  for (const line of cart) {
    const product = catalogProducts.find((item) => item.id === line.productId);
    if (!product) continue;
    count += line.quantity;
    itemsSubtotal += product.price * line.quantity;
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
