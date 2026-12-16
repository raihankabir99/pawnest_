import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, MailX, ShieldAlert } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { unsubscribeByToken } from '../lib/newsletter';

type State = 'checking' | 'done' | 'used' | 'invalid' | 'offline' | 'error';

export default function Unsubscribe() {
  const { t } = useLocale();
  const [params] = useSearchParams();
  const token = (params.get('token') ?? '').trim();
  const [state, setState] = useState<State>('checking');
  const [masked, setMasked] = useState('');

  useEffect(() => {
    if (!token) {
      setState('invalid');
      return;
    }
    let cancelled = false;
    void unsubscribeByToken(token).then((result) => {
      if (cancelled) return;
      if (result.status === 'unsubscribed') {
        setMasked(result.email ?? '');
        setState('done');
      } else if (result.status === 'not_found') {
        setState('used');
      } else if (result.status === 'offline') {
        setState('offline');
      } else {
        setState('error');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="container-page flex min-h-[60vh] items-center justify-center py-16">
      <div className="w-full max-w-md rounded-[24px] border border-hairline bg-white p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sand text-gold-ink">
          {state === 'checking' ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : state === 'done' ? (
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          ) : state === 'invalid' || state === 'used' ? (
            <MailX className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          )}
        </span>

        <h1 className="mt-3 text-[19px] font-bold text-emerald">
          {state === 'checking'
            ? t('newsletter.unsubscribeChecking')
            : state === 'done'
              ? t('newsletter.unsubscribeDone')
              : state === 'used'
                ? t('newsletter.unsubscribeUsed')
                : state === 'offline'
                  ? t('newsletter.unsubscribeOffline')
                  : t('newsletter.unsubscribeInvalid')}
        </h1>

        <p className="mt-2 text-[11.5px] leading-relaxed text-stone">
          {state === 'done'
            ? t('newsletter.unsubscribeDoneBody').replace('{email}', masked)
            : state === 'error' || state === 'offline'
              ? t('newsletter.unsubscribeRetry')
              : state === 'invalid' || state === 'used'
                ? t('newsletter.unsubscribeHelp')
                : t('newsletter.unsubscribeWait')}
        </p>

        <Link to="/" className="btn-primary mt-5 inline-flex">
          {t('newsletter.backHome')}
        </Link>
      </div>
    </div>
  );
}
