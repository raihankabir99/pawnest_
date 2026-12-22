import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getRecoveryCallback,
  isPasswordResetRateLimit,
  validateNewPassword,
} from './passwordRecovery.mjs';

test('accepts a PKCE callback code from the recovery route', () => {
  assert.deepEqual(
    getRecoveryCallback('https://shop.example/admin/update-password?code=one-time-code'),
    { kind: 'pkce', code: 'one-time-code' },
  );
});

test('accepts implicit tokens only when the hash is explicitly a recovery link', () => {
  assert.deepEqual(
    getRecoveryCallback('https://shop.example/admin/update-password#access_token=access&refresh_token=refresh&type=recovery'),
    { kind: 'implicit', accessToken: 'access', refreshToken: 'refresh' },
  );
  assert.equal(
    getRecoveryCallback('https://shop.example/admin/update-password#access_token=access&refresh_token=refresh&type=signup'),
    null,
  );
});

test('rejects an update-password URL without a recovery callback', () => {
  assert.equal(getRecoveryCallback('https://shop.example/admin/update-password'), null);
  assert.equal(getRecoveryCallback('https://shop.example/admin/update-password?code='), null);
});

test('requires at least 12 characters and matching confirmation', () => {
  assert.equal(validateNewPassword('short', 'short'), 'short');
  assert.equal(validateNewPassword('long-enough-1', 'long-enough-2'), 'mismatch');
  assert.equal(validateNewPassword('long-enough-1', 'long-enough-1'), null);
});

test('recognizes reset-email rate limiting without exposing account existence', () => {
  assert.equal(isPasswordResetRateLimit({ status: 429 }), true);
  assert.equal(isPasswordResetRateLimit({ code: 'over_email_send_rate_limit' }), true);
  assert.equal(isPasswordResetRateLimit({ message: 'Invalid email address' }), false);
});
