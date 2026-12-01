import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  CalendarCheck,
  Heart,
  Maximize2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { useStore } from '../context/StoreContext';
import {
  birdById,
  birds,
  birdSizeLabels,
  familyLabels,
  temperamentLabels,
  vocalLabels,
} from '../data/birds';
import { birdMeta } from '../data/birdMeta';
import { compatibleHabitats } from '../lib/searchCatalog';
import { waLink, waMessages } from '../lib/whatsapp';
import { useDismiss } from '../lib/useDismiss';
import { breadcrumbJsonLd, useDocumentMeta } from '../lib/meta';
import { useTrackView } from '../lib/recentlyViewed';
import BirdCard from '../components/ui/BirdCard';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';
import InquiryForm from '../components/forms/InquiryForm';
import ReviewsSection from '../components/reviews/ReviewsSection';
import RecentlyViewedStrip from '../components/ui/RecentlyViewedStrip';
import { formatSAR } from '../lib/format';

export default function BirdDetail() {
  const { id = '' } = useParams();
  const bird = birdById(id);
  const { t, L, lang } = useLocale();
  const { toggleWishlist, isWishlisted, notify, toggleCompare, isComparing, openCompare, compare } = useStore();
  const [lightbox, setLightbox] = useState(false);
  useDismiss(lightbox, () => setLightbox(false));
  useTrackView('bird', bird?.id ?? '');

  useDocumentMeta({
    title: bird
      ? { en: `${bird.name.en} · Bird profile · PawNest` }
      : { en: 'Birds · PawNest' },
    description: bird ? bird.summary : { en: 'The PawNest collection.' },
    path: `/birds/${id}`,
    type: 'article',
    image: bird?.images[0],
    jsonLd: bird
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: L(bird.name),
            description: L(bird.summary),
            brand: { '@type': 'Brand', name: 'PawNest' },
            additionalProperty: [
              { '@type': 'PropertyValue', name: 'Lifespan', value: L(bird.lifespan) },
              { '@type': 'PropertyValue', name: 'Native range', value: L(bird.origin) },
            ],
          },
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Birds', path: '/birds' },
            { name: L(bird.name), path: `/birds/${bird.id}` },
          ]),
        ]
      : undefined,
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setLightbox(false);
  }, [id]);

  if (!bird) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="text-[22px] font-bold text-emerald">{t('notFound.title')}</h1>
        <p className="mt-2 text-[13px] text-stone">{t('notFound.body')}</p>
        <Link to="/birds" className="btn-primary mt-5">{t('birdsShowcase.viewAll')}</Link>
      </div>
    );
  }

  const saved = isWishlisted('bird', bird.id);
  const comparing = isComparing(bird.id);
  const meta = birdMeta[bird.id];
  const habitats = compatibleHabitats(bird.family);
  const others = birds.filter((item) => item.id !== bird.id).slice(0, 3);

  const specs: Array<{ label: string; value: string; dir?: 'ltr' | 'rtl' }> = [
    { label: t('birdPage.details.latin'), value: bird.latinName, dir: 'ltr' },
    { label: t('birdPage.details.family'), value: L(familyLabels[bird.family]) },
    { label: t('birdPage.details.lifespan'), value: L(bird.lifespan) },
    { label: t('birdPage.details.origin'), value: L(bird.origin) },
    { label: t('birdPage.details.size'), value: L(birdSizeLabels[bird.size]) },
    { label: t('birdPage.details.vocal'), value: L(vocalLabels[bird.vocal]) },
    { label: t('birdPage.details.temperament'), value: L(temperamentLabels[bird.temperament]) },
    { label: t('birdPage.details.age'), value: L(bird.ageLabel) },
  ];

  return (
    <>
      <div className="container-page pb-28 pt-6 lg:pb-16 lg:pt-8">
        <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone">
          <Link to="/" className="transition hover:text-emerald">{t('common.home')}</Link>
          <span aria-hidden="true">/</span>
          <Link to="/birds" className="transition hover:text-emerald">{t('nav.birds')}</Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink/70">{L(bird.name)}</span>
        </nav>

        <div className="grid gap-8 lg:grid-cols-[1.02fr_0.98fr] lg:gap-12">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <div className="relative overflow-hidden rounded-t-[190px] rounded-b-[24px] border border-hairline bg-sand">
              <div className="aspect-[4/5] w-full">
                <img
                  src={bird.images[0]}
                  alt={`${L(bird.name)} — ${bird.latinName}`}
                  loading="eager"
                  className="h-full w-full object-cover"
                />
              </div>
              <button
                type="button"
                onClick={() => setLightbox(true)}
                className="absolute bottom-3 end-3 inline-flex items-center gap-1.5 rounded-full bg-ivory/92 px-3 py-1.5 text-[10px] font-semibold text-emerald backdrop-blur transition hover:bg-white"
              >
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
                {t('birdPage.galleryTitle')}
              </button>
              <span className="absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-emerald-deep/90 px-2.5 py-1 text-[9.5px] font-semibold text-gold-soft backdrop-blur">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {t('birdsShowcase.inquiryBadge')}
              </span>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-hairline bg-white p-4 text-[11px]">
              {specs.map((spec) => (
                <div key={spec.label}>
                  <dt className="text-stone">{spec.label}</dt>
                  <dd className="mt-0.5 font-semibold text-ink" dir={spec.dir}>
                    {spec.value}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {bird.traits.map((trait) => (
                <span key={trait.en} className="chip">{L(trait)}</span>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold-ink">
              {L(familyLabels[bird.family])} · {bird.latinName}
            </p>
            <h1 className="mt-2 text-[26px] font-bold leading-snug text-ink sm:text-[32px]">{L(bird.name)}</h1>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-mist px-3 py-1.5 text-[10.5px] font-semibold text-emerald">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {t('common.availableForInquiry')}
              </span>
              <span className="rounded-full border border-hairline px-3 py-1.5 text-[10.5px] font-medium text-stone">
                {t('common.priceOnRequest')}
              </span>
            </div>

            <p className="mt-4 text-[13px] leading-[1.9] text-stone">{L(bird.summary)}</p>

            <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
              <a
                href={waLink(waMessages.bird(L(bird.name)))}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-whatsapp w-full"
              >
                <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                {t('birdPage.whatsapp')}
              </a>
              <a href="#inquiry-form" className="btn-outline w-full">
                <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                {t('visit.appointmentCta')}
              </a>
              <button
                type="button"
                onClick={() => {
                  toggleWishlist('bird', bird.id);
                  notify(saved ? t('toast.wishlistRemoved') : t('toast.wishlistAdded'));
                }}
                aria-pressed={saved}
                className={`inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-[11px] font-semibold transition sm:col-span-2 ${
                  saved
                    ? 'border-terracotta bg-terracotta/5 text-terracotta'
                    : 'border-hairline text-stone hover:border-terracotta hover:text-terracotta'
                }`}
              >
                <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-terracotta' : ''}`} aria-hidden="true" />
                {saved ? t('toast.wishlistRemoved') : t('common.wishlist')}
              </button>

              <button
                type="button"
                onClick={() => {
                  const result = toggleCompare(bird.id);
                  if (result === 'added') {
                    notify(t('toast.compareAdded'));
                  } else if (result === 'removed') {
                    notify(t('toast.compareRemoved'));
                  } else {
                    notify(t('toast.compareLimit'));
                    openCompare();
                  }
                }}
                aria-pressed={comparing}
                className={`inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-[11px] font-semibold transition sm:col-span-2 ${
                  comparing
                    ? 'border-emerald bg-emerald-mist text-emerald'
                    : 'border-hairline text-stone hover:border-emerald/40 hover:text-emerald'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                {comparing ? t('compare.added') : t('compare.add')}
                {compare.length > 0 && (
                  <span className="rounded-full bg-emerald px-2 py-0.5 text-[9px] font-bold text-ivory">
                    {compare.length}
                  </span>
                )}
              </button>
            </div>

            <p className="mt-3 text-[10.5px] leading-relaxed text-stone">{t('birdPage.inquiryNote')}</p>

            <div className="mt-7 space-y-5 border-t border-hairline pt-6">
              <section>
                <h2 className="text-[13px] font-bold text-emerald">{t('birdPage.temperamentTitle')}</h2>
                <p className="mt-1.5 text-[12px] leading-[1.9] text-stone">{L(bird.temperamentNote)}</p>
              </section>

              <section>
                <h2 className="text-[13px] font-bold text-emerald">{t('birdPage.dietTitle')}</h2>
                <p className="mt-1.5 text-[12px] leading-[1.9] text-stone">{L(bird.diet)}</p>
              </section>

              <section>
                <h2 className="text-[13px] font-bold text-emerald">{t('birdPage.careTitle')}</h2>
                <p className="mt-1.5 text-[12px] leading-[1.9] text-stone">{L(bird.care)}</p>
              </section>

              <section className="rounded-2xl border border-gold/35 bg-sand p-4">
                <h2 className="flex items-center gap-1.5 text-[13px] font-bold text-emerald">
                  <ShieldCheck className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
                  {t('birdPage.healthTitle')}
                </h2>
                <p className="mt-1.5 text-[12px] leading-[1.9] text-stone">{L(bird.health)}</p>
              </section>

              {meta && (
                <section className="rounded-2xl border border-hairline bg-white p-4">
                  <h2 className="text-[13px] font-bold text-emerald">{t('birdPage.minHabitat')}</h2>
                  <p className="mt-1.5 text-[12px] leading-[1.9] text-stone">{L(meta.minHabitat)}</p>
                  <p className="mt-1 text-[10.5px] text-stone/85">
                    {t('birdPage.budgetFrom')}: {formatSAR(meta.priceFrom)} · {t(`compare.tiers.${meta.tier}`)}
                  </p>
                  {habitats.length > 0 && (
                    <ul className="mt-3 space-y-2 border-t border-hairline pt-3">
                      {habitats.slice(0, 3).map((habitat) => (
                        <li key={habitat.id}>
                          <Link
                            to={`/product/${habitat.id}`}
                            className="flex items-center gap-2.5 rounded-xl border border-hairline bg-ivory p-2 transition hover:border-gold/45"
                          >
                            <img
                              src={habitat.images[0]}
                              alt={L(habitat.name)}
                              width={48}
                              height={48}
                              loading="lazy"
                              className="h-12 w-12 rounded-lg object-cover"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="line-clamp-1 text-[11.5px] font-semibold text-ink">{L(habitat.name)}</span>
                              <span className="text-[10.5px] tabular-nums text-stone">
                                {formatSAR(habitat.price)}
                              </span>
                            </span>
                            <ArrowLeftRight className="h-3.5 w-3.5 rtl:-scale-x-100 text-gold-ink" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>

            <ReviewsSection targetType="bird" targetId={bird.id} />

            <div id="inquiry-form" className="mt-8 scroll-mt-28 rounded-2xl border border-hairline bg-white p-5">
              <h2 className="text-[15px] font-bold text-ink">{t('birdPage.inquiryTitle')}</h2>
              <p className="mt-1 text-[11.5px] leading-relaxed text-stone">{t('birdPage.inquiryDesc')}</p>
              <div className="mt-4">
                <InquiryForm variant="bird" referenceId={bird.id} referenceName={L(bird.name)} />
              </div>
            </div>
          </div>
        </div>

        <section className="mt-14 border-t border-hairline pt-10">
          <h2 className="text-[20px] font-bold text-emerald sm:text-[24px]">{t('birdPage.otherBirds')}</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((item) => (
              <BirdCard key={item.id} bird={item} />
            ))}
          </div>
        </section>

        <div className="mt-10">
          <RecentlyViewedStrip type="bird" excludeId={bird.id} />
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-ivory/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-lg lg:hidden">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] text-stone">{L(familyLabels[bird.family])}</p>
            <p className="truncate text-[12.5px] font-bold text-ink">{L(bird.name)}</p>
          </div>
          <a
            href={waLink(waMessages.bird(L(bird.name)))}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#0B6E4F] px-4 text-[12px] font-semibold text-white"
          >
            <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
            {t('common.whatsapp')}
          </a>
          <a
            href="#inquiry-form"
            className="flex h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-hairline px-3 text-[11px] font-semibold text-emerald"
          >
            {t('nav.bookVisit')}
          </a>
        </div>
      </div>

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('birdPage.galleryTitle')}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/92 p-4"
        >
          <button
            type="button"
            onClick={() => setLightbox(false)}
            className="absolute end-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-ivory/25 text-ivory"
            aria-label={t('common.close')}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={bird.images[0]}
            alt={`${L(bird.name)} — ${bird.latinName}`}
            className="max-h-full max-w-full rounded-2xl object-contain"
          />
        </div>
      )}
    </>
  );
}
