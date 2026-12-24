import type { Bird, CategoryId, Product } from '../types';

export function selectFeaturedProducts(products: Product[], limit?: number): Product[];
export function collectHighlightedProductIds(
  products: Product[],
  featuredLimit?: number,
  latestLimit?: number,
): Set<string>;
export function selectDistinctCategoryProducts(
  products: Product[],
  category: CategoryId,
  excludeIds?: Set<string>,
  limit?: number,
): Product[];
export function selectBirdShowcase(birds: Bird[], limit?: number): Bird[];
export function selectApprovedVisitorReviews<T extends { status?: string; rating: number }>(
  reviews: T[],
  limit?: number,
): {
  items: T[];
  totalCount: number;
  averageRating: number | null;
};
