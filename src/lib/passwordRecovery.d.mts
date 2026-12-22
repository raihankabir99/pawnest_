export type RecoveryCallback =
  | { kind: 'pkce'; code: string }
  | { kind: 'implicit'; accessToken: string; refreshToken: string };

export function getRecoveryCallback(urlLike: string): RecoveryCallback | null;
export function validateNewPassword(password: string, confirmation: string): 'short' | 'mismatch' | null;
export function isPasswordResetRateLimit(error: unknown): boolean;
