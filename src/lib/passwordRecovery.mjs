/**
 * Pure password-recovery helpers shared by the reset UI and its tests.
 */
export function validatePasswordPair(password, confirmation) {
  if (Array.from(password).length < 12) return 'too_short';
  if (password !== confirmation) return 'mismatch';
  return null;
}

export function buildPasswordResetRedirectUrl(origin) {
  const parsed = new URL(origin);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new TypeError('A valid HTTP(S) application origin is required');
  }
  return new URL('/admin/reset-password', parsed.origin).toString();
}
