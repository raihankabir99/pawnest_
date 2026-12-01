import { Clock, Mail, MapPin, Navigation, Phone, UserRound } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import {
  SHOWROOM_EMAIL,
  SHOWROOM_MAPS,
  SHOWROOM_PHONE,
  SHOWROOM_PHONE_DISPLAY,
  WHATSAPP_DISPLAY,
  waLink,
  waMessages,
} from '../lib/whatsapp';
import { breadcrumbJsonLd, localBusinessJsonLd, useDocumentMeta } from '../lib/meta';
import PageHero from '../components/ui/PageHero';
import InquiryForm from '../components/forms/InquiryForm';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';

export default function Contact() {
  const { t, L, lang } = useLocale();

  useDocumentMeta({
    title: { en: 'Visit the showroom · Al Hofuf, Al Ahsa · PawNest' },
    description: {
      en: 'Address, opening hours, phone, WhatsApp and map for the PawNest showroom in Al Mazrouyah, Al Hofuf — book a private visit or ask a specialist.',
    },
    path: '/contact',
    image: '/images/salon-interior.jpg',
    jsonLd: [
      localBusinessJsonLd,
      breadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Visit us', path: '/contact' },
      ]),
    ],
  });

  return (
    <>
      <PageHero eyebrow={t('contact.eyebrow')} title={t('contact.title')} subtitle={t('contact.subtitle')} />

      <div className="container-page py-8 sm:py-10">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.05fr] lg:gap-10">
          <div className="space-y-4">
            <div className="overflow-hidden rounded-[24px] border border-hairline bg-emerald text-ivory">
              <div className="relative h-[220px] overflow-hidden bg-emerald-deep">
                <div
                  className="absolute inset-0 opacity-45"
                  style={{
                    backgroundImage:
                      'linear-gradient(90deg, rgba(197,160,89,0.16) 1px, transparent 1px), linear-gradient(0deg, rgba(197,160,89,0.16) 1px, transparent 1px)',
                    backgroundSize: '48px 48px',
                  }}
                  aria-hidden="true"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(60% 60% at 68% 30%, rgba(197,160,89,0.24), transparent 70%), radial-gradient(50% 50% at 22% 78%, rgba(184,107,75,0.2), transparent 70%)',
                  }}
                  aria-hidden="true"
                />
                <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
                  <path d="M-10 150 C 90 118, 160 172, 270 126 S 420 96, 540 138" stroke="rgba(250,248,245,0.2)" strokeWidth="1.2" fill="none" />
                  <path d="M80 -10 C 110 74, 56 128, 96 230" stroke="rgba(250,248,245,0.1)" strokeWidth="1.2" fill="none" />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="relative flex h-12 w-12 items-center justify-center">
                    <span className="absolute inset-0 animate-ping rounded-full bg-gold/20" aria-hidden="true" />
                    <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-gold text-emerald-deep">
                      <MapPin className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </span>
                  <p className="mt-2 text-[11px] font-semibold">{t('visit.mapLabel')}</p>
                  <p className="text-[9.5px] text-ivory/50">26.42° N · 49.59° E</p>
                </div>
                <a
                  href={SHOWROOM_MAPS}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute end-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-ivory/95 px-3 py-1.5 text-[10px] font-semibold text-emerald-deep transition hover:bg-gold"
                >
                  <Navigation className="h-3 w-3" aria-hidden="true" />
                  {t('visit.mapCta')}
                </a>
              </div>

              <div className="space-y-3.5 p-5">
                <h2 className="text-[9.5px] uppercase tracking-[0.2em] text-gold-soft">{t('contact.showroomTitle')}</h2>

                <p className="flex items-start gap-2.5 text-[12px] leading-relaxed text-ivory/85">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  {t('visit.addressValue')}
                </p>
                <p className="flex items-start gap-2.5 text-[12px] text-ivory/85">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span>
                    {t('visit.hoursSatThu')} · {t('visit.hoursSatThuValue')}
                    <span className="mt-0.5 block text-ivory/60">
                      {t('visit.hoursFri')} · {t('visit.hoursFriValue')}
                    </span>
                  </span>
                </p>
                <a href={`tel:${SHOWROOM_PHONE}`} className="flex items-center gap-2.5 text-[12px] text-ivory/85 transition hover:text-gold-soft">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr">{SHOWROOM_PHONE_DISPLAY}</span>
                </a>
                <a href={waLink(waMessages.general())} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 text-[12px] text-ivory/85 transition hover:text-gold-soft">
                  <WhatsAppIcon className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                  <span dir="ltr">{WHATSAPP_DISPLAY}</span>
                </a>
                <a href={`mailto:${SHOWROOM_EMAIL}`} className="flex items-center gap-2.5 text-[12px] text-ivory/85 transition hover:text-gold-soft">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                  <span dir="ltr">{SHOWROOM_EMAIL}</span>
                </a>

                <p className="border-t border-ivory/12 pt-3 text-[10px] leading-relaxed text-ivory/45">
                  {t('visit.hoursNote')}
                </p>

                <a
                  href={waLink(waMessages.visit())}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gold px-4 py-2.5 text-[11.5px] font-bold text-emerald-deep transition hover:bg-gold-soft"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('contact.quickWhatsapp')}
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-hairline bg-white p-5">
              <h2 className="flex items-center gap-2 text-[12.5px] font-bold text-ink">
                <UserRound className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
                {t('contact.responseTime')}
              </h2>
              <p className="mt-1.5 text-[11px] leading-relaxed text-stone">{t('visit.conciergeDesc')}</p>
            </div>
          </div>

          <div className="rounded-[24px] border border-hairline bg-white p-5 sm:p-7">
            <h2 className="text-[16px] font-bold text-ink">{t('contact.formTitle')}</h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-stone">{t('contact.subtitle')}</p>
            <div className="mt-5">
              <InquiryForm variant="visit" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
