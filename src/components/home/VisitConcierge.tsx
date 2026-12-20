import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, MapPin, Navigation, Phone, Truck } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { formatSAR } from '../../lib/format';
import { SHOWROOM } from '../../lib/showroom';
import { useStoreSettings } from '../../lib/storeSettings';
import { useDeliveryZoneState } from '../../lib/deliveryZones';
import { activeDeliveryZones, deliveryZoneText } from '../../lib/deliveryZoneRules.mjs';
import { SHOWROOM_MAPS, SHOWROOM_PHONE, waLink, waMessages } from '../../lib/whatsapp';
import SectionHeading from '../ui/SectionHeading';
import WhatsAppIcon from '../ui/WhatsAppIcon';

export default function VisitConcierge() {
  const { t, L, lang } = useLocale();
  const settings = useStoreSettings();
  const zoneState = useDeliveryZoneState();
  const zones = useMemo(() => activeDeliveryZones(zoneState.zones), [zoneState.zones]);
  const phoneHref = `tel:${settings.phone.replace(/[^\d+]/g, '') || SHOWROOM_PHONE}`;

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
                <span className="relative flex h-11 w-11 items-center justify-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gold text-emerald-deep shadow-card">
                    <MapPin className="h-5 w-5" aria-hidden="true" />
                  </span>
                </span>
                <p className="mt-2.5 text-[11px] font-semibold text-ivory">{t('visit.mapLabel')}</p>
                <p className="text-[9.5px] text-ivory/55" dir="ltr">
                  {SHOWROOM.coordinates.lat} · {SHOWROOM.coordinates.lng}
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                <div>
                  <p className="text-[9.5px] uppercase tracking-[0.18em] text-gold-soft">{t('visit.addressTitle')}</p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ivory/85">{settings.address}</p>
                  <p className="mt-1 text-[10.5px] text-ivory/50">{t('visit.parking')}</p>
                </div>
              </div>

              <div className="mt-4 border-t border-ivory/12 pt-4">
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                  <div>
                    <p className="text-[9.5px] uppercase tracking-[0.18em] text-gold-soft">{t('visit.hoursTitle')}</p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-ivory/80">{settings.openingHours}</p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <a
                    href={waLink(waMessages.visit())}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-terracotta px-4 py-2.5 text-[11.5px] font-bold text-ivory shadow-sm transition hover:bg-terracotta/90"
                  >
                    <WhatsAppIcon className="h-4 w-4 shrink-0 text-ivory" aria-hidden="true" />
                    <span>{t('visit.appointmentCta')}</span>
                  </a>

                  <a
                    href={phoneHref}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-ivory/25 bg-emerald-deep/75 px-4 py-2.5 text-[11.5px] font-semibold text-ivory shadow-sm transition hover:border-gold hover:bg-emerald-deep"
                  >
                    <Phone className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    <span>{t('visit.callCta')}</span>
                  </a>

                  <a
                    href={SHOWROOM_MAPS}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-gold/35 bg-emerald-deep/55 px-4 py-2.5 text-[11.5px] font-semibold text-ivory shadow-sm transition hover:border-gold hover:bg-emerald-deep sm:col-span-2"
                  >
                    <Navigation className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    <span>{t('visit.mapCta')}</span>
                  </a>
                </div>
              </div>

              <p className="mt-3 text-[10px] leading-relaxed text-ivory/50">{t('visit.hoursNote')}</p>
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="rounded-[26px] border border-hairline bg-white p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-gold-ink" aria-hidden="true" />
                <h3 className="text-[13px] font-bold text-ink">{t('visit.deliveryTitle')}</h3>
              </div>
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone">{t('visit.deliveryNote')}</p>

              {zoneState.source !== 'live' && (
                <p
                  role="status"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-gold/40 bg-sand/70 px-3 py-2 text-[10px] leading-relaxed text-gold-ink"
                >
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  {zoneState.source === 'cache'
                    ? L({
                        en: 'Showing saved delivery zones. Final delivery fees are confirmed by the shop at checkout.',
                        ar: 'تُعرض مناطق توصيل محفوظة. يؤكد المتجر رسوم التوصيل النهائية عند إتمام الطلب.',
                      })
                    : L({
                        en: 'Showing offline fallback delivery zones. Final delivery fees are confirmed by the shop at checkout.',
                        ar: 'تُعرض مناطق توصيل احتياطية دون اتصال. يؤكد المتجر رسوم التوصيل النهائية عند إتمام الطلب.',
                      })}
                </p>
              )}

              {zones.length === 0 ? (
                <p role="status" className="mt-4 rounded-xl border border-dashed border-hairline bg-ivory/60 p-4 text-[10.5px] leading-relaxed text-stone">
                  {L({
                    en: 'Delivery zones are not available right now. Message us on WhatsApp and the team will confirm delivery.',
                    ar: 'مناطق التوصيل غير متاحة الآن. راسلنا على واتساب وسيؤكد الفريق التوصيل.',
                  })}
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto rounded-xl border border-hairline">
                  <table className="w-full text-[10.5px]">
                    <thead>
                      <tr className="bg-sand text-start text-stone">
                        <th scope="col" className="px-3 py-2 text-start font-semibold">{t('visit.zoneCol')}</th>
                        <th scope="col" className="px-2 py-2 text-start font-semibold">{t('visit.etaCol')}</th>
                        <th scope="col" className="px-3 py-2 text-end font-semibold">{t('visit.feeCol')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {zones.map((zone) => (
                        <tr key={zone.id} className="text-ink/80">
                          <td className="break-words px-3 py-2.5 align-top font-medium">
                            {deliveryZoneText(zone.name, lang)}
                          </td>
                          <td className="break-words px-2 py-2.5 align-top text-stone">
                            {deliveryZoneText(zone.eta, lang)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 align-top text-end">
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
              )}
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
