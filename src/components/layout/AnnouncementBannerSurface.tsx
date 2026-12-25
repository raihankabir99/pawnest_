import type { ReactNode } from 'react';
import { Megaphone } from 'lucide-react';
import { pickText } from '../../i18n/localize';
import { useAnnouncementRotation } from '../../lib/useAnnouncementRotation';
import type {
  AnnouncementAccentStyle,
  AnnouncementBackgroundTheme,
  AnnouncementBannerConfig,
  AnnouncementTextTheme,
  Direction,
  Lang,
} from '../../types';

const BACKGROUND_CLASS: Record<AnnouncementBackgroundTheme, string> = {
  emerald: 'bg-emerald-deep',
  gold: 'bg-gold',
  ivory: 'border-b border-hairline bg-ivory',
  sand: 'border-b border-hairline bg-sand',
};

const TEXT_CLASS: Record<AnnouncementTextTheme, string> = {
  gold: 'text-gold-soft',
  ivory: 'text-ivory',
  emerald: 'text-emerald-deep',
  ink: 'text-ink',
};

const ACCENT_CLASS: Record<AnnouncementAccentStyle, string> = {
  gold: 'text-gold',
  emerald: 'text-emerald',
  none: '',
};

interface Props {
  banner: AnnouncementBannerConfig;
  lang: Lang;
  dir: Direction;
  trailing?: ReactNode;
  preview?: boolean;
}

/**
 * Presentational announcement surface shared by the website bar and Admin
 * preview. It never injects HTML: message text renders as React text.
 */
export default function AnnouncementBannerSurface({
  banner,
  lang,
  dir,
  trailing,
  preview = false,
}: Props) {
  const { message } = useAnnouncementRotation(banner, lang);
  if (!message) return null;

  const textClass = TEXT_CLASS[banner.textTheme];
  const accentClass = banner.accentStyle === 'none' ? textClass : ACCENT_CLASS[banner.accentStyle];
  const fallbackLinkLabel = pickText({ en: 'Learn more', ar: 'اعرف المزيد' }, lang);
  const linkLabel = message.linkLabel || fallbackLinkLabel;
  const regionLabel = pickText({ en: 'Announcement', ar: 'إعلان' }, lang);
  const external = message.linkKind === 'external' || message.linkKind === 'whatsapp';

  const linkClass = `inline-block max-w-[42%] shrink-0 truncate whitespace-nowrap text-[10.5px] font-semibold underline decoration-1 underline-offset-4 transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-offset-2 sm:text-[11px] ${accentClass}`;

  return (
    <div
      lang={lang}
      dir={dir}
      role="region"
      aria-label={regionLabel}
      data-announcement-bar
      className={`${BACKGROUND_CLASS[banner.backgroundTheme]} ${textClass}`}
    >
      <div className="container-page flex min-h-[34px] items-center justify-between gap-2 py-1 sm:min-h-[38px] sm:gap-4 sm:py-1.5">
        <div
          className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5"
          aria-live={preview ? undefined : 'polite'}
          aria-atomic="true"
        >
          <Megaphone className={`h-3.5 w-3.5 shrink-0 ${accentClass}`} aria-hidden="true" />
          <p
            key={message.id}
            data-announcement-message
            title={message.text}
            className={`line-clamp-2 min-w-0 flex-1 break-words text-[11px] font-medium leading-[1.35] tracking-wide motion-safe:animate-fade-in sm:line-clamp-1 sm:text-[12px] ${textClass}`}
          >
            {message.text}
          </p>
          {message.linkUrl &&
            (preview ? (
              <span
                title={linkLabel}
                aria-hidden="true"
                className={linkClass}
              >
                {linkLabel}
              </span>
            ) : (
              <a
                href={message.linkUrl}
                target={external ? '_blank' : undefined}
                rel={external ? 'noopener noreferrer' : undefined}
                aria-label={`${linkLabel}: ${message.text}`}
                title={linkLabel}
                className={linkClass}
              >
                {linkLabel}
              </a>
            ))}
        </div>
        {trailing}
      </div>
    </div>
  );
}
