import { Link } from 'react-router-dom';
import { ArrowUp, Clock, Mail, MapPin, Phone } from 'lucide-react';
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

const FOCUS_RING =
  'rounded-sm transition hover:text-gold-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-emerald';

export default function Footer() {
  const { t, L } = useLocale();
  const settings = useStoreSettings();
  const publishedPolicies = usePublishedLegalPolicies();

  const phoneHref = `tel:${settings.phone.replace(/[^\d+]/g, '') || SHOWROOM_PHONE}`;
  const whatsappHref = settings.whatsapp.replace(/\D/g, '')
    ? `https://wa.me/${toWhatsAppNumber(settings.whatsapp)}?text=${encodeURIComponent(waMessages.general())}`
    : waLink(waMessages.general());
  const socialLinks = Object.entries(settings.socialLinks).filter(([, url]) => Boolean(url.trim()));

  return (
    <footer className="bg-emerald text-ivory">
      <div className="container-page py-12 sm:py-14">
        {/* Five clear, balanced sections: PawNest, Explore, Customer Support, Legal & Policies, Contact */}
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.35fr_0.85fr_0.95fr_1.05fr_1.25fr] lg:gap-7">
          {/* 1. PawNest */}
          <div className="min-w-0 sm:col-span-2 lg:col-span-1">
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
            {socialLinks.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-ivory/75">
                {socialLinks.map(([key, url]) => (
                  <a
                    key={key}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`capitalize underline-offset-4 hover:underline ${FOCUS_RING}`}
                  >
                    {key === 'x' ? 'X' : key}
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* 2. Explore */}
          <nav aria-label={L({ en: 'Explore', ar: 'تصفح' })} className="min-w-0">
            <h3 className="eyebrow !text-gold-soft">{L({ en: 'Explore', ar: 'تصفح' })}</h3>
            <ul className="mt-3.5 space-y-2 text-[12px] text-ivory/75">
              <li><Link to="/" className={FOCUS_RING}>{L({ en: 'Home', ar: 'الرئيسية' })}</Link></li>
              <li><Link to="/shop" className={FOCUS_RING}>{t('nav.shop')}</Link></li>
              <li><Link to="/about" className={FOCUS_RING}>{t('nav.about')}</Link></li>
              <li><Link to="/contact" className={FOCUS_RING}>{t('nav.contact')}</Link></li>
              <li><Link to="/about#faq" className={FOCUS_RING}>{t('footer.faq')}</Link></li>
            </ul>
          </nav>

          {/* 3. Customer Support */}
          <nav aria-label={L({ en: 'Customer Support', ar: 'دعم العملاء' })} className="min-w-0">
            <h3 className="eyebrow !text-gold-soft">
              {L({ en: 'Customer Support', ar: 'دعم العملاء' })}
            </h3>
            <ul className="mt-3.5 space-y-2 text-[12px] text-ivory/75">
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
          </nav>

          {/* 4. Legal & Policies */}
          <nav aria-label={L({ en: 'Legal & Policies', ar: 'السياسات القانونية' })} className="min-w-0">
            <h3 className="eyebrow !text-gold-soft">
              {L({ en: 'Legal & Policies', ar: 'السياسات القانونية' })}
            </h3>
            <ul className="mt-3.5 space-y-2 text-[12px] text-ivory/75">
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
          </nav>

          {/* 5. Contact */}
          <div className="min-w-0">
            <h3 className="eyebrow !text-gold-soft">{t('footer.contactTitle')}</h3>
            <ul className="mt-3.5 space-y-2.5 text-[12px] text-ivory/75">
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
          </div>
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

        {/* Clean Copyright Bar — no consumer-facing /admin link */}
        <div className="mt-7 flex flex-col items-start justify-between gap-3 border-t border-ivory/12 pt-5 sm:flex-row sm:items-center">
          <p className="text-[10.5px] text-ivory/55">
            © {new Date().getFullYear()} {settings.storeName || 'PawNest'} — {t('footer.rights')}
          </p>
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
    </footer>
  );
}
