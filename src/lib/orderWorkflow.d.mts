import type { BirdSize, CartLine, FulfilmentMethod, OrderStatus, PaymentStatus } from '../types';

export type OrderStatusName = OrderStatus;
export type PaymentStatusName = PaymentStatus;
export type FulfilmentName = FulfilmentMethod;

export const ORDER_STATUSES: OrderStatusName[];
export const ORDER_FLOW: Record<OrderStatusName, OrderStatusName[]>;
export const PAYMENT_STATUSES: PaymentStatusName[];
export const FULFILMENT_METHODS: FulfilmentName[];

export function isOrderStatus(value: unknown): value is OrderStatusName;
export function isPaymentStatus(value: unknown): value is PaymentStatusName;
export function isFulfilment(value: unknown): value is FulfilmentName;
export function nextStatuses(from: OrderStatusName): OrderStatusName[];
export function canTransition(from: OrderStatusName, to: OrderStatusName): boolean;

export const ORDER_PREFIX: 'PN';
export const MAX_REFERENCE_ATTEMPTS: 3;

export interface ParsedOrderReference {
  prefix: string;
  year: number;
  number: number;
}

export function parseOrderReference(value: string): ParsedOrderReference | null;
export function highestReferenceNumber(references: string[]): number;
export function nextOrderReference(references?: string[], year?: number): string;

export function nextReferenceAttempt(
  draft: { id: string; reference: string } | null | undefined,
  referencesInUse?: string[],
  options?: {
    attemptsMade?: number;
    maxAttempts?: number;
    year?: number;
    renumberedFrom?: string;
  },
): { id: string; reference: string; attemptsMade: number; renumberedFrom: string } | null;

export function lineKey(line: Pick<CartLine, 'productId' | 'options'>): string;

export interface QuotePriceLine {
  productId: string;
  variantId?: string | null;
  options?: Record<string, unknown>;
  unitPrice: number;
}

export function quoteLineUnitPrice(
  lines: QuotePriceLine[] | null | undefined,
  line: { productId?: string; variantId?: string; options?: Record<string, unknown> | { size?: BirdSize } },
): number | undefined;
export function databaseOrderLines(lines: CartLine[]): Array<Record<string, unknown>>;
export function databaseBundleLines(
  bundleLines: Array<{ bundleId: string; quantity: number }>,
): Array<{ bundleId: string; quantity: number }>;
export function availableOptions(product: { sizes?: BirdSize[] } | undefined): { size?: BirdSize[] };
export function sanitizeOptions(
  product: { sizes?: BirdSize[] } | undefined,
  options: { size?: BirdSize } | undefined,
): { size?: BirdSize };
export function optionsValid(
  product: { sizes?: BirdSize[] } | undefined,
  options: { size?: BirdSize } | undefined,
): boolean;
export function withLineIdentity(line: CartLine): CartLine;
export function addLineToCart(
  cart: CartLine[],
  product: { id: string; stock: number; sizes?: BirdSize[] } | undefined,
  quantity?: number,
  options?: { size?: BirdSize },
): { cart: CartLine[]; added: boolean };
export function setLineQuantity(cart: CartLine[], key: string, quantity: number): CartLine[];
export function removeLine(cart: CartLine[], key: string): CartLine[];
export function firstLineForProduct(cart: CartLine[], productId: string): CartLine | undefined;

export function normalisePhone(phone: string): string;
export function isValidSaudiPhone(phone: string): boolean;
export function isPastDate(value: string, today?: Date): boolean;

export interface CheckoutInput {
  fulfilment?: FulfilmentMethod;
  name?: string;
  phone?: string;
  zoneId?: string;
  city?: string;
  area?: string;
  address?: string;
  pickupDate?: string;
  today?: Date;
}

export function validateCheckout(input?: CheckoutInput): {
  ok: boolean;
  fulfilment: FulfilmentMethod;
  errors: Partial<Record<'name' | 'phone' | 'zoneId' | 'city' | 'area' | 'address' | 'pickupDate', string>>;
};

export function resolveDeliveryFee(input: {
  fulfilment: FulfilmentMethod;
  zone?: { fee: number; freeOver: number; active?: boolean } | null;
  subtotal: number;
}): number | null;

export function orderTotal(input: { subtotal: number; discount?: number; deliveryFee?: number }): number;
export function paymentStatusOf(order: { paymentStatus?: PaymentStatus } | undefined): PaymentStatus;

export function orderStatusPatch(
  order: { status?: OrderStatus; events?: Array<{ status: OrderStatus; at: string; by?: string }> },
  status: OrderStatus,
  meta?: { at?: string; by?: string },
): { status: OrderStatus; events: Array<{ status: OrderStatus; at: string; by?: string }>; confirmedAt?: string; confirmedBy?: string } | null;

export function paymentPatch(
  order: { paymentStatus?: PaymentStatus },
  status: PaymentStatus,
  meta?: { at?: string; by?: string },
): { paymentStatus: PaymentStatus; paidAt?: string; paidBy?: string } | null;

export interface OrderMessageLine {
  name: string;
  quantity: number;
  unitPrice: number;
  options?: { size?: BirdSize };
}

export interface OrderMessageInput {
  reference: string;
  customer: { name: string; phone: string };
  fulfilment: FulfilmentMethod;
  delivery?: { city?: string; area?: string; address?: string };
  pickup?: { showroom?: string; date?: string; time?: string };
  lines: OrderMessageLine[];
  bundles?: Array<{ name: string; quantity?: number; price: number }>;
  subtotal: number;
  discount?: number;
  promoCode?: string;
  deliveryFee?: number;
  total: number;
  notes?: string;
}

export function buildOrderMessage(
  order: OrderMessageInput,
  lang?: 'en' | 'ar',
  money?: (value: number) => string,
): string;

export function totalsAreConsistent(order: {
  subtotal?: number;
  discountAmount?: number;
  deliveryFee?: number;
  total?: number;
}): boolean;
