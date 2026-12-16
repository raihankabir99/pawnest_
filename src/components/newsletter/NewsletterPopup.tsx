import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import {
  DEFAULT_NEWSLETTER_SETTINGS,
  dismissNewsletterPopup,
  fetchNewsletterSettings,
  hasSubscribedHere,
  markNewsletterSubscribed,
  readPopupDismissedAt,
  shouldShowNewsletterPopup,
  type NewsletterSettings,
} from '../../lib/newsletter';
import NewsletterForm from './NewsletterForm';

const HIDDEN_PREFIXES = ['/admin', '/unsubscribe', '/cart'];

export default function NewsletterPopup() {
  const { t } = useLocale();
  const { pathname } = useLocation();
  const [settings, setSettings] = useState<NewsletterSettings>(DEFAULT_NEWSLETTER_SETTINGS);
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const hidden = HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  useEffect(() => {
    if (hidden) {
      setOpen(false);
      return;
    }
    let cancelled = false;
    let timer = 0;

    void fetchNewsletterSettings().then((next) => {
      if (cancelled) return;
      setSettings(next);
      const allowed = shouldShowNewsletterPopup({
        settings: next,
        dismissedAt: readPopupDismissedAt(),
        subscribed: hasSubscribedHere(),
        nowMs: Date.now(),
      });
      if (!allowed) return;
      timer = window.setTimeout(() => {
        if (!cancelled) setOpen(true);
      }, Math.max(3, next.delaySeconds) * 1000);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hidden, pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismissNewsletterPopup();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open || hidden) return null;

  const close = () => {
    dismissNewsletterPopup();
    setOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={t('newsletter.popupTitle')}
      className="fixed bottom-4 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-emerald/15 bg-white p-4 shadow-drawer sm:bottom-6"
      style={{ insetInlineEnd: '1rem' }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">{t('newsletter.popupEyebrow')}</p>
          <h2 className="mt-1 text-[15px] font-bold text-emerald">{t('newsletter.popupTitle')}</h2>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label={t('newsletter.close')}
          className="btn-icon h-8 w-8 shrink-0"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-stone">{t('newsletter.popupBody')}</p>
      <NewsletterForm
        source="popup"
        variant="popup"
        onSubscribed={() => {
          markNewsletterSubscribed();
          window.setTimeout(() => setOpen(false), 1800);
        }}
      />
      <button
        type="button"
        onClick={close}
        className="mt-3 text-[10px] font-semibold text-stone underline underline-offset-4"
      >
        {t('newsletter.notNow')}
      </button>
    </div>
  );
}
