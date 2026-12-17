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
import { SHOWROOM_FOOTER_PILLS } from '../../lib/showroom';
import { pickText } from '../../i18n/localize';
import NewsletterForm from '../newsletter/NewsletterForm';
import BrandMark from '../brand/BrandMark';
import WhatsAppIcon from '../ui/WhatsAppIcon';

export default function Footer() {
  const { t, lang } = useLocale();
  const settings = useStoreSettings();
  const phoneHref = `tel:${settings.phone.replace(/[^\d+]/g, '') || SHOWROOM_PHONE}`;
  const whatsappHref = settings.whatsapp.replace(/\D/g, '')
    ? `https://wa.me/${toWhatsAppNumber(settings.whatsapp)}?text=${encodeURIComponent(waMessages.general())}`
    : waLink(waMessages.general());
  const socialLinks = Object.entries(settings.socialLinks).filter(([, url]) => Boolean(url.trim()));

  return (
    <footer className="bg-emerald text-ivory">
      <div className="container-page py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
          <div>
            <Link to="/" className="inline-flex items-center gap-3">
              <BrandMark tone="light" className="h-11 w-11" />
              <span className="flex flex-col leading-none">
                <span className="font-editorial text-[21px] tracking-tight text-ivory">{settings.storeName || 'PawNest'}</span>
                <span className="mt-1.5 text-[9px] font-medium uppercase tracking-[0.2em] text-gold-soft">
                  Al Hofuf · Al Ahsa
                </span>
              </span>
            </Link>
            <p className="mt-4 max-w-xs text-[12px] leading-relaxed text-ivory/65">{t('footer.tagline')}</p>

            {socialLinks.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ivory/70">
                {socialLinks.map(([key, url]) => (
                  <a
                    key={key}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="capitalize underline-offset-4 transition hover:text-gold-soft hover:underline"
                  >
                    {key === 'x' ? 'X' : key}
                  </a>
                ))}
              </div>
            )}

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
              <li><Link to="/gallery" className="transition hover:text-gold-soft">{t('nav.gallery')}</Link></li>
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
                <span>{settings.address}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                <span>{settings.openingHours}</span>
              </li>
              <li>
                <a href={phoneHref} className="flex items-center gap-2.5 transition hover:text-gold-soft">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr">{settings.phone}</span>
                </a>
              </li>
              <li>
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 transition hover:text-gold-soft">
                  <WhatsAppIcon className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                  <span dir="ltr">{settings.whatsapp}</span>
                </a>
              </li>
              <li>
                <a href={`mailto:${settings.email || SHOWROOM_EMAIL}`} className="flex items-center gap-2.5 transition hover:text-gold-soft">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr">{settings.email || SHOWROOM_EMAIL}</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 grid gap-6 border-t border-ivory/12 pt-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <h3 className="text-[13px] font-bold text-ivory">{t('footer.newsletterTitle')}</h3>
            <p className="mt-1.5 max-w-md text-[11.5px] leading-relaxed text-ivory/60">{t('footer.newsletterDesc')}</p>
            <NewsletterForm source="footer" variant="footer" />
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ivory/55">
              {t('footer.paymentsTitle')}
            </h3>
            <p className="mt-2 max-w-sm text-[10.5px] leading-relaxed text-ivory/60">{t('footer.paymentsNote')}</p>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-ivory/12 pt-5 sm:flex-row sm:items-center">
          <p className="text-[10.5px] text-ivory/45">
            © {new Date().getFullYear()} {settings.storeName || 'PawNest'} — {t('footer.rights')}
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
