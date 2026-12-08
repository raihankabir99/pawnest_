import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, Mail, MapPin, Phone } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import {
  SHOWROOM_EMAIL,
  SHOWROOM_PHONE,
  SHOWROOM_PHONE_DISPLAY,
  WHATSAPP_DISPLAY,
  waLink,
  waMessages,
} from '../../lib/whatsapp';
import { SHOWROOM_FOOTER_PILLS } from '../../lib/showroom';
import { isValidEmail, submitNewsletter, type SubmissionTransport } from '../../lib/submissions';
import { pickText } from '../../i18n/localize';
import { track } from '../../lib/analytics';
import BrandMark from '../brand/BrandMark';
import WhatsAppIcon from '../ui/WhatsAppIcon';

const PAYMENTS = ['mada', 'Apple Pay', 'VISA', 'Mastercard'];

export default function Footer() {
  const { t, lang } = useLocale();
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState<SubmissionTransport | null>(null);
  const [error, setError] = useState('');

  // The form captures a real opt-in: it inserts into the shared database when
  // configured, otherwise it says plainly that the address is saved here only.
  const handleSubscribe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setError('footer.emailInvalid');
      return;
    }
    setError('');
    const source = typeof window === 'undefined' ? '/footer' : window.location.pathname;
    void submitNewsletter(email, source).then((result) => {
      setSubscribed(result.transport);
      setEmail('');
      track('newsletter_subscribe', { transport: result.transport });
    });
  };

  return (
    <footer className="bg-emerald text-ivory">
      <div className="container-page py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
          <div>
            <Link to="/" className="inline-flex items-center gap-3">
              <BrandMark tone="light" className="h-11 w-11" />
              <span className="flex flex-col leading-none">
                <span className="font-editorial text-[21px] tracking-tight text-ivory">PawNest</span>
                <span className="mt-1.5 text-[9px] font-medium uppercase tracking-[0.2em] text-gold-soft">
                  Al Hofuf · Al Ahsa
                </span>
              </span>
            </Link>
            <p className="mt-4 max-w-xs text-[12px] leading-relaxed text-ivory/65">{t('footer.tagline')}</p>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              {SHOWROOM_FOOTER_PILLS.map((label) => (
                <span
                  key={label}
                  lang={lang}
                  className="whitespace-nowrap rounded-full border border-ivory/15 px-2.5 py-1 text-[10px] leading-none text-ivory/70"
                >
                  {pickText(label, lang)}
                </span>
              ))}
            </div>
          </div>

          <nav aria-label={t('footer.shopTitle')}>
            <h3 className="eyebrow !text-gold-soft">{t('footer.shopTitle')}</h3>
            <ul className="mt-4 space-y-2.5 text-[12px] text-ivory/70">
              <li><Link to="/shop" className="transition hover:text-gold-soft">{t('common.all')} — {t('nav.shop')}</Link></li>
              <li><Link to="/shop?species=aquarium-fish" className="transition hover:text-gold-soft">{t('nav.aquarium')}</Link></li>
              <li><Link to="/shop?species=tortoises" className="transition hover:text-gold-soft">{t('nav.tortoises')}</Link></li>
              <li><Link to="/shop?species=accessories" className="transition hover:text-gold-soft">{t('nav.accessories')}</Link></li>
              <li><Link to="/shop?category=cages-habitats" className="transition hover:text-gold-soft">{t('nav.habitats')}</Link></li>
              <li><Link to="/shop?category=food-nutrition" className="transition hover:text-gold-soft">{t('nav.nutrition')}</Link></li>
            </ul>
          </nav>

          <nav aria-label={t('footer.boutiqueTitle')}>
            <h3 className="eyebrow !text-gold-soft">{t('footer.boutiqueTitle')}</h3>
            <ul className="mt-4 space-y-2.5 text-[12px] text-ivory/70">
              <li><Link to="/birds" className="transition hover:text-gold-soft">{t('nav.birds')}</Link></li>
              <li><Link to="/journal" className="transition hover:text-gold-soft">{t('nav.journal')}</Link></li>
              <li><Link to="/clinics" className="transition hover:text-gold-soft">{t('nav.clinics')}</Link></li>
              <li><Link to="/about" className="transition hover:text-gold-soft">{t('nav.about')}</Link></li>
              <li><Link to="/about#faq" className="transition hover:text-gold-soft">{t('footer.faq')}</Link></li>
              <li><Link to="/contact" className="transition hover:text-gold-soft">{t('nav.contact')}</Link></li>
              <li><Link to="/wishlist" className="transition hover:text-gold-soft">{t('common.wishlist')}</Link></li>
              <li><Link to="/cart" className="transition hover:text-gold-soft">{t('common.cart')}</Link></li>
            </ul>
          </nav>

          <div>
            <h3 className="eyebrow !text-gold-soft">{t('footer.contactTitle')}</h3>
            <ul className="mt-4 space-y-3 text-[12px] text-ivory/70">
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                <span>{t('visit.addressValue')}</span>
              </li>
              <li>
                <a href={`tel:${SHOWROOM_PHONE}`} className="flex items-center gap-2.5 transition hover:text-gold-soft">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr">{SHOWROOM_PHONE_DISPLAY}</span>
                </a>
              </li>
              <li>
                <a href={waLink(waMessages.general())} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 transition hover:text-gold-soft">
                  <WhatsAppIcon className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                  <span dir="ltr">{WHATSAPP_DISPLAY}</span>
                </a>
              </li>
              <li>
                <a href={`mailto:${SHOWROOM_EMAIL}`} className="flex items-center gap-2.5 transition hover:text-gold-soft">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr">{SHOWROOM_EMAIL}</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 grid gap-6 border-t border-ivory/12 pt-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <h3 className="text-[13px] font-bold text-ivory">{t('footer.newsletterTitle')}</h3>
            <p className="mt-1.5 max-w-md text-[11.5px] leading-relaxed text-ivory/60">{t('footer.newsletterDesc')}</p>
            <form onSubmit={handleSubscribe} className="mt-3 flex max-w-md gap-2">
              <label htmlFor="newsletter-email" className="sr-only">
                {t('footer.emailPlaceholder')}
              </label>
              <input
                id="newsletter-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t('footer.emailPlaceholder')}
                className="min-w-0 flex-1 rounded-full border border-ivory/20 bg-ivory/5 px-4 py-2.5 text-[12px] text-ivory placeholder:text-ivory/40 focus:border-gold focus:outline-none"
              />
              <button type="submit" className="btn-gold shrink-0 px-5 py-2.5 text-[11.5px]">
                {t('footer.subscribe')}
              </button>
            </form>
            {error && (
              <p role="alert" className="mt-2 text-[11px] text-gold-soft">
                {t(error)}
              </p>
            )}
            {subscribed && (
              <p role="status" className="mt-2 max-w-md text-[11px] leading-relaxed text-gold-soft">
                {t('footer.subscribed')}
                {subscribed === 'fallback' ? ` — ${t('footer.savedLocally')}` : '.'}
              </p>
            )}
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ivory/55">
              {t('footer.paymentsTitle')}
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {PAYMENTS.map((payment) => (
                <span
                  key={payment}
                  className="flex h-8 items-center rounded-md border border-ivory/15 bg-ivory/95 px-3 text-[10.5px] font-bold text-emerald-deep"
                  aria-label={`${t('footer.paymentsTitle')}: ${payment}`}
                >
                  {payment}
                </span>
              ))}
            </div>
            <p className="mt-2 max-w-sm text-[10px] leading-relaxed text-ivory/45">{t('footer.paymentsNote')}</p>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-ivory/12 pt-5 sm:flex-row sm:items-center">
          <p className="text-[10.5px] text-ivory/45">
            © {new Date().getFullYear()} {'PawNest'} — {t('footer.rights')}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[10.5px] text-ivory/45">
            <span>{t('footer.shipping')}</span>
            <span>{t('footer.privacy')}</span>
            <span>{t('footer.terms')}</span>
            <Link to="/admin" className="transition hover:text-gold-soft">{t('admin.title')}</Link>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="flex items-center gap-1 text-gold-soft transition hover:text-ivory"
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
