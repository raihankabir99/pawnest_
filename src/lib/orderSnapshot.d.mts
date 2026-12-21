import type { OrderMessageInput } from './orderWorkflow.mjs';

export interface CommercialSnapshot {
  lines: Array<{
    productId: string;
    variantId?: string;
    options: Record<string, string>;
    quantity: number;
  }>;
  bundles: Array<{ bundleId: string; quantity: number }>;
  promoCode: string | null;
  fulfilment: 'delivery' | 'pickup';
  zoneId: string;
}

export function commercialSnapshot(order: unknown): CommercialSnapshot;
export function commercialSnapshotHash(order: unknown): string;
export function snapshotsMatch(left: unknown, right: unknown): boolean;
export function authoritativeMismatch(
  quoted: {
    subtotal?: number;
    discount?: number;
    deliveryFee?: number;
    total?: number;
    promoCode?: string | null;
  } | null | undefined,
  authoritative: unknown,
): string | null;
export function messageInputFromAuthoritativeOrder(
  order: unknown,
  options?: { lang?: 'en' | 'ar' },
): OrderMessageInput;
