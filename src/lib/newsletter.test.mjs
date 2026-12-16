import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_NEWSLETTER_SETTINGS,
  isValidEmail,
  normalizeEmail,
  shouldShowNewsletterPopup,
  subscribersToCsv,
} from './newsletterRules.mjs';

test('emails are normalized before they are stored or compared', () => {
  assert.equal(normalizeEmail('  Noura@Example.COM '), 'noura@example.com');
  assert.equal(normalizeEmail(''), '');
  assert.equal(normalizeEmail(undefined), '');
});

test('only a plain, complete email address is accepted', () => {
  assert.equal(isValidEmail('noura@example.com'), true);
  assert.equal(isValidEmail(' NOURA@EXAMPLE.COM '), true);
  assert.equal(isValidEmail('noura@example'), false);
  assert.equal(isValidEmail('noura example@example.com'), false);
  assert.equal(isValidEmail('@example.com'), false);
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidEmail(`${'a'.repeat(199)}@ex.com`), false);
});

test('the popup respects disabled, subscribed and frequency rules', () => {
  const now = Date.UTC(2026, 11, 14);
  const settings = { ...DEFAULT_NEWSLETTER_SETTINGS, frequencyDays: 14 };
  assert.equal(shouldShowNewsletterPopup({ settings, dismissedAt: null, subscribed: false, nowMs: now }), true);
  assert.equal(
    shouldShowNewsletterPopup({ settings: { ...settings, popupEnabled: false }, dismissedAt: null, subscribed: false, nowMs: now }),
    false,
  );
  assert.equal(shouldShowNewsletterPopup({ settings, dismissedAt: null, subscribed: true, nowMs: now }), false);
  assert.equal(
    shouldShowNewsletterPopup({ settings, dismissedAt: now - 10 * 86400000, subscribed: false, nowMs: now }),
    false,
  );
  assert.equal(
    shouldShowNewsletterPopup({ settings, dismissedAt: now - 15 * 86400000, subscribed: false, nowMs: now }),
    true,
  );
});

test('CSV export quotes cells and blocks spreadsheet formulas', () => {
  const csv = subscribersToCsv([
    {
      email: '=cmd@example.com',
      status: 'active',
      sourcePage: 'popup "hero"',
      consentAt: '2026-12-14T10:00:00.000Z',
      unsubscribedAt: null,
      createdAt: '2026-12-14T10:00:00.000Z',
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'email,status,source,consented_at,unsubscribed_at,created_at');
  assert.match(lines[1], /^"'=cmd@example\.com","active","popup ""hero"""/);
});
