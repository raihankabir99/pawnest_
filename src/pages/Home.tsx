import { useMemo } from 'react';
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
      <HabitatShowcase />
      <OffersSection />
      <StoryTrust />
      {afterStory}
    </>
  );
}
