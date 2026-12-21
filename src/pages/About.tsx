import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BadgeCheck, HeartHandshake, ShieldCheck, Sparkles, Stethoscope } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { aboutStandards, boutiqueStats, trustPillars } from '../data/content';
import { useSiteContent } from '../lib/contentCms';
import { SHOWROOM } from '../lib/showroom';
import { breadcrumbJsonLd, localBusinessJsonLd, useDocumentMeta } from '../lib/meta';
import PageHero from '../components/ui/PageHero';
import Arrow from '../components/ui/Arrow';
import FaqAccordion from '../components/ui/FaqAccordion';
import ResponsiveImage from '../components/ui/ResponsiveImage';

const ICONS = [Stethoscope, ShieldCheck, Sparkles, HeartHandshake];

const STORY_SPECIES_FRAMES = [
  {
    id: 'birds',
    src: '/images/bird-grey.jpg',
    label: { en: 'Companion Birds', ar: 'الطيور المرافقة' },
    alt: {
      en: 'African Grey parrot portrait representing PawNest documented avian care',
      ar: 'صورة ببغاء رمادي أفريقي تمثّل العناية الموثّقة بالطيور في PawNest',
    },
  },
  {
    id: 'aquarium',
    src: '/images/hero-aquarium.jpg',
    label: { en: 'Aquarium Setups', ar: 'أحواض الأسماك' },
    alt: {
      en: 'Rimless planted freshwater aquarium on an oak cabinet',
      ar: 'حوض مياه عذبة مزروع على خزانة بلوط في PawNest',
    },
  },
  {
    id: 'tortoise',
    src: '/images/hero-tortoise.jpg',
    label: { en: 'Tortoise Habitats', ar: 'موائل السلاحف' },
    alt: {
      en: 'Terrestrial tortoise inside a sunlit oak and sandstone enclosure',
      ar: 'سلحفاة داخل موطن من البلوط والحجر الرملي المضاء طبيعيًا',
    },
  },
] as const;

export default function About() {
  const { t, L } = useLocale();
  const { hash } = useLocation();
  const content = useSiteContent();
  const storyParagraphs =
    content.storyParagraphs.length > 0 ? content.storyParagraphs : null;

  useEffect(() => {
    if (hash === '#faq' || hash === '#our-standards') {
      const target = document.getElementById(hash.slice(1));
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [hash]);

  useDocumentMeta({
    title: { en: 'Our story · PawNest · Al Hofuf, Al Ahsa' },
    description: {
      en: 'Since 2014 in Al Hofuf, PawNest supports thoughtful care across birds, small aquarium fish, tortoises, and vetted habitats.',
    },
    path: '/about',
    image: '/images/hero-macaw.jpg',
    jsonLd: [
      localBusinessJsonLd,
      {
        '@context': 'https://schema.org',
        '@type': 'AboutPage',
        name: 'About PawNest',
        description:
          'Our Sanctuary Ethos, multi-species care standards, and frequently asked questions from PawNest in Al Hofuf, Al Ahsa.',
      },
      breadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Our story', path: '/about' },
      ]),
    ],
  });

  return (
    <>
      <PageHero
        eyebrow={t('about.eyebrow')}
        title={t('about.title')}
        subtitle={storyParagraphs ? L(content.tagline) : t('about.subtitle')}
      />

      <section className="bg-ivory py-14 sm:py-16 lg:py-20">
        <div className="container-page grid items-center gap-10 lg:grid-cols-[0.94fr_1.06fr] lg:gap-16">
          <div>
            <div className="relative">
              <div className="overflow-hidden rounded-t-[190px] rounded-b-[26px] border border-hairline bg-sand shadow-card">
                <div className="aspect-[4/5]">
                  <ResponsiveImage
                    src="/images/hero-macaw.jpg"
                    alt={L({
                      en: 'Blue-and-gold macaw resting calmly on a brushed brass perch at PawNest',
                      ar: 'مكاو أزرق وذهبي يقف بهدوء على مجثم نحاسي في PawNest',
                    })}
                    priority
                    sizes="(min-width: 1024px) 520px, 100vw"
                    className="h-full w-full object-cover transition-transform duration-700 hover:scale-[1.02] motion-reduce:transition-none"
                  />
                </div>
              </div>

              <div className="absolute bottom-4 start-4 rounded-2xl border border-gold/40 bg-ivory/95 px-4 py-3 shadow-card backdrop-blur">
                <p className="font-editorial text-[24px] leading-none tabular-nums text-emerald">2014</p>
                <p className="mt-1 text-[10px] font-medium text-stone">
                  {t('about.foundedBadge')} · {L({ en: SHOWROOM.address.city, ar: 'الهفوف' })}
                </p>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-3 gap-2.5 sm:gap-3">
              {STORY_SPECIES_FRAMES.map((frame) => (
                <figure
                  key={frame.id}
                  className="overflow-hidden rounded-2xl border border-hairline bg-white"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-sand">
                    <ResponsiveImage
                      src={frame.src}
                      alt={L(frame.alt)}
                      sizes="(min-width: 1024px) 170px, 30vw"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <figcaption className="px-2.5 py-2 text-center text-[10.5px] font-semibold text-ink sm:text-[11px]">
                    {L(frame.label)}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-3 flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-gold-ink">
              <span className="h-px w-7 bg-gold/60" aria-hidden="true" />
              {t('story.eyebrow')}
            </p>
            <h2 className="text-balance text-[26px] font-bold leading-[1.2] text-emerald sm:text-[34px] lg:text-[36px]">
              {storyParagraphs ? L(content.storyTitle) : t('story.title')}
            </h2>
            {storyParagraphs ? (
              storyParagraphs.map((paragraph) => (
                <p
                  key={paragraph.en}
                  className="mt-3 max-w-xl text-pretty text-[13.5px] leading-[1.9] text-stone first:mt-4"
                >
                  {L(paragraph)}
                </p>
              ))
            ) : (
              <>
                <p className="mt-4 max-w-xl text-pretty text-[13.5px] leading-[1.9] text-stone">
                  {t('story.paragraph1')}
                </p>
                <p className="mt-3 max-w-xl text-pretty text-[13.5px] leading-[1.9] text-stone">
                  {t('story.paragraph2')}
                </p>
              </>
            )}
            <p className="mt-3 max-w-xl text-pretty text-[13.5px] leading-[1.9] text-stone">
              {t('about.heritageBody')}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a href="#our-standards" className="btn-primary px-5 py-3 text-[12px]">
                {t('story.ctaStory')}
                <Arrow className="h-3.5 w-3.5" />
              </a>
              <Link to="/shop" className="btn-outline px-5 py-3 text-[12px]">
                {t('story.ctaShop')}
              </Link>
              <Link
                to="/journal"
                className="inline-flex min-h-[40px] items-center gap-1.5 px-3 py-2 text-[12px] font-semibold text-emerald underline decoration-gold/60 underline-offset-4 transition hover:text-gold-ink"
              >
                {t('story.ctaJournal')}
                <Arrow className="h-3.5 w-3.5" />
              </Link>
            </div>

            <dl className="mt-8 grid grid-cols-2 items-start gap-x-4 gap-y-3 border-t border-hairline pt-6 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:gap-6">
              {boutiqueStats.map((stat) => (
                <div
                  key={stat.id}
                  className={
                    stat.value
                      ? 'min-w-0'
                      : 'order-last col-span-2 min-w-0 border-t border-hairline pt-3 sm:order-none sm:col-span-1 sm:border-e sm:border-s sm:border-t-0 sm:px-5 sm:pt-0'
                  }
                >
                  <dt className="sr-only">{L(stat.label)}</dt>
                  <dd>
                    {stat.value ? (
                      <>
                        <span className="block text-[22px] font-bold leading-none tabular-nums text-emerald sm:text-[24px]">
                          {stat.value}
                        </span>
                        <span className="mt-1.5 block text-[10.5px] leading-snug text-stone">{L(stat.label)}</span>
                      </>
                    ) : (
                      <span className="block text-balance text-[12px] font-semibold leading-relaxed text-emerald sm:text-center">
                        {L(stat.label)}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section id="our-standards" className="scroll-mt-24 border-y border-hairline bg-white/60 py-14 sm:py-16">
        <div className="container-page">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-[22px] font-bold text-emerald sm:text-[28px]">
              {content.standardsIntro.en ? L(content.standardsTitle) : t('about.standardsTitle')}
            </h2>
            <p className="text-[10.5px] uppercase tracking-[0.2em] text-stone">{t('story.pillarsEyebrow')}</p>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {aboutStandards.map((standard, index) => {
              const Icon = ICONS[index] ?? BadgeCheck;
              return (
                <div key={standard.id} className="rounded-2xl border border-hairline bg-ivory p-5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald text-gold-soft">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3.5 text-[12.5px] font-bold text-ink">{L(standard.title)}</h3>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-stone">{L(standard.description)}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-ivory py-14 sm:py-16">
        <div className="container-page">
          <FaqAccordion headingAs="h2" />
        </div>
      </section>

      <section className="bg-sand py-14 sm:py-16">
        <div className="container-page">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {trustPillars.map((pillar) => (
              <div key={pillar.id} className="border-s-2 border-gold/50 ps-4">
                <h3 className="text-[12px] font-bold text-emerald">{L(pillar.title)}</h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-stone">{L(pillar.description)}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-[24px] border border-gold/35 bg-ivory p-6 sm:flex-row sm:items-center sm:p-8">
            <div>
              <h2 className="text-[18px] font-bold text-emerald">{t('about.ctaTitle')}</h2>
              <p className="mt-1.5 max-w-xl text-[12px] leading-relaxed text-stone">{t('about.ctaBody')}</p>
            </div>
            <Link to="/contact" className="btn-primary shrink-0">
              {t('visit.appointmentCta')}
              <Arrow className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
