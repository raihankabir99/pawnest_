import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BadgeCheck, HeartHandshake, ShieldCheck, Sparkles, Stethoscope } from 'lucide-react';
import type { LightingMood } from '../types';
import { useLocale } from '../context/LocaleContext';
import { aboutStandards, boutiqueStats, trustPillars } from '../data/content';
import { breadcrumbJsonLd, localBusinessJsonLd, useDocumentMeta } from '../lib/meta';
import PageHero from '../components/ui/PageHero';
import Arrow from '../components/ui/Arrow';
import FaqAccordion from '../components/ui/FaqAccordion';
import LightingControl from '../components/home/LightingControl';

const ICONS = [Stethoscope, ShieldCheck, Sparkles, HeartHandshake];

export default function About() {
  const { t, L } = useLocale();
  const { hash } = useLocation();
  const [mood, setMood] = useState<LightingMood>('morning');

  useEffect(() => {
    if (hash === '#faq') {
      const target = document.getElementById('faq');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [hash]);

  useDocumentMeta({
    title: { en: 'Our story · PawNest · Al Hofuf, Al Ahsa' },
    description: {
      en: 'Since 2014 in Al Hofuf, PawNest supports thoughtful care across birds, small aquarium fish, tortoises, and vetted habitats.',
    },
    path: '/about',
    image: '/images/salon-interior.jpg',
    jsonLd: [
      localBusinessJsonLd,
      {
        '@context': 'https://schema.org',
        '@type': 'AboutPage',
        name: 'About PawNest',
        description:
          'The story, standards, multi-species care ethos, and showroom experience behind PawNest in Al Hofuf, Al Ahsa.',
      },
      breadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Our story', path: '/about' },
      ]),
    ],
  });

  return (
    <>
      <PageHero eyebrow={t('about.eyebrow')} title={t('about.title')} subtitle={t('about.subtitle')} />

      <section className="bg-ivory py-14 sm:py-16">
        <div className="container-page grid items-center gap-10 lg:grid-cols-[1fr_1fr] lg:gap-14">
          <div>
            <div className="relative">
              <div
                className="mood-stage overflow-hidden rounded-t-[190px] rounded-b-[24px] border border-hairline bg-sand"
                data-mood={mood}
              >
                <div className="aspect-[4/5]">
                  <img
                    src="/images/salon-interior.jpg"
                    alt={L({
                      en: 'The Al Hofuf showroom salon',
                      ar: 'معرض PawNest في الهفوف',
                    })}
                    loading="lazy"
                    className="mood-media h-full w-full object-cover"
                  />
                </div>
                <div className="mood-scrim" aria-hidden="true" />
              </div>
              <div className="absolute bottom-4 start-4 rounded-2xl border border-gold/40 bg-ivory/95 px-4 py-3 shadow-card backdrop-blur">
                <p className="font-editorial text-[24px] leading-none text-emerald">2014</p>
                <p className="mt-1 text-[9px] uppercase tracking-[0.16em] text-stone">
                  {t('about.foundedBadge')}
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-hairline bg-white/85 p-4">
              <LightingControl mood={mood} onSelectMood={setMood} compact showHeading />
            </div>
          </div>

          <div>
            <p className="mb-3 flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-gold-ink">
              <span className="h-px w-7 bg-gold/60" aria-hidden="true" />
              {t('about.philosophyTitle')}
            </p>
            <h2 className="text-balance text-[25px] font-bold leading-[1.25] text-emerald sm:text-[32px]">
              {t('about.heritageTitle')}
            </h2>
            <p className="mt-4 text-[13px] leading-[1.95] text-stone">{t('about.philosophyBody')}</p>
            <p className="mt-3 text-[13px] leading-[1.95] text-stone">{t('about.heritageBody')}</p>
            <p className="mt-3 text-[13px] leading-[1.95] text-stone">{t('story.paragraph2')}</p>

            <div className="mt-6 grid grid-cols-3 gap-4 border-t border-hairline pt-5">
              {boutiqueStats.map((stat) => (
                <div key={stat.id}>
                  <p className="text-[22px] font-bold leading-none tabular-nums text-emerald">{stat.value}</p>
                  <p className="mt-1.5 text-[10px] leading-snug text-stone">{L(stat.label)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-hairline bg-white/60 py-14 sm:py-16">
        <div className="container-page">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-[22px] font-bold text-emerald sm:text-[28px]">{t('about.standardsTitle')}</h2>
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
          <FaqAccordion />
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
