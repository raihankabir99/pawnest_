import { useId, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Mail } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import {
  isValidEmail,
  markNewsletterSubscribed,
  normalizeEmail,
  subscribeToNewsletter,
  type SubscribeStatus,
} from '../../lib/newsletter';
import { track } from '../../lib/analytics';

type Variant = 'footer' | 'popup';

const MESSAGE_KEY: Partial<Record<SubscribeStatus, string>> = {
  duplicate: 'newsletter.duplicate',
  reactivated: 'newsletter.reactivated',
  invalid: 'newsletter.invalid',
  rate_limited: 'newsletter.rateLimited',
  offline: 'newsletter.offline',
  rejected: 'newsletter.error',
  error: 'newsletter.error',
};

export default function NewsletterForm({
  source,
  variant = 'footer',
  onSubscribed,
}: {
  source: 'footer' | 'popup';
  variant?: Variant;
  onSubscribed?: () => void;
}) {
  const { t } = useLocale();
  const inputId = useId();
  const honeypotRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<SubscribeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  const light = variant === 'footer';
  const popup = variant === 'popup';
  const invalid = touched && email.length > 0 && !isValidEmail(email);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(true);
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) {
      setStatus('invalid');
      return;
    }
    setBusy(true);
    setStatus(null);
    const result = await subscribeToNewsletter(
      normalized,
      source,
      honeypotRef.current?.value ?? '',
    );
    setBusy(false);
    setStatus(result.status);
    if (result.ok) {
      setEmail('');
      setTouched(false);
      markNewsletterSubscribed();
      track('newsletter_subscribe', { source });
      onSubscribed?.();
    }
  };

  const messageKey = status ? MESSAGE_KEY[status] : null;
  const success = status === 'subscribed' || status === 'duplicate' || status === 'reactivated';

  return (
    <div>
      <form onSubmit={submit} noValidate className={popup ? 'mt-5' : 'mt-3'}>
        <label htmlFor={inputId} className="sr-only">
          {t('newsletter.emailLabel')}
        </label>
        <div className={popup ? 'flex flex-col gap-2.5' : 'flex flex-col gap-2 sm:flex-row'}>
          <input
            id={inputId}
            type="email"
            inputMode="email"
            dir="ltr"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (status) setStatus(null);
            }}
            onBlur={() => setTouched(true)}
            placeholder={t('newsletter.emailPlaceholder')}
            aria-invalid={invalid || status === 'invalid'}
            aria-describedby={`${inputId}-note`}
            maxLength={200}
            required
            className={
              light
                ? 'min-w-0 flex-1 rounded-full border border-ivory/20 bg-ivory/5 px-4 py-2.5 text-[12px] text-ivory placeholder:text-ivory/40 focus:border-gold focus:outline-none'
                : popup
                  ? 'w-full min-w-0 rounded-2xl border border-hairline bg-white px-4 py-3.5 text-[13px] text-ink transition duration-300 placeholder:text-emerald/45 focus:border-emerald focus:outline-none focus:ring-2 focus:ring-emerald/15 motion-reduce:transition-none'
                  : 'input-field'
            }
          />
          <button
            type="submit"
            disabled={busy}
            className={
              light
                ? 'btn-gold shrink-0 px-5 py-2.5 text-[11.5px] disabled:opacity-70'
                : popup
                  ? 'btn-primary min-h-[46px] w-full rounded-full px-6 py-3 text-[12.5px] tracking-wide disabled:opacity-70'
                  : 'btn-primary shrink-0 px-5 py-2.5 text-[11.5px]'
            }
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {t('newsletter.button')}
          </button>
        </div>

        {/* Honeypot: hidden from people and assistive technology. */}
        <input
          ref={honeypotRef}
          type="text"
          name="paw_nest_website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0 opacity-0"
        />

        <p
          id={`${inputId}-note`}
          className={
            light
              ? 'mt-2 text-[10px] leading-relaxed text-ivory/50'
              : popup
                ? 'mt-3 text-[10.5px] leading-[1.65] text-emerald/70'
                : 'mt-2 text-[10px] leading-relaxed text-stone'
          }
        >
          {popup ? t('newsletter.popupConsent') : `${t('newsletter.consent')} ${t('newsletter.unsubscribeNote')}`}
        </p>

        <div aria-live="polite">
          {status === 'subscribed' && (
            <p
              role="status"
              className={
                light
                  ? 'mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-gold-soft'
                  : popup
                    ? 'mt-2.5 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-emerald'
                    : 'mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-emerald'
              }
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('newsletter.success')}
            </p>
          )}
          {messageKey && status !== 'subscribed' && (
            <p
              role={success ? 'status' : 'alert'}
              className={
                                  light
                    ? `mt-2 text-[11px] leading-relaxed ${success ? 'text-gold-soft' : 'text-terracotta'}`
                    : popup
                      ? `mt-2.5 text-[11.5px] leading-relaxed ${success ? 'text-emerald' : 'text-terracotta'}`
                      : `mt-2 text-[11px] leading-relaxed ${success ? 'text-emerald' : 'text-terracotta'}`
              }
            >
              {t(messageKey)}
            </p>
          )}
        </div>
      </form>
    </div>
  );
}

export function NewsletterMark() {
  return <Mail className="h-4 w-4" aria-hidden="true" />;
}
