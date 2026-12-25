import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import AdminAuthLayout from '../components/admin/AdminAuthLayout';
import { useDocumentMeta } from '../lib/meta';
import { supabase } from '../lib/supabase';
import {
  getRecoveryCallback,
  isPasswordResetRateLimit,
  validateNewPassword,
} from '../lib/passwordRecovery.mjs';

type Mode = 'request' | 'update';

export default function AdminPasswordRecovery({ mode }: { mode: Mode }) {
  const { t, L } = useLocale();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(mode === 'update');
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useDocumentMeta({
    title: {
      en: mode === 'request' ? 'Reset desk password · PawNest' : 'Choose a new password · PawNest',
      ar: mode === 'request' ? 'إعادة تعيين كلمة مرور المكتب · PawNest' : 'اختر كلمة مرور جديدة · PawNest',
    },
    description: {
      en: 'Secure Admin and Staff password recovery.',
      ar: 'استعادة آمنة لكلمة مرور الإدارة والفريق.',
    },
    path: mode === 'request' ? '/admin/forgot-password' : '/admin/update-password',
    noindex: true,
  });

  useEffect(() => {
    if (mode !== 'update') return;
    let active = true;

    const prepareRecovery = async () => {
      if (!supabase) {
        if (active) {
          setError(t('admin.recoveryUnavailable'));
          setChecking(false);
        }
        return;
      }

      const callback = getRecoveryCallback(window.location.href);
      if (!callback) {
        if (active) {
          setError(t('admin.recoveryExpired'));
          setChecking(false);
        }
        return;
      }

      const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') passwordRecoveryEventSeen = true;
      });
      let passwordRecoveryEventSeen = false;

      try {
        const result = callback.kind === 'pkce'
          ? await supabase.auth.exchangeCodeForSession(callback.code)
          : await supabase.auth.setSession({
              access_token: callback.accessToken,
              refresh_token: callback.refreshToken,
            });

        if (result.error) throw result.error;
        if (!passwordRecoveryEventSeen) {
          await supabase.auth.signOut({ scope: 'local' });
          throw new Error('The authentication callback was not a password recovery event');
        }
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !data.session?.user) throw sessionError || new Error('Recovery session missing');

        // Remove one-time credentials from the visible URL and browser history.
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('code');
        cleanUrl.hash = '';
        window.history.replaceState(window.history.state, '', cleanUrl.pathname + cleanUrl.search);

        if (active) {
          setRecoveryReady(true);
          setChecking(false);
          setError('');
        }
      } catch {
        if (active) {
          setError(t('admin.recoveryExpired'));
          setChecking(false);
        }
      } finally {
        authListener.subscription.unsubscribe();
      }
    };

    void prepareRecovery();
    return () => { active = false; };
  }, [mode, t]);

  const submitResetRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) {
      setError(t('admin.recoveryUnavailable'));
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const redirectTo = new URL('/admin/update-password', window.location.origin).toString();
      const { error: requestError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
      if (requestError) {
        setError(isPasswordResetRateLimit(requestError)
          ? t('admin.recoveryRateLimited')
          : t('admin.recoveryRequestFailed'));
      } else {
        // Deliberately identical for known and unknown addresses.
        setNotice(t('admin.recoveryRequestSent'));
      }
    } catch {
      setError(t('admin.recoveryRequestFailed'));
    } finally {
      setBusy(false);
    }
  };

  const submitNewPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateNewPassword(password, confirmation);
    if (validation) {
      setError(validation === 'short' ? t('admin.passwordTooShort') : t('admin.passwordMismatch'));
      return;
    }
    if (!supabase || !recoveryReady) {
      setError(t('admin.recoveryExpired'));
      return;
    }

    setBusy(true);
    setError('');
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.status === 429
          ? t('admin.recoveryRateLimited')
          : t('admin.recoveryUpdateFailed'));
        return;
      }
      setPassword('');
      setConfirmation('');
      await supabase.auth.signOut({ scope: 'local' });
      navigate('/admin', { replace: true });
    } catch {
      setError(t('admin.recoveryUpdateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'request' ? t('admin.forgotPassword') : t('admin.chooseNewPassword');
  const description = mode === 'request'
    ? t('admin.forgotPasswordBody')
    : t('admin.chooseNewPasswordBody');

  return (
    <AdminAuthLayout>
      <section className="w-full rounded-[24px] border border-hairline bg-white p-6" aria-labelledby="recovery-title">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald text-gold-soft">
          {mode === 'request'
            ? <Mail className="h-5 w-5" aria-hidden="true" />
            : <ShieldCheck className="h-5 w-5" aria-hidden="true" />}
        </span>
        <h1 id="recovery-title" className="mt-3 text-[18px] font-bold text-emerald">{title}</h1>
        <p className="mt-1 text-[11.5px] leading-relaxed text-stone">{description}</p>

        {mode === 'request' ? (
          <form onSubmit={submitResetRequest} className="mt-4">
            <label htmlFor="recovery-email" className="field-label">{t('admin.email')}</label>
            <input
              id="recovery-email"
              type="email"
              dir="ltr"
              autoComplete="username"
              value={email}
              onChange={(event) => { setEmail(event.target.value); setError(''); }}
              className="input-field"
              placeholder={L({ en: 'Enter your staff email', ar: 'أدخل بريد حساب الفريق' })}
              required
            />
            {notice && <p role="status" className="mt-3 rounded-xl border border-emerald/20 bg-emerald-mist p-3 text-[11px] leading-relaxed text-emerald">{notice}</p>}
            {error && <p role="alert" className="mt-3 text-[11px] text-terracotta">{error}</p>}
            <button type="submit" disabled={busy} className="btn-primary mt-4 flex w-full items-center justify-center gap-2">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {t('admin.sendResetLink')}
            </button>
          </form>
        ) : (
          checking ? (
            <p role="status" className="mt-5 flex items-center gap-2 text-[12px] text-stone">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t('admin.checkingRecoveryLink')}
            </p>
          ) : recoveryReady ? (
            <form onSubmit={submitNewPassword} className="mt-4">
              <label htmlFor="new-staff-password" className="field-label">{t('admin.newPassword')}</label>
              <div className="relative">
                <input
                  id="new-staff-password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  minLength={12}
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setError(''); }}
                  className="input-field pe-11"
                  required
                />
                <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? t('admin.hidePassword') : t('admin.showPassword')} className="absolute end-3 top-1/2 -translate-y-1/2 text-stone">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <label htmlFor="confirm-staff-password" className="field-label mt-3">{t('admin.confirmNewPassword')}</label>
              <div className="relative">
                <input
                  id="confirm-staff-password"
                  type={showConfirmation ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  minLength={12}
                  value={confirmation}
                  onChange={(event) => { setConfirmation(event.target.value); setError(''); }}
                  className="input-field pe-11"
                  required
                />
                <button type="button" onClick={() => setShowConfirmation((value) => !value)} aria-label={showConfirmation ? t('admin.hidePassword') : t('admin.showPassword')} className="absolute end-3 top-1/2 -translate-y-1/2 text-stone">
                  {showConfirmation ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-2 text-[10px] text-stone">{t('admin.passwordMinimum')}</p>
              {error && <p role="alert" className="mt-3 text-[11px] text-terracotta">{error}</p>}
              <button type="submit" disabled={busy} className="btn-primary mt-4 flex w-full items-center justify-center gap-2">
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {t('admin.saveNewPassword')}
              </button>
            </form>
          ) : (
            <div className="mt-4">
              {error && <p role="alert" className="text-[11px] text-terracotta">{error}</p>}
              <Link to="/admin/forgot-password" className="mt-3 inline-flex text-[11px] font-semibold text-emerald underline underline-offset-4">{t('admin.requestAnotherReset')}</Link>
            </div>
          )
        )}

        <Link to="/admin" className="mt-5 inline-flex text-[11px] font-semibold text-emerald underline underline-offset-4">{t('admin.backToSignIn')}</Link>
      </section>
    </AdminAuthLayout>
  );
}
