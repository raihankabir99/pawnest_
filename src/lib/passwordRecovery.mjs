export function getRecoveryCallback(urlLike) {
  const url = new URL(urlLike, 'https://pawnest.invalid');
  const code = url.searchParams.get('code');
  if (code) return { kind: 'pkce', code };

  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const type = hash.get('type');
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (type === 'recovery' && accessToken && refreshToken) {
    return { kind: 'implicit', accessToken, refreshToken };
  }
  return null;
}

export function validateNewPassword(password, confirmation) {
  if (typeof password !== 'string' || password.length < 12) return 'short';
  if (password !== confirmation) return 'mismatch';
  return null;
}

export function isPasswordResetRateLimit(error) {
  if (!error) return false;
  return error.status === 429 ||
    error.code === 'over_email_send_rate_limit' ||
    /rate.?limit|too many requests/i.test(String(error.message || ''));
}
