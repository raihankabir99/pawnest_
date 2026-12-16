export interface BackupCollections {
  orders: unknown[];
  products: unknown[];
  customers: unknown[];
  inventory: unknown[];
  reviews: unknown[];
  inquiries: unknown[];
  articles: unknown[];
  faqs: unknown[];
  [key: string]: unknown[];
}

export interface BackupDocument {
  kind: string;
  version: number;
  createdAt: string;
  collections: BackupCollections;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  counts: Record<string, number>;
}

export interface CollectionPreview {
  adds: number;
  duplicates: number;
  conflicts: number;
  conflictKeys: string[];
}

export interface RestorePreview {
  collections: Record<string, CollectionPreview>;
  adds: number;
  duplicates: number;
  conflicts: number;
}

export interface CustomerRecord {
  id: string;
  phone: string;
  name: string;
  city: string;
  orders: number;
  spent: number;
  lastOrderAt: string;
}

export interface InventoryRecord {
  id: string;
  productId: string;
  sku: string;
  name: { en: string; ar?: string };
  stock: number;
  updatedAt: string;
}

export function recordKey(collection: string, record: unknown): string;
export function buildBackup(input: Record<string, unknown>, now?: Date): BackupDocument;
export function validateBackup(input: unknown): ValidationResult;
export function previewRestore(backup: BackupDocument | null | undefined, current: Record<string, unknown>): RestorePreview;
export function mergeRestore(
  backup: BackupDocument | null | undefined,
  current: Record<string, unknown>,
  strategy?: 'skip' | 'prefer-backup',
): Record<string, unknown[]>;
export function customersFromOrders(orders: unknown[] | null | undefined): CustomerRecord[];
export function inventoryFromProducts(products: unknown[] | null | undefined): InventoryRecord[];

export const BACKUP_VERSION: number;
export const BACKUP_KIND: string;
export const COLLECTIONS: string[];
