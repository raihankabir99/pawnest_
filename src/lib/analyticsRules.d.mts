export interface AnalyticsOrderLine {
  productId?: string;
  quantity?: number;
}

export interface AnalyticsOrder {
  reference?: string;
  status?: string;
  paymentStatus?: string;
  subtotal?: number;
  discountAmount?: number;
  deliveryFee?: number;
  total?: number;
  createdAt?: string;
  lines?: AnalyticsOrderLine[];
}

export interface RevenueSummary {
  orderCount: number;
  paidCount: number;
  unpaidCount: number;
  revenue: number;
  averagePaid: number;
}

export interface TrendRow {
  date: string;
  revenue: number;
  paidOrders: number;
  orders: number;
}

export interface PopularProduct {
  productId: string;
  quantity: number;
}

export interface OperationalSummary {
  pendingOrders: number;
  unconfirmedDrafts: number;
  newInquiries: number;
  pendingReviews: number;
}

export interface LowStockRow {
  id: string;
  name: { en: string; ar?: string };
  stock: number;
  outOfStock: boolean;
}

export function isVerifiedPaid(order: AnalyticsOrder | null | undefined): boolean;
export function revenueSummary(orders: AnalyticsOrder[] | null | undefined): RevenueSummary;
export function salesTrend(
  orders: AnalyticsOrder[] | null | undefined,
  days?: number,
  now?: Date,
): TrendRow[];
export function popularProducts(
  orders: AnalyticsOrder[] | null | undefined,
  limit?: number,
): PopularProduct[];
export function operationalSummary(
  orders: AnalyticsOrder[] | null | undefined,
  inquiries: Array<{ status?: string }> | null | undefined,
  reviews: Array<{ status?: string }> | null | undefined,
): OperationalSummary;
export function lowStockProducts(
  products: Array<{ id: string; name: unknown; stock?: number }> | null | undefined,
  threshold?: number,
): LowStockRow[];
