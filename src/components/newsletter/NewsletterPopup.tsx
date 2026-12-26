import { useCallback, useEffect, useId, useRef, useState } from 'react';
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
import BrandMark from '../brand/BrandMark';

const HIDDEN_PREFIXES = ['/admin', '/unsubscribe', '/cart'];

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([type="hidden"]):not([tabindex="-1"]), a[href], [tabindex]:not([tabindex="-1"])';

export default function NewsletterPopup() {
  const { t, lang } = useLocale();
  const { pathname } = useLocation();
  const [settings, setSettings] = useState<NewsletterSettings>(DEFAULT_NEWSLETTER_SETTINGS);
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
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

  const close = useCallback(() => {
    dismissNewsletterPopup();
    setOpen(false);
  }, []);

  // The modal takes focus on open, keeps Tab inside, closes on Escape, and
  // restores the visitor's previous focus when it goes away.
  useEffect(() => {
    if (!open || hidden) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (node) => node.offsetParent !== null,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, hidden, close]);

  // A modal backdrop should not scroll the page underneath it.
  useEffect(() => {
    if (!open || hidden) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open, hidden]);

  if (!open || hidden) return null;

  return (
    <div
      className="newsletter-backdrop fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-emerald-deep/45 px-4 py-6 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="newsletter-panel relative my-auto w-full max-w-[400px] overflow-hidden rounded-[28px] border border-emerald/10 bg-ivory p-6 shadow-[0_36px_90px_-42px_rgba(8,42,32,0.6)] sm:p-8"
      >
        <div className="flex items-start justify-between gap-3">
          <p
            className={`pt-1.5 text-[9.5px] font-semibold text-emerald/65 sm:text-[10px] ${
              lang === 'ar' ? 'tracking-normal' : 'uppercase tracking-[0.22em]'
            }`}
          >
            {t('newsletter.popupEyebrow')}
          </p>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label={t('newsletter.close')}
            className="-me-1 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-hairline bg-white/70 text-emerald transition duration-300 hover:border-emerald/35 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold motion-reduce:transition-none"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-2 flex justify-center">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gold/35 bg-[#f8f6f0]/90 shadow-[0_6px_16px_-10px_rgba(8,42,32,0.25)]">
            <BrandMark className="h-9 w-9" />
          </span>
        </div>

        <h2
          id={titleId}
          className="mt-3 font-editorial text-[30px] font-semibold leading-[1.08] tracking-tight text-emerald sm:text-[34px]"
        >
          {t('newsletter.popupTitle')}
        </h2>
        <p id={bodyId} className="mt-3 text-[13px] leading-[1.7] text-emerald/75">
          {t('newsletter.popupBody')}
        </p>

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
          className="mx-auto mt-4 flex min-h-[36px] items-center justify-center px-3 text-[11px] font-semibold text-stone underline decoration-stone/35 underline-offset-4 transition duration-300 hover:text-emerald focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 motion-reduce:transition-none"
        >
          {t('newsletter.notNow')}
        </button>
      </div>
    </div>
  );
}
