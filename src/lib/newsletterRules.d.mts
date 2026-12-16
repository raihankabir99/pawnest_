export interface NewsletterPopupSettings {
  popupEnabled: boolean;
  delaySeconds: number;
  frequencyDays: number;
}

export interface SubscriberCsvRow {
  email: string;
  status: string;
  sourcePage: string | null;
  consentAt: string;
  unsubscribedAt: string | null;
  createdAt: string;
}

export declare function normalizeEmail(value: unknown): string;
export declare function isValidEmail(value: unknown): boolean;
export declare const DEFAULT_NEWSLETTER_SETTINGS: NewsletterPopupSettings;
export declare function shouldShowNewsletterPopup(input: {
  settings: NewsletterPopupSettings;
  dismissedAt: number | null;
  subscribed: boolean;
  nowMs: number;
}): boolean;
export declare function subscribersToCsv(rows: SubscriberCsvRow[]): string;
