import { useEffect, useMemo, useState } from 'react';
import type { LightingMood } from '../types';
import { LIGHTING_CYCLE_MS, LIGHTING_MOODS } from '../components/home/LightingControl';
import Hero from '../components/home/Hero';
import CategoryBento from '../components/home/CategoryBento';
import FeaturedProducts from '../components/home/FeaturedProducts';
import AccessoriesCabinet from '../components/home/AccessoriesCabinet';
import BirdsShowcase from '../components/home/BirdsShowcase';
import NutritionSpotlight from '../components/home/NutritionSpotlight';
import HabitatShowcase from '../components/home/HabitatShowcase';
import OffersSection from '../components/home/OffersSection';
import StoryTrust from '../components/home/StoryTrust';
import Testimonials from '../components/home/Testimonials';
import VisitConcierge from '../components/home/VisitConcierge';
import { localBusinessJsonLd, useDocumentMeta } from '../lib/meta';

export default function Home() {
  // Shared by the hero and the architectural habitat showcase so a visitor can
  // judge a habitat under the same light in both places. The moods advance on
  // their own, every three seconds, with no manual controls.
  const [mood, setMood] = useState<LightingMood>(LIGHTING_MOODS[0].id);

  useEffect(() => {
    // A visitor who asked for reduced motion gets one calm, fixed mood instead
    // of a scene that changes every three seconds.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setMood((current) => {
        const index = LIGHTING_MOODS.findIndex((item) => item.id === current);
        return LIGHTING_MOODS[(index + 1) % LIGHTING_MOODS.length].id;
      });
    }, LIGHTING_CYCLE_MS);

    return () => window.clearInterval(timer);
  }, []);

  useDocumentMeta({
    title: {
      en: 'PawNest · Rare parrot boutique in Al Hofuf, Al Ahsa',
    },
    description: {
      en: 'Health-documented rare parrots, architectural habitats and premium nutrition from the Al Hofuf oasis — private inquiry and climate-controlled KSA delivery.',
    },
    path: '/',
    image: '/images/hero-macaw.jpg',
    jsonLd: localBusinessJsonLd,
  });

  // The salon mood advances every few seconds. These sections take no mood
  // prop, so keeping their elements stable means a lighting change re-renders
  // the hero and the habitat showcase only — not the whole home page.
  const aboveHabitat = useMemo(
    () => (
      <>
        <CategoryBento />
        <FeaturedProducts />
        <AccessoriesCabinet />
        <BirdsShowcase />
        <NutritionSpotlight />
      </>
    ),
    [],
  );

  const belowHabitat = useMemo(
    () => (
      <>
        <OffersSection />
        <StoryTrust />
        <Testimonials />
        <VisitConcierge />
      </>
    ),
    [],
  );

  return (
    <>
      <Hero mood={mood} />
      {aboveHabitat}
      <HabitatShowcase mood={mood} />
      {belowHabitat}
    </>
  );
}
