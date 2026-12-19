import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CalendarCheck } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { waLink, waMessages } from '../../lib/whatsapp';
import WhatsAppIcon from '../ui/WhatsAppIcon';

/**
 * Floating visit controls. The old full-width showroom bar is gone; only a
 * permanent WhatsApp button and a compact animated Book a Visit pill remain.
 */
export default function VisitBar() {
  const { t, lang } = useLocale();
  const { pathname } = useLocation();
  const isRtl = lang === 'ar';

  const [showPill, setShowPill] = useState(false);
  const [hasSpace, setHasSpace] = useState(true);

  useEffect(() => {
    const checkSpace = () => setHasSpace(window.innerWidth >= 360);
    checkSpace();
    window.addEventListener('resize', checkSpace);
    return () => window.removeEventListener('resize', checkSpace);
  }, []);

  useEffect(() => {
    if (pathname.startsWith('/admin')) return undefined;

    let showTimer = 0;
    let hideTimer = 0;
    let repeatTimer = 0;

    const runCycle = () => {
      showTimer = window.setTimeout(() => {
        setShowPill(true);
        hideTimer = window.setTimeout(() => setShowPill(false), 4000);
      }, 6000);
    };

    runCycle();
    repeatTimer = window.setInterval(() => {
      setShowPill(false);
      runCycle();
    }, 22000);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
      window.clearInterval(repeatTimer);
    };
  }, [pathname]);

  if (pathname.startsWith('/admin')) return null;

  const pillVisible = showPill && hasSpace;

  const pillClasses = [
    'inline-flex max-w-[220px] items-center gap-1.5 overflow-hidden rounded-full bg-emerald px-4 py-2 text-[12px] font-semibold text-ivory shadow-lift transition-all duration-300 ease-out',
    pillVisible
      ? 'opacity-100 translate-x-0 pointer-events-auto'
      : isRtl
        ? 'max-w-0 opacity-0 -translate-x-4 pointer-events-none px-0'
        : 'max-w-0 opacity-0 translate-x-4 pointer-events-none px-0',
  ].join(' ');

  return (
    <div
      data-floating-visit="true"
      data-birdbot-avoid="true"
      className="fixed end-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[41] flex items-center gap-2"
      style={{ direction: isRtl ? 'rtl' : 'ltr' }}
    >
      {isRtl ? (
        <>
          <a
            href={waLink(waMessages.visit())}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('visitBar.whatsapp')}
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-emerald/20 bg-white text-[#0B6E4F] shadow-lift transition hover:border-[#0B6E4F]/45 hover:bg-emerald-mist/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <WhatsAppIcon className="h-5 w-5" aria-hidden="true" />
          </a>
          <Link
            to="/contact"
            className={pillClasses}
            aria-hidden={!pillVisible}
            tabIndex={pillVisible ? 0 : -1}
          >
            <CalendarCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('visitBar.cta')}</span>
          </Link>
        </>
      ) : (
        <>
          <Link
            to="/contact"
            className={pillClasses}
            aria-hidden={!pillVisible}
            tabIndex={pillVisible ? 0 : -1}
          >
            <CalendarCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{t('visitBar.cta')}</span>
          </Link>
          <a
            href={waLink(waMessages.visit())}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('visitBar.whatsapp')}
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-emerald/20 bg-white text-[#0B6E4F] shadow-lift transition hover:border-[#0B6E4F]/45 hover:bg-emerald-mist/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <WhatsAppIcon className="h-5 w-5" aria-hidden="true" />
          </a>
        </>
      )}
    </div>
  );
}