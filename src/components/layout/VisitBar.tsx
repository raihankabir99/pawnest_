import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CalendarCheck } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { waLink, waMessages } from '../../lib/whatsapp';
import WhatsAppIcon from '../ui/WhatsAppIcon';

const HIDDEN_PREFIXES = ['/product/', '/birds/', '/cart', '/admin'];
const VISIT_BAR_HEIGHT_VAR = '--visit-bar-height';

/**
 * Mobile-only visit bar. Detail pages already carry their own purchase bar, so
 * it steps aside there instead of stacking two fixed footers.
 */
export default function VisitBar() {
  const { t, lang } = useLocale();
  const { pathname } = useLocation();
  const barRef = useRef<HTMLDivElement>(null);
  const isHiddenRoute = HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  useEffect(() => {
    const root = document.documentElement;
    if (isHiddenRoute) {
      root.style.removeProperty(VISIT_BAR_HEIGHT_VAR);
      return;
    }

    const node = barRef.current;
    if (!node) return;

    const syncHeight = () => {
      const rect = node.getBoundingClientRect();
      if (rect.height > 0) {
        root.style.setProperty(VISIT_BAR_HEIGHT_VAR, `${Math.ceil(rect.height)}px`);
      } else {
        root.style.removeProperty(VISIT_BAR_HEIGHT_VAR);
      }
    };

    syncHeight();

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncHeight) : null;
    observer?.observe(node);
    window.addEventListener('resize', syncHeight);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncHeight);
      root.style.removeProperty(VISIT_BAR_HEIGHT_VAR);
    };
  }, [isHiddenRoute, lang]);

  if (isHiddenRoute) return null;

  return (
    <div
      ref={barRef}
      role="region"
      aria-label={t('common.showroomOnly')}
      data-birdbot-avoid="true"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-ivory/96 px-3.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-8px_24px_-18px_rgba(8,42,32,0.22)] backdrop-blur-lg sm:px-5 lg:hidden"
    >
      <div className="mx-auto flex max-w-[680px] items-center justify-between gap-2.5 max-[339px]:flex-wrap">
        <div className="min-w-0 flex-1">
          <p className="text-[9.5px] font-semibold uppercase leading-[1.3] tracking-[0.12em] text-gold-ink sm:text-[10px]">
            {t('common.showroomOnly')}
          </p>
          <p className="mt-0.5 break-words text-[11px] font-medium leading-[1.35] text-stone sm:text-[11.5px]">
            {t('visitBar.note')}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <a
            href={waLink(waMessages.visit())}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('visitBar.whatsapp')}
            title={t('visitBar.whatsapp')}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-emerald/20 bg-white text-[#0B6E4F] transition hover:border-[#0B6E4F]/45 hover:bg-emerald-mist/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:w-auto sm:gap-1.5 sm:px-4 sm:text-[12px] sm:font-semibold"
          >
            <WhatsAppIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden whitespace-nowrap sm:inline">{t('visitBar.whatsapp')}</span>
          </a>

          <Link
            to="/contact"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-emerald px-3.5 text-[11.5px] font-semibold text-ivory transition hover:bg-emerald-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:px-5 sm:text-[12px]"
          >
            <CalendarCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('visitBar.cta')}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
