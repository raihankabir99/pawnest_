import type { Bilingual } from '../types';

export type LegalSlug = 'privacy' | 'terms' | 'shipping-delivery' | 'returns-refunds' | 'complaints';
export type LegalStatus = 'draft' | 'published';

export interface LegalPolicyRecord {
  id: string;
  slug: LegalSlug;
  title: { en: string; ar: string };
  content: { en: string; ar: string };
  status: LegalStatus;
  publishedVersion: number;
  publishedAt: string | null;
  updatedAt: string;
  updatedByLabel: string;
}

export interface LegalPolicyRevision {
  id: string;
  policyId: string;
  slug: LegalSlug;
  version: number;
  title: { en: string; ar: string };
  content: { en: string; ar: string };
  action: 'published' | 'restored';
  actorLabel: string;
  createdAt: string;
}

export type MarkdownBlock =
  | { type: 'h2' | 'h3' | 'p'; text: string }
  | { type: 'ul'; items: string[] };

export const LEGAL_SLUGS: readonly LegalSlug[];
export const LEGAL_ROUTES: Readonly<Record<LegalSlug, string>>;
export const LEGAL_LABELS: Readonly<Record<LegalSlug, Required<Bilingual>>>;
export const PLACEHOLDER_RE: RegExp;

export function canManageLegalPolicies(role: unknown): boolean;
export function detectPlaceholders(text: string): string[];
export function missingClientFields(policy: Partial<LegalPolicyRecord> | null | undefined): {
  missingFields: string[];
  placeholders: string[];
};
export function validateForPublish(policy: Partial<LegalPolicyRecord> | null | undefined): {
  ok: boolean;
  errors: string[];
  missingFields: string[];
  placeholders: string[];
};
export function isPubliclyVisible(policy: Partial<LegalPolicyRecord> | null | undefined): boolean;
export function isLegalSlug(value: unknown): value is LegalSlug;
export function createRevisionSnapshot(
  policy: LegalPolicyRecord,
  existingRevisions: LegalPolicyRevision[],
  meta: { action: 'published' | 'restored'; actorLabel?: string; now?: string; id?: string },
): LegalPolicyRevision;
export function applyRestoreRevision(
  policy: LegalPolicyRecord,
  revision: LegalPolicyRevision,
  existingRevisions: LegalPolicyRevision[],
  meta?: { actorLabel?: string; now?: string; id?: string },
):
  | { ok: true; policy: LegalPolicyRecord; revision: LegalPolicyRevision }
  | { ok: false; error: string; details?: ReturnType<typeof validateForPublish> };
export function parseSafeMarkdownBlocks(text: string): MarkdownBlock[];
export function buildDemoLegalPolicies(): LegalPolicyRecord[];
