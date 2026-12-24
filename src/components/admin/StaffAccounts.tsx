/**
 * Owner-only staff roster.
 *
 * Passwords are never shared: the owner creates one login per person and picks
 * the role. The role lives in `app_metadata` and is written by the
 * `staff-admin` Edge Function, which refuses any caller who is not an owner.
 */
import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, UserPlus } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { recordActivity } from '../../lib/activityLog';
import { formatDate } from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { DeskRole } from '../../lib/roles.mjs';
import { localizeError } from './adminMessages';

interface StaffRow {
  id: string;
  email: string;
  role: DeskRole | null;
  active: boolean;
  createdAt: string;
  lastSignInAt: string | null;
}

interface FunctionError {
  message?: string;
  context?: { json?: () => Promise<{ error?: string }> };
}

async function callStaffAdmin<T>(body: Record<string, unknown>): Promise<{ data?: T; error?: string }> {
  if (!supabase) return { error: 'Supabase is not configured' };
  const { data, error } = await supabase.functions.invoke('staff-admin', { body });
  if (error) {
    // The function returns a helpful message in the body; the client only sees
    // a generic FunctionInvoke error, so read it when it is there.
    const context = (error as FunctionError).context;
    if (context && typeof context.json === 'function') {
      try {
        const payload = await context.json();
        if (payload?.error) return { error: payload.error };
      } catch {
        /* fall through */
      }
    }
    return { error: error.message };
  }
  return { data: data as T };
}

export default function StaffAccounts() {
  const { L } = useLocale();
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<DeskRole>('staff');

  const errorText = (raw: string | undefined): string =>
    localizeError(raw, { en: 'The staff request failed.', ar: 'فشل طلب إدارة الفريق.' }, L);

  const roleLabel = (value: DeskRole): string =>
    value === 'admin'
      ? L({ en: 'Owner / Admin', ar: 'المالك / مسؤول' })
      : L({ en: 'Shop staff', ar: 'موظف المتجر' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await callStaffAdmin<{ staff: StaffRow[] }>({ action: 'list' });
    if (result.error) setError(errorText(result.error));
    else setRows(result.data?.staff ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    const result = await callStaffAdmin<{ user: { email: string } }>({
      action: 'create',
      email,
      password,
      role,
    });
    if (result.error) {
      setError(errorText(result.error));
      return;
    }
    setNotice(`${email} — ${roleLabel(role)}`);
    setEmail('');
    setPassword('');
    setRole('staff');
    await load();
  };

  const setActive = async (row: StaffRow, active: boolean) => {
    setError('');
    setNotice('');
    const result = await callStaffAdmin({ action: 'setActive', userId: row.id, active });
    if (result.error) {
      setError(errorText(result.error));
      return;
    }
    setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, active } : item)));
    setNotice(
      `${row.email} — ${active ? L({ en: 'enabled', ar: 'مفعّل' }) : L({ en: 'disabled', ar: 'معطّل' })}`,
    );
    void recordActivity({
      action: active ? 'staff.enable' : 'staff.disable',
      targetType: 'staff',
      targetId: row.id,
      detail: row.email,
    });
  };

  const changeRole = async (row: StaffRow, next: DeskRole) => {
    setError('');
    setNotice('');
    const result = await callStaffAdmin({ action: 'setRole', userId: row.id, role: next });
    if (result.error) {
      setError(errorText(result.error));
      return;
    }
    setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, role: next } : item)));
    setNotice(`${row.email} — ${roleLabel(next)}`);
  };

  if (!isSupabaseConfigured) {
    return (
      <p className="rounded-2xl border border-gold/30 bg-sand/60 p-4 text-[11.5px] leading-relaxed text-stone">
        {L({
          en: 'Staff logins need Supabase. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, deploy the staff-admin function, then reload this page.',
          ar: 'تسجيل دخول الموظفين يحتاج Supabase. أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY، وانشر وظيفة staff-admin، ثم أعد تحميل الصفحة.',
        })}
      </p>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <section className="rounded-2xl border border-hairline bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[14px] font-bold text-ink">
            <ShieldCheck className="h-4 w-4 text-emerald" aria-hidden="true" />
            {L({ en: 'Staff accounts', ar: 'حسابات الموظفين' })}
          </h2>
          <button type="button" onClick={() => void load()} className="btn-outline px-3 py-1.5 text-[10.5px]">
            {loading ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
            {L({ en: 'Refresh', ar: 'تحديث' })}
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-terracotta/30 bg-terracotta/5 p-2.5 text-[10.5px] text-terracotta">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-3 rounded-xl bg-emerald-mist p-2.5 text-[10.5px] text-emerald">
            {notice}
          </p>
        )}

        {rows.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-hairline p-4 text-[11px] text-stone">
            {loading
              ? L({ en: 'Loading accounts…', ar: 'جارٍ تحميل الحسابات…' })
              : L({ en: 'No staff accounts yet.', ar: 'لا توجد حسابات موظفين بعد.' })}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-hairline">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-semibold text-ink" dir="ltr">
                    {row.email || row.id}
                  </p>
                  <p className="text-[10px] text-stone">
                    {row.active ? L({ en: 'Active', ar: 'نشط' }) : L({ en: 'Disabled', ar: 'معطّل' })}
                    {' · '}
                    {row.lastSignInAt
                      ? `${L({ en: 'Last sign-in', ar: 'آخر دخول' })}: ${formatDate(row.lastSignInAt)}`
                      : L({ en: 'Never signed in', ar: 'لم يسجل الدخول بعد' })}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void setActive(row, !row.active)}
                  className="rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-stone hover:border-emerald hover:text-emerald"
                >
                  {row.active ? L({ en: 'Disable', ar: 'تعطيل' }) : L({ en: 'Enable', ar: 'تفعيل' })}
                </button>
                <label className="text-[10px] text-stone">
                  <span className="sr-only">{L({ en: 'Role', ar: 'الدور' })}</span>
                  <select
                    value={row.role ?? ''}
                    onChange={(event) => void changeRole(row, event.target.value as DeskRole)}
                    className="rounded-full border border-hairline bg-white px-2 py-1 text-[10px] font-semibold text-ink"
                    aria-label={`${L({ en: 'Role', ar: 'الدور' })} — ${row.email}`}
                  >
                    {row.role === null && <option value="">—</option>}
                    <option value="staff">{L({ en: 'Shop staff', ar: 'موظف المتجر' })}</option>
                    <option value="admin">{L({ en: 'Owner / Admin', ar: 'المالك / مسؤول' })}</option>
                  </select>
                </label>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-hairline bg-white p-4">
        <h2 className="flex items-center gap-1.5 text-[14px] font-bold text-ink">
          <UserPlus className="h-4 w-4 text-emerald" aria-hidden="true" />
          {L({ en: 'Add a staff login', ar: 'إضافة حساب موظف' })}
        </h2>
        <p className="mt-1 text-[10.5px] leading-relaxed text-stone">
          {L({
            en: 'One login per person. Share the password privately, never in a group.',
            ar: 'حساب واحد لكل شخص. شارك كلمة المرور بشكل خاص، لا في مجموعة.',
          })}
        </p>
        <form onSubmit={create} className="mt-3 space-y-2.5">
          <div>
            <label htmlFor="staff-email-new" className="field-label">
              {L({ en: 'Email', ar: 'البريد الإلكتروني' })}
            </label>
            <input
              id="staff-email-new"
              type="email"
              dir="ltr"
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="input-field text-[12px]"
              required
            />
          </div>
          <div>
            <label htmlFor="staff-password-new" className="field-label">
              {L({ en: 'First password', ar: 'كلمة المرور الأولى' })}
            </label>
            <input
              id="staff-password-new"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              minLength={12}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="input-field text-[12px]"
              required
            />
          </div>
          <div>
            <label htmlFor="staff-role-new" className="field-label">
              {L({ en: 'Role', ar: 'الدور' })}
            </label>
            <select
              id="staff-role-new"
              value={role}
              onChange={(event) => setRole(event.target.value as DeskRole)}
              className="input-field text-[12px]"
            >
              <option value="staff">{L({ en: 'Shop staff', ar: 'موظف المتجر' })}</option>
              <option value="admin">{L({ en: 'Owner / Admin', ar: 'المالك / مسؤول' })}</option>
            </select>
          </div>
          <button type="submit" className="btn-primary w-full">
            {L({ en: 'Create login', ar: 'إنشاء الحساب' })}
          </button>
        </form>
      </section>
    </div>
  );
}
