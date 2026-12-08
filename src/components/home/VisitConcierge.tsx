import { Link } from 'react-router-dom';
import { Clock, MapPin, Navigation, Phone, Truck } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { deliveryZones } from '../../data/content';
import { formatSAR } from '../../lib/format';
import { SHOWROOM_MAPS, SHOWROOM_PHONE, waLink, waMessages } from '../../lib/whatsapp';
import SectionHeading from '../ui/SectionHeading';
import WhatsAppIcon from '../ui/WhatsAppIcon';

export default function VisitConcierge() {
  const { t, L, lang } = useLocale();

  return (
    <section className="bg-ivory py-16 sm:py-20">
      <div className="container-page">
        <SectionHeading
          eyebrow={t('visit.eyebrow')}
          title={t('visit.title')}
          subtitle={t('visit.subtitle')}
        />

        <div className="mt-9 grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="overflow-hidden rounded-[26px] border border-hairline bg-emerald text-ivory">
            <div className="relative h-[190px] overflow-hidden bg-emerald-deep">
              <div
                className="absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    'linear-gradient(90deg, rgba(197,160,89,0.16) 1px, transparent 1px), linear-gradient(0deg, rgba(197,160,89,0.16) 1px, transparent 1px)',
                  backgroundSize: '46px 46px',
                }}
                aria-hidden="true"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(60% 60% at 70% 30%, rgba(197,160,89,0.22), transparent 70%), radial-gradient(50% 50% at 20% 80%, rgba(184,107,75,0.18), transparent 70%)',
                }}
                aria-hidden="true"
              />
              <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
                <path d="M-10 140 C 90 110, 150 165, 260 120 S 400 90, 520 130" stroke="rgba(250,248,245,0.22)" strokeWidth="1.2" fill="none" />
                <path d="M60 -10 C 90 70, 40 120, 80 200" stroke="rgba(250,248,245,0.12)" strokeWidth="1.2" fill="none" />
                <path d="M200 -10 C 230 60, 190 130, 240 210" stroke="rgba(250,248,245,0.12)" strokeWidth="1.2" fill="none" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="relative flex h-12 w-12 items-center justify-center">
                  <span className="absolute inset-0 animate-ping rounded-full bg-gold/20" aria-hidden="true" />
                  <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-gold text-emerald-deep">
                    <MapPin className="h-5 w-5" aria-hidden="true" />
                  </span>
                </span>
                <p className="mt-2.5 text-[11px] font-semibold text-ivory">{t('visit.mapLabel')}</p>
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

            <div className="p-5 sm:p-6">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                <div>
                  <p className="text-[9.5px] uppercase tracking-[0.18em] text-gold-soft">{t('visit.addressTitle')}</p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ivory/85">{t('visit.addressValue')}</p>
                  <p className="mt-1 text-[10.5px] text-ivory/50">{t('visit.parking')}</p>
                </div>
              </div>

              <div className="mt-4 border-t border-ivory/12 pt-4">
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                  <div>
                    <p className="text-[9.5px] uppercase tracking-[0.18em] text-gold-soft">{t('visit.hoursTitle')}</p>
                    <p className="mt-1 text-[11.5px] text-ivory/80">
                      {t('visit.hoursSatThu')} · {t('visit.hoursSatThuValue')}
                    </p>
                    <p className="text-[11.5px] text-ivory/80">
                      {t('visit.hoursFri')} · {t('visit.hoursFriValue')}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <a
                    href={waLink(waMessages.visit())}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#A82006] px-4 py-3 text-[11.5px] font-bold text-ivory shadow-sm transition hover:bg-[#8F1A05]"
                  >
                    <WhatsAppIcon className="h-4 w-4 shrink-0 text-ivory" aria-hidden="true" />
                    <span>{t('visit.appointmentCta')}</span>
                  </a>

                  <a
                    href={`tel:${SHOWROOM_PHONE}`}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-ivory/25 bg-[#141816]/90 px-4 py-3 text-[11.5px] font-semibold text-ivory shadow-sm transition hover:border-gold hover:bg-[#1C221F]"
                  >
                    <Phone className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    <span>{t('visit.callCta')}</span>
                  </a>

                  <a
                    href={SHOWROOM_MAPS}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-gold/30 bg-[#0A2C22] px-4 py-3 text-[11.5px] font-semibold text-ivory shadow-sm transition hover:border-gold hover:bg-[#0E3B2E]"
                  >
                    <Navigation className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    <span>{t('visit.mapCta')}</span>
                  </a>

                  <a
                    href={SHOWROOM_MAPS}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-ivory/25 bg-[#141816]/90 px-4 py-3 text-[11.5px] font-semibold text-ivory shadow-sm transition hover:border-gold hover:bg-[#1C221F]"
                  >
                    <MapPin className="h-4 w-4 shrink-0 text-terracotta" aria-hidden="true" />
                    <span>Google Maps</span>
                  </a>
                </div>
              </div>

              <p className="mt-3 text-[10px] leading-relaxed text-ivory/45">{t('visit.hoursNote')}</p>
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="rounded-[26px] border border-hairline bg-white p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-gold-ink" aria-hidden="true" />
                <h3 className="text-[13px] font-bold text-ink">{t('visit.deliveryTitle')}</h3>
              </div>
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone">{t('visit.deliveryNote')}</p>

              <div className="mt-4 overflow-hidden rounded-xl border border-hairline">
                <table className="w-full text-[10.5px]">
                  <thead>
                    <tr className="bg-sand text-start text-stone">
                      <th scope="col" className="px-3 py-2 text-start font-semibold">{t('visit.zoneCol')}</th>
                      <th scope="col" className="px-2 py-2 text-start font-semibold">{t('visit.etaCol')}</th>
                      <th scope="col" className="px-3 py-2 text-end font-semibold">{t('visit.feeCol')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {deliveryZones.map((zone) => (
                      <tr key={zone.id} className="text-ink/80">
                        <td className="px-3 py-2.5 font-medium">{L(zone.name)}</td>
                        <td className="px-2 py-2.5 text-stone">{L(zone.eta)}</td>
                        <td className="px-3 py-2.5 text-end">
                          <span className="font-semibold tabular-nums text-emerald">{formatSAR(zone.fee)}</span>
                          <span className="mt-0.5 block text-[9px] text-stone">
                            {t('visit.freeOver')} {formatSAR(zone.freeOver)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between rounded-[26px] border border-gold/35 bg-sand p-5 sm:p-6">
              <div>
                <h3 className="text-[13px] font-bold text-emerald">{t('visit.conciergeTitle')}</h3>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-stone">{t('visit.conciergeDesc')}</p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <a
                  href={waLink(waMessages.general())}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-whatsapp px-5 py-2.5 text-[11px]"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('visit.whatsappCta')}
                </a>
                <Link to="/contact" className="text-[11px] font-semibold text-emerald underline decoration-gold/50 underline-offset-4">
                  {t('nav.bookVisit')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
