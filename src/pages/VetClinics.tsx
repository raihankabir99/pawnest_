import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Stethoscope,
  X,
} from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import {
  CLINIC_SPECIALTY_CATEGORIES,
  buildExternalMapsSearchUrl,
  filterPublicClinics,
  isClinicPubliclyVisible,
} from '../lib/clinicRules.mjs';
import { pullVetClinics, useVetClinicsState } from '../lib/clinicsStore';
import { formatDate } from '../lib/format';
import { useDocumentMeta } from '../lib/meta';
import { sanitizeMapsUrl } from '../lib/promotions';
import { waLink } from '../lib/whatsapp';
import type { ClinicSpecialtyCategory } from '../types';
import PageHero from '../components/ui/PageHero';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';

export default function VetClinics() {
  const { L, t } = useLocale();
  const { clinics, loading, error } = useVetClinicsState();

  const [query, setQuery] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [areaFilter, setAreaFilter] = useState('all');
  const [specialtyFilter, setSpecialtyFilter] = useState<ClinicSpecialtyCategory | 'all'>('all');

  useDocumentMeta({
    title: {
      en: 'Verified Veterinary Clinics · PawNest',
      ar: 'دليل العيادات البيطرية الموثّقة · PawNest',
    },
    description: {
      en: 'Admin-verified avian, aquatic, and exotic veterinary clinics directory with verified address, contact phone, and map directions.',
    },
    path: '/clinics',
  });

  // Strict public visibility gate: active === true AND verified === true AND verificationStatus === 'verified' AND not expired.
  const publishedVerifiedClinics = useMemo(
    () => clinics.filter((clinic) => isClinicPubliclyVisible(clinic)),
    [clinics],
  );

  const cities = useMemo(
    () => Array.from(new Set(publishedVerifiedClinics.map((c) => c.city).filter(Boolean))).sort(),
    [publishedVerifiedClinics],
  );

  const areas = useMemo(() => {
    const scoped =
      cityFilter === 'all'
        ? publishedVerifiedClinics
        : publishedVerifiedClinics.filter((c) => c.city === cityFilter);
    return Array.from(
      new Set(scoped.map((c) => c.area?.trim()).filter((v): v is string => Boolean(v))),
    ).sort();
  }, [publishedVerifiedClinics, cityFilter]);

  const effectiveAreaFilter = areas.includes(areaFilter) ? areaFilter : 'all';

  const visibleClinics = useMemo(
    () =>
      filterPublicClinics(publishedVerifiedClinics, {
        query,
        city: cityFilter,
        area: effectiveAreaFilter,
        specialty: specialtyFilter,
      }),
    [publishedVerifiedClinics, query, cityFilter, effectiveAreaFilter, specialtyFilter],
  );

  const hasActiveFilters =
    Boolean(query.trim()) ||
    cityFilter !== 'all' ||
    effectiveAreaFilter !== 'all' ||
    specialtyFilter !== 'all';

  const resetFilters = () => {
    setQuery('');
    setCityFilter('all');
    setAreaFilter('all');
    setSpecialtyFilter('all');
  };

  const externalMapsUrl = buildExternalMapsSearchUrl({
    query: query.trim(),
    city: cityFilter === 'all' ? '' : cityFilter,
    area: effectiveAreaFilter === 'all' ? '' : effectiveAreaFilter,
  });

  return (
    <>
      <PageHero
        eyebrow={t('clinics.eyebrow')}
        title={t('clinics.title')}
        subtitle={t('clinics.subtitle')}
      />

      <div className="container-page py-8 sm:py-10">
        {error && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-terracotta/30 bg-terracotta/5 px-4 py-3 text-[12px] text-terracotta"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">{t('clinics.errorTitle')}</p>
                <p className="mt-0.5 text-[11px] opacity-90">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void pullVetClinics(false)}
              disabled={loading}
              className="btn-outline border-terracotta/40 px-3.5 py-1.5 text-[11px] text-terracotta"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              {t('clinics.retry')}
            </button>
          </div>
        )}

        {publishedVerifiedClinics.length > 0 && (
          <div className="mb-6 space-y-3 rounded-2xl border border-hairline bg-white p-4">
            <div className="grid gap-3 md:grid-cols-12">
              <div className="relative md:col-span-5">
                <Search
                  className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('clinics.searchPlaceholder')}
                  aria-label={t('clinics.searchLabel')}
                  className="input-field h-10 ps-9 pe-8 text-[12px]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label={t('common.clearAll')}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="md:col-span-2">
                <select
                  value={cityFilter}
                  onChange={(event) => {
                    setCityFilter(event.target.value);
                    setAreaFilter('all');
                  }}
                  aria-label={t('clinics.allCities')}
                  className="input-field h-10 py-1.5 text-[12px]"
                >
                  <option value="all">{t('clinics.allCities')}</option>
                  {cities.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <select
                  value={effectiveAreaFilter}
                  onChange={(event) => setAreaFilter(event.target.value)}
                  disabled={areas.length === 0}
                  aria-label={t('clinics.allAreas')}
                  className="input-field h-10 py-1.5 text-[12px] disabled:opacity-60"
                >
                  <option value="all">{t('clinics.allAreas')}</option>
                  {areas.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={specialtyFilter}
                  onChange={(event) =>
                    setSpecialtyFilter(event.target.value as ClinicSpecialtyCategory | 'all')
                  }
                  aria-label={t('clinics.allSpecialties')}
                  className="input-field h-10 py-1.5 text-[12px]"
                >
                  <option value="all">{t('clinics.allSpecialties')}</option>
                  {CLINIC_SPECIALTY_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {t(`clinics.specialties.${category}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2.5 text-[11px] text-stone">
              <span className="tabular-nums font-medium text-emerald">
                {t('clinics.resultsCount', { count: visibleClinics.length })}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-semibold text-emerald underline underline-offset-4 hover:text-gold-ink"
                >
                  {t('clinics.resetFilters')}
                </button>
              )}
            </div>
          </div>
        )}

        {loading && publishedVerifiedClinics.length === 0 ? (
          <div className="rounded-[24px] border border-hairline bg-white px-6 py-14 text-center">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-emerald" aria-hidden="true" />
            <p className="mt-3 text-[13px] font-medium text-stone">{t('clinics.loading')}</p>
          </div>
        ) : visibleClinics.length === 0 ? (
          <div className="rounded-[24px] border border-hairline bg-white px-6 py-14 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sand text-emerald">
              <Stethoscope className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-[17px] font-bold text-ink">
              {hasActiveFilters ? t('clinics.emptyFilteredTitle') : t('clinics.emptyTitle')}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-[12.5px] leading-relaxed text-stone">
              {hasActiveFilters ? t('clinics.emptyFilteredBody') : t('clinics.emptyBody')}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {hasActiveFilters && (
                <button type="button" onClick={resetFilters} className="btn-outline">
                  {t('clinics.resetFilters')}
                </button>
              )}
              <a
                href={waLink('Hello PawNest, I need advice finding an avian or exotic veterinary clinic.')}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-whatsapp"
              >
                <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                {t('clinics.askCareDesk')}
              </a>
              <a
                href={externalMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-outline"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                {t('clinics.externalCta')}
              </a>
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
                      {clinic.area ? `${clinic.city} · ${clinic.area}` : clinic.city}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-mist px-2.5 py-1 text-[10px] font-bold text-emerald">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('clinics.verifiedBadge')}
                    </span>
                  </div>

                  <h2 className="mt-2 text-[16px] font-bold leading-snug text-ink">{clinic.name}</h2>

                  {clinic.verifiedAt && (
                    <p className="mt-0.5 text-[10px] font-medium text-emerald">
                      {t('clinics.verifiedOn')} {formatDate(clinic.verifiedAt)}
                    </p>
                  )}

                  {clinic.specialties.length > 0 && (
                    <ul className="mt-2.5 flex flex-wrap gap-1.5">
                      {clinic.specialties.map((specialty) => (
                        <li
                          key={specialty}
                          className="rounded-full border border-emerald/20 bg-emerald-mist/60 px-2.5 py-0.5 text-[10px] font-semibold text-emerald"
                        >
                          {t(`clinics.specialties.${specialty}`)}
                        </li>
                      ))}
                    </ul>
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
                        <a
                          href={`tel:${clinic.phone}`}
                          dir="ltr"
                          className="font-semibold text-emerald hover:underline"
                        >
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
                    <div className="mt-auto pt-5">
                      <a
                        href={safeMaps}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-outline w-full justify-center text-[11.5px]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('clinics.directionsCta')}
                      </a>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Clear external unverified fallback disclaimer */}
        <aside
          aria-label={L({ en: 'External Google Maps search fallback', ar: 'خيار البحث الخارجي في خرائط جوجل' })}
          className="mt-8 flex flex-col gap-4 rounded-[22px] border border-gold/40 bg-sand/60 p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-gold-ink">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {t('clinics.externalBadge')}
              </span>
              <h3 className="text-[13.5px] font-bold text-ink">{t('clinics.externalTitle')}</h3>
            </div>
            <p className="max-w-2xl text-[11.5px] leading-relaxed text-stone">{t('clinics.externalBody')}</p>
          </div>
          <a
            href={externalMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline shrink-0 justify-center text-[11.5px]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            {t('clinics.externalCta')}
          </a>
        </aside>
      </div>
    </>
  );
}
