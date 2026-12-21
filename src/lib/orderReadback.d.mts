import type { CartBundleLine, CartLine, StoredOrder } from '../types';

export interface ParsedOrderItems {
  lines: CartLine[];
  bundleLines: CartBundleLine[];
  promoCode?: string;
  discountAmount?: number;
  promoPercent?: number;
  eligibleSubtotal?: number;
  priceSnapshot?: StoredOrder['priceSnapshot'];
  deliveryFee: number;
  total: number;
  zoneId: string;
  zoneName: string;
}

export function lineFromStoredItem(item: unknown): CartLine | null;
export function parseOrderItems(items: unknown): ParsedOrderItems;
export function orderRecordFromRow(row: Record<string, unknown>): StoredOrder;
export function mergeOrderRecords(localOrders: StoredOrder[], remoteOrders: StoredOrder[]): StoredOrder[];
export function authoritativeOrderFromRow(
  localOrder: StoredOrder | Partial<StoredOrder>, 
  row: Record<string, unknown>,
): StoredOrder;
