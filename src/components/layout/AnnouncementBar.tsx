import { useEffect, useState, type ComponentType } from 'react';
import { Truck, Clock3 } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { waLink, waMessages } from '../../lib/whatsapp';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import LanguageSwitcher from './LanguageSwitcher';

type AnnouncementIcon = ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;

const MESSAGES: { key: string; Icon: AnnouncementIcon }[] = [
  { key: 'announcement.delivery', Icon: Truck },
  { key: 'announcement.showroom', Icon: Clock3 },
  { key: 'announcement.concierge', Icon: WhatsAppIcon },
];

const ROTATE_MS = 5200;

export default function AnnouncementBar() {
  const { t } = useLocale();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % MESSAGES.length);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, []);

  const current = MESSAGES[index];

  return (
    <div className="bg-emerald-deep text-gold-soft">
      <div className="container-page flex min-h-[38px] items-center justify-between gap-4 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5" aria-live="polite">
          <current.Icon className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
          <p key={current.key} className="animate-fade-in truncate text-[11px] font-medium tracking-wide sm:text-[12px]">
            {t(current.key)}
          </p>
          <a
            href={waLink(waMessages.general())}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden shrink-0 text-[11px] font-semibold text-gold underline decoration-gold/40 underline-offset-4 transition hover:text-gold-soft sm:inline"
          >
            {t('common.whatsapp')}
          </a>
        </div>
        <LanguageSwitcher variant="pill" className="shrink-0" />
      </div>
    </div>
  );
}
