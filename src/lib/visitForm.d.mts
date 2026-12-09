import type { Inquiry, Lang } from '../types';
import type { ShowroomSlot } from './showroom';

export interface VisitFormFieldValues {
  fullName: string;
  phone: string;
  email: string;
  city: string;
  preferredDate: string;
  visitType: string;
  message: string;
}

export function localDateYmd(date?: Date): string;

export function isValidSaudiMobile(phone: string): boolean;

export function validateVisitFormValues(
  values: VisitFormFieldValues,
  options: {
    variant: 'bird' | 'visit';
    selectedSlot: ShowroomSlot | null;
    isSlotAvailable: (at: Date, now?: Date) => boolean;
    now?: Date;
    t: (path: string, vars?: Record<string, string | number>) => string;
  },
): Partial<Record<keyof VisitFormFieldValues, string>>;

export function buildVisitSummaryText(options: {
  inquiry: Pick<
    Inquiry,
    'reference' | 'fullName' | 'phone' | 'email' | 'city' | 'preferredDate' | 'message'
  >;
  lang?: Lang;
  visitTypeLabel?: string;
  slotLabel?: string | null;
  referenceName?: string;
}): string;

export function formatLocalizedSlotLabel(slot: ShowroomSlot, lang?: Lang): string;
