/**
 * Pure homepage product selection helpers (no DOM, React, or Supabase access).
 * Reduces duplicate product cards across homepage sections while never
 * inventing products, dates, prices, or stock.
 */
import { featuredCatalogueItems, latestCatalogueItems } from './liveCatalogue.mjs';

/**
 * Picks up to `limit` featured non-bird products, preferring unique primary images.
 */
export function selectFeaturedProducts(products, limit = 4) {
  const pool = featuredCatalogueItems(products).filter((product) => product?.productType !== 'bird');
  const picked = [];
  const seenImages = new Set();

  for (const item of pool) {
    const primaryImage = item?.images?.[0];
    if (primaryImage && !seenImages.has(primaryImage)) {
      seenImages.add(primaryImage);
      picked.push(item);
      if (picked.length === limit) return picked;
    }
  }

  for (const item of pool) {
    if (!picked.some((existing) => existing.id === item.id)) {
      picked.push(item);
      if (picked.length === limit) break;
    }
  }

  return picked;
}

/**
 * Builds the set of product IDs already highlighted by Featured and Latest sections
 * so downstream spotlight sections avoid repeating the same items when alternatives exist.
 */
export function collectHighlightedProductIds(products, featuredLimit = 4, latestLimit = 4) {
  const ids = new Set();
  for (const item of selectFeaturedProducts(products, featuredLimit)) {
    if (item?.id) ids.add(String(item.id));
  }
  for (const item of latestCatalogueItems(products, latestLimit)) {
    if (item?.id) ids.add(String(item.id));
  }
  return ids;
}

/**
 * Selects up to `limit` items from `products` matching `category`, prioritizing
 * items not already in `excludeIds` and only reusing excluded items if needed to
 * avoid empty slots.
 */
export function selectDistinctCategoryProducts(products, category, excludeIds = new Set(), limit = 3) {
  const matching = (Array.isArray(products) ? products : []).filter(
    (product) => product && product.category === category && product.productType !== 'bird',
  );
  const fresh = matching.filter((product) => !excludeIds.has(String(product.id ?? '')));
  const fallback = matching.filter((product) => excludeIds.has(String(product.id ?? '')));
  return [...fresh, ...fallback].slice(0, limit);
}

/**
 * Filters a list of bird records strictly to birds (never tortoises or aquarium fish).
 */
export function selectBirdShowcase(birds, limit = 3) {
  return (Array.isArray(birds) ? birds : [])
    .filter((bird) => bird && bird.featured && bird.family)
    .slice(0, limit);
}

/**
 * Filters reviews to genuine, explicitly approved visitor reviews only.
 * Returns an empty array when none exist so the UI hides the section gracefully.
 */
export function selectApprovedVisitorReviews(reviews, limit = 3) {
  const approved = (Array.isArray(reviews) ? reviews : []).filter(
    (review) => review && review.status === 'approved',
  );
  return {
    items: approved.slice(0, limit),
    totalCount: approved.length,
    averageRating: approved.length
      ? Number((approved.reduce((sum, item) => sum + Number(item.rating || 0), 0) / approved.length).toFixed(1))
      : null,
  };
}
