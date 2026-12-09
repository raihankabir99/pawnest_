import { Link } from 'react-router-dom';
import {
  Check,
  Clock,
  Compass,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { SHOWROOM } from '../lib/showroom';
import {
  SHOWROOM_EMAIL,
  SHOWROOM_MAPS,
  SHOWROOM_PHONE,
  SHOWROOM_PHONE_DISPLAY,
  waLink,
  waMessages,
} from '../lib/whatsapp';
import { breadcrumbJsonLd, localBusinessJsonLd, useDocumentMeta } from '../lib/meta';
import Arrow from '../components/ui/Arrow';
import PageHero from '../components/ui/PageHero';
import InquiryForm from '../components/forms/InquiryForm';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';

export default function Contact() {
  const { t } = useLocale();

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

  const checklistItems = [
    {
      num: '01',
      title: t('contact.checklist1Title'),
      desc: t('contact.checklist1Desc'),
    },
    {
      num: '02',
      title: t('contact.checklist2Title'),
      desc: t('contact.checklist2Desc'),
    },
    {
      num: '03',
      title: t('contact.checklist3Title'),
      desc: t('contact.checklist3Desc'),
    },
  ];

  return (
    <>
      <PageHero eyebrow={t('contact.eyebrow')} title={t('contact.title')} subtitle={t('contact.subtitle')} />

      <div className="container-page py-8 sm:py-10">
        <div className="grid gap-6 lg:grid-cols-[0.96fr_1.04fr] lg:items-start lg:gap-9">
          <div className="min-w-0 space-y-4">
            <div className="overflow-hidden rounded-[24px] border border-hairline bg-emerald text-ivory">
              <div className="relative h-[205px] overflow-hidden bg-emerald-deep">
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
                  <path
                    d="M-10 150 C 90 118, 160 172, 270 126 S 420 96, 540 138"
                    stroke="rgba(250,248,245,0.2)"
                    strokeWidth="1.2"
                    fill="none"
                  />
                  <path
                    d="M80 -10 C 110 74, 56 128, 96 230"
                    stroke="rgba(250,248,245,0.1)"
                    strokeWidth="1.2"
                    fill="none"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
                  <span className="relative flex h-12 w-12 items-center justify-center">
                    <span className="absolute inset-0 animate-ping rounded-full bg-gold/20" aria-hidden="true" />
                    <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-gold text-emerald-deep">
                      <MapPin className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </span>
                  <p className="mt-2 text-[11.5px] font-semibold">{t('visit.mapLabel')}</p>
                  <p dir="ltr" className="text-[9.5px] tabular-nums text-ivory/55">
                    {SHOWROOM.coordinates.lat} · {SHOWROOM.coordinates.lng}
                  </p>
                </div>
                <a
                  href={SHOWROOM_MAPS}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute end-3 top-3 inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-ivory/95 px-3 py-1.5 text-[10.5px] font-semibold text-emerald-deep transition hover:bg-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <Navigation className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {t('visit.mapCta')}
                </a>
              </div>

              <div className="space-y-4 p-5 sm:p-6">
                <h2 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold-soft">
                  {t('contact.showroomTitle')}
                </h2>

                <div className="space-y-3 text-[12px] leading-relaxed text-ivory/90">
                  <p className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    <span>{t('visit.addressValue')}</span>
                  </p>

                  <p className="flex items-start gap-2.5">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    <span>
                      <span className="block">
                        {t('visit.hoursSatThu')} · <span className="tabular-nums">{t('visit.hoursSatThuValue')}</span>
                      </span>
                      <span className="mt-0.5 block text-ivory/65">
                        {t('visit.hoursFri')} · <span className="tabular-nums">{t('visit.hoursFriValue')}</span>
                      </span>
                    </span>
                  </p>

                  <div className="rounded-2xl border border-ivory/12 bg-emerald-deep/45 px-3.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-gold-soft/90">
                          {t('contact.directLineLabel')}
                        </p>
                        <p dir="ltr" className="mt-0.5 text-[13px] font-bold tabular-nums text-ivory">
                          {SHOWROOM_PHONE_DISPLAY}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={`tel:${SHOWROOM_PHONE}`}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-ivory/20 bg-ivory/10 px-3 py-1.5 text-[11px] font-semibold text-ivory transition hover:border-gold/60 hover:bg-ivory/15"
                        >
                          <Phone className="h-3 w-3 text-gold" aria-hidden="true" />
                          {t('contact.phoneAction')}
                        </a>
                        <a
                          href={waLink(waMessages.general())}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-3 py-1.5 text-[11px] font-semibold text-gold-soft transition hover:bg-gold hover:text-emerald-deep"
                        >
                          <WhatsAppIcon className="h-3 w-3" aria-hidden="true" />
                          {t('contact.whatsappAction')}
                        </a>
                      </div>
                    </div>
                  </div>

                  <a
                    href={`mailto:${SHOWROOM_EMAIL}`}
                    className="flex items-center gap-2.5 text-[12px] text-ivory/85 transition hover:text-gold-soft"
                  >
                    <Mail className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    <span dir="ltr">{SHOWROOM_EMAIL}</span>
                  </a>
                </div>

                <div className="rounded-2xl border border-ivory/12 bg-ivory/5 px-3.5 py-3">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-gold-soft">
                    <Compass className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                    {t('contact.landmarksTitle')}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-ivory/75">
                    {t('contact.landmarksBody')}
                  </p>
                </div>

                <p className="border-t border-ivory/12 pt-3 text-[10.5px] leading-relaxed text-ivory/60">
                  {t('visit.hoursNote')}
                </p>

                <a
                  href={waLink(waMessages.visit())}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-gold px-4 py-2.5 text-[12px] font-bold text-emerald-deep transition hover:bg-gold-soft"
                >
                  <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                  {t('contact.quickWhatsapp')}
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-hairline bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-ink">
                    {t('contact.checklistEyebrow')}
                  </p>
                  <h2 className="mt-1 text-[13.5px] font-bold text-ink">{t('contact.checklistTitle')}</h2>
                </div>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-stone">{t('contact.checklistNote')}</p>
              <ol className="mt-3.5 space-y-3">
                {checklistItems.map((item) => (
                  <li
                    key={item.num}
                    className="flex items-start gap-3 rounded-xl border border-hairline/80 bg-sand/45 px-3.5 py-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-mist text-[10px] font-bold tabular-nums text-emerald"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12px] font-semibold text-ink">{item.title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-stone">{item.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <div className="rounded-2xl border border-hairline bg-white p-5">
                <h2 className="flex items-center gap-2 text-[12.5px] font-bold text-ink">
                  <UserRound className="h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                  {t('contact.responseTime')}
                </h2>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-stone">{t('visit.conciergeDesc')}</p>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-hairline bg-white p-5">
                <div>
                  <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-ink">
                    <Stethoscope className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t('contact.clinicsDirBadge')}
                  </p>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-stone">
                    {t('contact.clinicsDirDesc')}
                  </p>
                </div>
                <Link
                  to="/clinics"
                  className="mt-3 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-emerald/25 bg-ivory px-3.5 py-2 text-[11.5px] font-semibold text-emerald transition hover:border-emerald hover:bg-emerald hover:text-ivory"
                >
                  <span>{t('contact.clinicsDirCta')}</span>
                  <Arrow className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>

          <div className="min-w-0 rounded-[24px] border border-hairline bg-white p-5 sm:p-7">
            <h2 className="text-[17px] font-bold text-ink sm:text-[18px]">{t('contact.formTitle')}</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-stone">{t('contact.formSubtitle')}</p>
            <div className="mt-5">
              <InquiryForm variant="visit" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
