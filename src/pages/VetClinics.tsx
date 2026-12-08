import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Clock, ExternalLink, MapPin, Phone, ShieldAlert, Stethoscope } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { useVetClinics } from '../lib/clinicsStore';
import { formatDate } from '../lib/format';
import { sanitizeMapsUrl } from '../lib/promotions';
import { useDocumentMeta } from '../lib/meta';
import { waLink } from '../lib/whatsapp';
import PageHero from '../components/ui/PageHero';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';

export default function VetClinics() {
  const { L } = useLocale();
  const clinics = useVetClinics();
  const [cityFilter, setCityFilter] = useState('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  useDocumentMeta({
    title: {
      en: 'Veterinary Clinics Directory · PawNest',
      ar: 'دليل العيادات البيطرية المعتمدة · PawNest',
    },
    description: {
      en: 'Admin-verified avian and exotic veterinary clinics directory with address, contact phone, and map directions.',
    },
    path: '/clinics',
  });

  const activeClinics = useMemo(() => clinics.filter((clinic) => clinic.active), [clinics]);

  const cities = useMemo(
    () => Array.from(new Set(activeClinics.map((c) => c.city).filter(Boolean))),
    [activeClinics],
  );

  const visibleClinics = useMemo(
    () =>
      activeClinics.filter((clinic) => {
        if (cityFilter !== 'all' && clinic.city !== cityFilter) return false;
        if (verifiedOnly && !clinic.verified) return false;
        return true;
      }),
    [activeClinics, cityFilter, verifiedOnly],
  );

  return (
    <>
      <PageHero
        eyebrow={L({ en: 'Veterinary Network', ar: 'الشبكة البيطرية' })}
        title={L({ en: 'Veterinary Clinics Directory', ar: 'دليل العيادات البيطرية' })}
        subtitle={L({
          en: 'Verified avian, aquatic, and exotic veterinary clinics curated directly by our team — never auto-filled or fabricated.',
          ar: 'عيادات بيطرية للطيور والأحياء المائية والزواحف تُراجع وتُوثّق يدويًا من فريقنا دون أي بيانات تلقائية أو وهمية.',
        })}
      />

      <div className="container-page py-8 sm:py-10">
        {activeClinics.length > 0 && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCityFilter('all')}
                className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold transition ${
                  cityFilter === 'all' ? 'bg-emerald text-ivory' : 'bg-sand text-stone hover:text-emerald'
                }`}
              >
                {L({ en: 'All cities', ar: 'كل المدن' })}
              </button>
              {cities.map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => setCityFilter(city)}
                  className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold transition ${
                    cityFilter === city ? 'bg-emerald text-ivory' : 'bg-sand text-stone hover:text-emerald'
                  }`}
                >
                  {city}
                </button>
              ))}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[11.5px] font-medium text-ink">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(event) => setVerifiedOnly(event.target.checked)}
                className="h-4 w-4 accent-emerald"
              />
              {L({ en: 'Verified clinics only', ar: 'العيادات الموثّقة فقط' })}
            </label>
          </div>
        )}

        {visibleClinics.length === 0 ? (
          <div className="rounded-[24px] border border-hairline bg-white px-6 py-14 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sand text-emerald">
              <Stethoscope className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-[17px] font-bold text-ink">
              {L({
                en: 'No clinics listed yet',
                ar: 'لا توجد عيادات منشورة بعد',
              })}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-[12.5px] leading-relaxed text-stone">
              {L({
                en: 'PawNest only publishes clinics after verifying address, avian/exotic expertise, and direct contact details. Reach our care desk for immediate guidance.',
                ar: 'تنشر PawNest العيادات فقط بعد التحقق من العنوان والتخصص وبيانات التواصل المباشرة. تواصل مع مكتب العناية لأي استشارة عاجلة.',
              })}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <a
                href={waLink('Hello PawNest, I need advice finding an avian or exotic veterinary clinic.')}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-whatsapp"
              >
                <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                {L({ en: 'Ask Care Desk', ar: 'اسأل مكتب العناية' })}
              </a>
              <Link to="/admin" className="btn-outline">
                {L({ en: 'Staff Admin Portal', ar: 'بوابة الإدارة' })}
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleClinics.map((clinic) => {
              const safeMaps = sanitizeMapsUrl(clinic.mapsUrl);
              return (
                <article
                  key={clinic.id}
                  className="flex flex-col rounded-[22px] border border-hairline bg-white p-5 transition duration-300 hover:border-gold/50 hover:shadow-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gold-ink">
                      {clinic.city}
                    </span>
                    {clinic.verified ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-mist px-2.5 py-1 text-[10px] font-bold text-emerald">
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {L({ en: 'Verified', ar: 'موثّقة' })}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-sand px-2.5 py-1 text-[10px] font-semibold text-stone">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        {L({ en: 'Not Verified', ar: 'غير موثّقة بعد' })}
                      </span>
                    )}
                  </div>

                  <h2 className="mt-2 text-[16px] font-bold leading-snug text-ink">{clinic.name}</h2>

                  {clinic.verified && clinic.verifiedAt && (
                    <p className="mt-0.5 text-[10px] text-emerald">
                      {L({ en: 'Verified on', ar: 'تم التوثيق في' })} {formatDate(clinic.verifiedAt)}
                    </p>
                  )}

                  {clinic.description && (
                    <p className="mt-2 text-[12px] leading-relaxed text-stone">{clinic.description}</p>
                  )}

                  <div className="mt-4 space-y-2 border-t border-hairline pt-3 text-[11.5px] text-ink/85">
                    <p className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                      <span>{clinic.address}</span>
                    </p>
                    {clinic.openingHours && (
                      <p className="flex items-start gap-2">
                        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                        <span>{clinic.openingHours}</span>
                      </p>
                    )}
                    {clinic.phone && (
                      <p className="flex items-center gap-2">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                        <a href={`tel:${clinic.phone}`} dir="ltr" className="font-semibold text-emerald hover:underline">
                          {clinic.phone}
                        </a>
                      </p>
                    )}
                  </div>

                  {clinic.services.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-1.5">
                      {clinic.services.map((service) => (
                        <li
                          key={service}
                          className="rounded-full bg-sand px-2.5 py-1 text-[10px] font-medium text-ink"
                        >
                          {service}
                        </li>
                      ))}
                    </ul>
                  )}

                  {safeMaps && (
                    <a
                      href={safeMaps}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-outline mt-5 w-full justify-center text-[11.5px]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      {L({ en: 'Google Maps Directions', ar: 'الاتجاهات عبر خرائط جوجل' })}
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
