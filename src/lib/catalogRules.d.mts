export const ALLOWED_IMAGE_TYPES: readonly string[];
export const IMAGE_EXTENSIONS: Readonly<Record<string, string>>;
export const MAX_IMAGE_BYTES: number;

export function validateImageFile(file: { type?: string; size?: number } | null | undefined):
  | { ok: true; type: string; size: number }
  | { ok: false; error: string };

export function imageExtension(type: string | null | undefined): string;
export function slugifyProductId(value: string | null | undefined): string;
export function isValidProductId(value: string | null | undefined): boolean;
export function isValidSku(value: string | null | undefined): boolean;
export function normaliseProductBrand(value: string | null | undefined): string | null;
export function uniqueGalleryItems<T extends { image?: string }>(items: T[] | null | undefined): T[];
export function sortImageRows<T extends { is_primary?: unknown; sort_order?: unknown; created_at?: unknown }>(
  rows: T[] | null | undefined,
): T[];
export function orderSizes(values: unknown[] | null | undefined): string[];
