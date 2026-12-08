import { useCallback, useEffect, useMemo, useState } from 'react';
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
  const [mood, setMood] = useState<LightingMood>(LIGHTING_MOODS[0].id);
  const [manualMood, setManualMood] = useState(false);

  const handleSelectMood = useCallback((nextMood: LightingMood) => {
    setManualMood(true);
    setMood(nextMood);
  }, []);

  useEffect(() => {
    if (manualMood) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (media.matches) return;

    let timer: number | undefined;

    const startTimer = () => {
      window.clearInterval(timer);
      if (document.visibilityState !== 'visible' || media.matches) return;
      timer = window.setInterval(() => {
        setMood((current) => {
          const index = LIGHTING_MOODS.findIndex((item) => item.id === current);
          return LIGHTING_MOODS[(index + 1) % LIGHTING_MOODS.length].id;
        });
      }, LIGHTING_CYCLE_MS);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        startTimer();
      } else {
        window.clearInterval(timer);
      }
    };

    const onMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) window.clearInterval(timer);
      else startTimer();
    };

    startTimer();
    document.addEventListener('visibilitychange', onVisibilityChange);
    media.addEventListener('change', onMotionChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      media.removeEventListener('change', onMotionChange);
    };
  }, [manualMood]);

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

  const afterStory = useMemo(
    () => (
      <>
        <Testimonials />
        <VisitConcierge />
      </>
    ),
    [],
  );

  return (
    <>
      <Hero />
      {aboveHabitat}
      <HabitatShowcase mood={mood} onSelectMood={handleSelectMood} />
      <OffersSection />
      <StoryTrust mood={mood} onSelectMood={handleSelectMood} />
      {afterStory}
    </>
  );
}
