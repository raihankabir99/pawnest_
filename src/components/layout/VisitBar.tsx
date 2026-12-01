import { Link, useLocation } from 'react-router-dom';
import { CalendarCheck } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { waLink, waMessages } from '../../lib/whatsapp';
import WhatsAppIcon from '../ui/WhatsAppIcon';

const HIDDEN_PREFIXES = ['/product/', '/birds/', '/cart', '/admin'];

/**
 * Mobile-only visit bar. Detail pages already carry their own purchase bar, so
 * it steps aside there instead of stacking two fixed footers.
 */
export default function VisitBar() {
  const { t, lang } = useLocale();
  const { pathname } = useLocation();

  if (HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;

  return (
    <>
      <div className="h-[74px] lg:hidden" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-ivory/96 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-lg lg:hidden">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[9.5px] uppercase tracking-[0.14em] text-gold-ink">{t('common.showroomOnly')}</p>
          <p className="truncate text-[11px] text-stone">{t('visitBar.note')}</p>
        </div>
        <a
          href={waLink(waMessages.visit())}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('visitBar.whatsapp')}
          className="flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-white text-[#0B6E4F]"
        >
          <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
        </a>
        <Link
          to="/contact"
          className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-emerald px-5 text-[12px] font-semibold text-ivory"
        >
          <CalendarCheck className="h-4 w-4" aria-hidden="true" />
          {t('visitBar.cta')}
        </Link>
        </div>
      </div>
    </>
  );
}
