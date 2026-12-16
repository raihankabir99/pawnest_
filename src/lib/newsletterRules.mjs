/**
 * Pure newsletter rules. No browser, DOM or network access, so the same
 * decisions can be tested with `node --test`.
 */

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const MAX_EMAIL_LENGTH = 200;

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidEmail(value) {
  const email = normalizeEmail(value);
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(email);
}

export const DEFAULT_NEWSLETTER_SETTINGS = {
  popupEnabled: true,
  delaySeconds: 12,
  frequencyDays: 14,
};

/** The popup shows at most once per frequency window, and never after opting in. */
export function shouldShowNewsletterPopup(input) {
  if (!input.settings || input.settings.popupEnabled === false) return false;
  if (input.subscribed) return false;
  if (!input.dismissedAt) return true;
  const days = Math.max(1, Number(input.settings.frequencyDays) || 14);
  return input.nowMs - input.dismissedAt >= days * 24 * 60 * 60 * 1000;
}

/**
 * CSV with quoted cells. Values that start with a spreadsheet formula
 * character are prefixed with an apostrophe so a subscriber cannot run a
 * formula when the owner opens the export.
 */
export function subscribersToCsv(rows) {
  const escape = (value) => {
    const text = String(value ?? '');
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ['email', 'status', 'source', 'consented_at', 'unsubscribed_at', 'created_at'];
  const lines = rows.map((row) =>
    [
      row.email,
      row.status,
      row.sourcePage ?? '',
      row.consentAt,
      row.unsubscribedAt ?? '',
      row.createdAt,
    ]
      .map(escape)
      .join(','),
  );
  return [header.join(','), ...lines].join('\n');
}
