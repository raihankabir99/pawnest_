import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, ChevronDown, Clock, Mail, MapPin, Phone } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import {
  SHOWROOM_EMAIL,
  SHOWROOM_PHONE,
  toWhatsAppNumber,
  waLink,
  waMessages,
} from '../../lib/whatsapp';
import { useStoreSettings } from '../../lib/storeSettings';
import {
  LEGAL_LABELS,
  LEGAL_ROUTES,
  LEGAL_SLUGS,
} from '../../lib/legalPolicies.mjs';
import { usePublishedLegalPolicies } from '../../lib/legalStore';
import NewsletterForm from '../newsletter/NewsletterForm';
import BrandMark from '../brand/BrandMark';
import WhatsAppIcon from '../ui/WhatsAppIcon';
import { InstagramIcon, SnapchatIcon, TikTokIcon } from '../ui/SocialIcons';
import LanguageSwitcher from './LanguageSwitcher';

const FOCUS_RING =
  'rounded-sm transition hover:text-gold-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-emerald';

const SOCIAL_ICON_LINK =
  'inline-flex h-11 w-11 items-center justify-center rounded-full border border-ivory/20 bg-ivory/5 text-gold-soft transition hover:border-gold/60 hover:bg-gold/10 hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-emerald motion-reduce:transition-none';

/** Only direct http(s) profile links are rendered; other schemes are ignored. */
function safeExternalUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

type FooterGroupId = 'explore' | 'support' | 'legal' | 'contact';

interface FooterGroupProps {
  id: FooterGroupId;
  title: string;
  ariaLabel?: string;
  isOpen: boolean;
  onToggle: (id: FooterGroupId) => void;
  asNav?: boolean;
  children: ReactNode;
}

function FooterAccordionGroup({
  id,
  title,
  ariaLabel,
  isOpen,
  onToggle,
  asNav = true,
  children,
}: FooterGroupProps) {
  const baseId = useId();
  const panelId = `${baseId}-${id}`;
  const Wrapper = asNav ? 'nav' : 'div';

  return (
    <Wrapper
      aria-label={asNav ? ariaLabel ?? title : undefined}
      className="min-w-0 border-b border-ivory/12 pb-3 sm:border-b-0 sm:pb-0"
    >
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => onToggle(id)}
          className={`flex w-full items-center justify-between py-2 text-start sm:pointer-events-none sm:cursor-default sm:py-0 ${FOCUS_RING}`}
        >
          <span className="eyebrow !text-gold-soft">{title}</span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-gold-soft transition-transform duration-200 motion-reduce:transition-none sm:hidden ${
              isOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      </h3>
      <div id={panelId} className={`${isOpen ? 'block' : 'hidden'} mt-2.5 sm:mt-3.5 sm:block`}>
        {children}
      </div>
    </Wrapper>
  );
}

export default function Footer() {
  const { t, L } = useLocale();
  const settings = useStoreSettings();
  const publishedPolicies = usePublishedLegalPolicies();
  const [openGroup, setOpenGroup] = useState<FooterGroupId | null>('explore');

  const toggleGroup = (id: FooterGroupId) => {
    setOpenGroup((prev) => (prev === id ? null : id));
  };

  const phoneHref = `tel:${settings.phone.replace(/[^\d+]/g, '') || SHOWROOM_PHONE}`;
  const whatsappHref = settings.whatsapp.replace(/\D/g, '')
    ? `https://wa.me/${toWhatsAppNumber(settings.whatsapp)}?text=${encodeURIComponent(waMessages.general())}`
    : waLink(waMessages.general());
  const tiktokUrl = safeExternalUrl(settings.socialLinks.tiktok);
  const snapchatUrl = safeExternalUrl(settings.socialLinks.snapchat);
  const instagramUrl = safeExternalUrl(settings.socialLinks.instagram);
  const xUrl = safeExternalUrl(settings.socialLinks.x);
  const facebookUrl = safeExternalUrl(settings.socialLinks.facebook);

  return (
    <footer className="bg-emerald text-ivory">
      <div className="container-page py-12 sm:py-14">
        {/* Five clear, balanced sections: PawNest, Explore, Customer Support, Legal & Policies, Contact.
            Desktop/tablet show all columns; mobile collapses link groups into accordions. */}
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-8 lg:grid-cols-[1.35fr_0.85fr_0.95fr_1.05fr_1.25fr] lg:gap-7">
          {/* 1. PawNest */}
          <div className="min-w-0 pb-4 sm:col-span-2 sm:pb-0 lg:col-span-1">
            <Link to="/" className={`inline-flex items-center gap-3 ${FOCUS_RING}`}>
              <BrandMark tone="light" className="h-10 w-10 shrink-0" />
              <span className="flex flex-col leading-none">
                <span className="font-editorial text-[21px] tracking-tight text-ivory">
                  {settings.storeName || 'PawNest'}
                </span>
                <span className="mt-1 text-[9px] font-medium uppercase tracking-[0.2em] text-gold-soft">
                  {L({ en: 'Al Hofuf · Al Ahsa', ar: 'الهفوف · الأحساء' })}
                </span>
              </span>
            </Link>
            <p className="mt-3.5 max-w-xs text-[12px] leading-relaxed text-ivory/70">
              {t('footer.tagline')}
            </p>
            {(tiktokUrl || snapchatUrl || instagramUrl || xUrl || facebookUrl) && (
              <div className="mt-4">
                <h3 id="footer-follow-title" className="eyebrow !text-gold-soft">
                  {t('footer.followTitle')}
                </h3>
                {(tiktokUrl || snapchatUrl || instagramUrl) && (
                  <div
                    className="mt-2 flex flex-wrap items-center gap-2"
                    role="group"
                    aria-labelledby="footer-follow-title"
                  >
                    {tiktokUrl && (
                      <a
                        href={tiktokUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t('footer.followTiktok')}
                        className={SOCIAL_ICON_LINK}
                      >
                        <TikTokIcon className="h-[18px] w-[18px]" />
                      </a>
                    )}
                    {snapchatUrl && (
                      <a
                        href={snapchatUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t('footer.followSnapchat')}
                        className={SOCIAL_ICON_LINK}
                      >
                        <SnapchatIcon className="h-[18px] w-[18px]" />
                      </a>
                    )}
                    {instagramUrl && (
                      <a
                        href={instagramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t('footer.followInstagram')}
                        className={SOCIAL_ICON_LINK}
                      >
                        <InstagramIcon className="h-[18px] w-[18px]" />
                      </a>
                    )}
                  </div>
                )}
                {(xUrl || facebookUrl) && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-ivory/75">
                    {xUrl && (
                      <a
                        href={xUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`underline-offset-4 hover:underline ${FOCUS_RING}`}
                      >
                        X
                      </a>
                    )}
                    {facebookUrl && (
                      <a
                        href={facebookUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`underline-offset-4 hover:underline ${FOCUS_RING}`}
                      >
                        Facebook
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Explore */}
          <FooterAccordionGroup
            id="explore"
            title={L({ en: 'Explore', ar: 'تصفح' })}
            isOpen={openGroup === 'explore'}
            onToggle={toggleGroup}
          >
            <ul className="space-y-2 text-[12px] text-ivory/75">
              <li><Link to="/" className={FOCUS_RING}>{L({ en: 'Home', ar: 'الرئيسية' })}</Link></li>
              <li><Link to="/shop" className={FOCUS_RING}>{t('nav.shop')}</Link></li>
              <li><Link to="/about" className={FOCUS_RING}>{t('nav.about')}</Link></li>
              <li><Link to="/contact" className={FOCUS_RING}>{t('nav.contact')}</Link></li>
              <li><Link to="/about#faq" className={FOCUS_RING}>{t('footer.faq')}</Link></li>
            </ul>
          </FooterAccordionGroup>

          {/* 3. Customer Support */}
          <FooterAccordionGroup
            id="support"
            title={L({ en: 'Customer Support', ar: 'دعم العملاء' })}
            isOpen={openGroup === 'support'}
            onToggle={toggleGroup}
          >
            <ul className="space-y-2 text-[12px] text-ivory/75">
              <li><Link to="/contact" className={FOCUS_RING}>{t('nav.contact')}</Link></li>
              <li>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={FOCUS_RING}
                >
                  {L({ en: 'WhatsApp Support', ar: 'دعم واتساب' })}
                </a>
              </li>
              <li>
                <Link to="/cart" className={FOCUS_RING}>
                  {L({ en: 'Order Support', ar: 'دعم الطلبات' })}
                </Link>
              </li>
              <li>
                <Link to="/complaints" className={FOCUS_RING}>
                  {L({ en: 'Complaints & Support', ar: 'الشكاوى والدعم' })}
                </Link>
              </li>
            </ul>
          </FooterAccordionGroup>

          {/* 4. Legal & Policies */}
          <FooterAccordionGroup
            id="legal"
            title={L({ en: 'Legal & Policies', ar: 'السياسات القانونية' })}
            isOpen={openGroup === 'legal'}
            onToggle={toggleGroup}
          >
            <ul className="space-y-2 text-[12px] text-ivory/75">
              {LEGAL_SLUGS.map((slug) => {
                const isPublished = publishedPolicies.some((item) => item.slug === slug);
                return (
                  <li key={slug}>
                    <Link
                      to={LEGAL_ROUTES[slug]}
                      aria-label={
                        isPublished
                          ? L(LEGAL_LABELS[slug])
                          : `${L(LEGAL_LABELS[slug])} — ${L({ en: 'information pending', ar: 'قيد الإعداد' })}`
                      }
                      className={`inline-flex flex-wrap items-center gap-1.5 ${FOCUS_RING}`}
                    >
                      <span>{L(LEGAL_LABELS[slug])}</span>
                      {!isPublished && (
                        <span className="rounded-full border border-ivory/20 px-1.5 py-0.5 text-[9px] leading-none text-ivory/55">
                          {L({ en: 'Pending', ar: 'قريبًا' })}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </FooterAccordionGroup>

          {/* 5. Contact */}
          <FooterAccordionGroup
            id="contact"
            title={t('footer.contactTitle')}
            asNav={false}
            isOpen={openGroup === 'contact'}
            onToggle={toggleGroup}
          >
            <ul className="space-y-2.5 text-[12px] text-ivory/75">
              <li>
                <a href={phoneHref} className={`flex items-center gap-2.5 ${FOCUS_RING}`}>
                  <Phone className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr">{settings.phone}</span>
                </a>
              </li>
              <li>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex items-center gap-2.5 ${FOCUS_RING}`}
                >
                  <WhatsAppIcon className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr">{settings.whatsapp}</span>
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${settings.email || SHOWROOM_EMAIL}`}
                  className={`flex items-center gap-2.5 ${FOCUS_RING}`}
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr" className="truncate">{settings.email || SHOWROOM_EMAIL}</span>
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                <span>{settings.address}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                <span>{settings.openingHours}</span>
              </li>
            </ul>
          </FooterAccordionGroup>
        </div>

        {/* Compact Newsletter + Honest Payment Arrangement Row */}
        <div className="mt-10 grid gap-6 border-t border-ivory/12 pt-7 lg:grid-cols-[1.45fr_1fr]">
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold text-ivory">{t('footer.newsletterTitle')}</h3>
            <p className="mt-1 max-w-md text-[11.5px] leading-relaxed text-ivory/65">
              {t('footer.newsletterDesc')}
            </p>
            <NewsletterForm source="footer" variant="footer" />
          </div>

          <div className="min-w-0">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ivory/60">
              {t('footer.paymentsTitle')}
            </h3>
            <p className="mt-2 max-w-sm text-[11px] leading-relaxed text-ivory/65">
              {t('footer.paymentsNote')}
            </p>
          </div>
        </div>

        {/* Clean Copyright Bar with language switch — no consumer-facing /admin link */}
        <div className="mt-7 flex flex-col items-start justify-between gap-3 border-t border-ivory/12 pt-5 sm:flex-row sm:items-center">
          <p className="text-[10.5px] text-ivory/55">
            © {new Date().getFullYear()} {settings.storeName || 'PawNest'} — {t('footer.rights')}
          </p>
          <div className="flex items-center gap-4">
            <LanguageSwitcher variant="pill" />
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className={`inline-flex items-center gap-1 text-[11px] font-medium text-gold-soft hover:text-ivory ${FOCUS_RING}`}
            >
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
              {t('footer.backToTop')}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
