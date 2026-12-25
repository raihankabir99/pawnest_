import type { Category } from '../types';

export const categories: Category[] = [
  {
    id: 'rare-parrots',
    name: { en: 'Rare Parrots' },
    tagline: { en: 'Companions with complete health files' },
    description: {
      en: 'Macaws, African Greys and cockatoos from licensed breeders — every bird carries a documented behaviour and health file, with availability confirmed in the showroom.',
    },
    image: '/images/hero-macaw.jpg',
    href: '/birds',
    itemCountLabel: { en: '8 birds' },
    span: 'hero',
  },
  {
    id: 'cages-habitats',
    name: { en: 'Cages & Architectural Habitats' },
    tagline: { en: 'Architecture built around the bird' },
    description: {
      en: 'Solid oak, brushed brass and bird-safe finishes — pieces that last and suit the Saudi salon.',
    },
    image: '/images/habitat-aviary.jpg',
    href: '/shop?category=cages-habitats',
    itemCountLabel: { en: '4 habitats' },
    span: 'tall',
  },
  {
    id: 'food-nutrition',
    name: { en: 'Gourmet Food & Nutrition' },
    tagline: { en: 'Selected formulas with clear batch details' },
    description: {
      en: 'Cold-pressed pellets, organic nut blends and supplements with clear batch dates.',
    },
    image: '/images/nutrition-bowls.jpg',
    href: '/shop?category=food-nutrition',
    itemCountLabel: { en: '5 formulas' },
    span: 'wide',
  },
  {
    id: 'toys-enrichment',
    name: { en: 'Toys & Enrichment' },
    tagline: { en: 'Daily mental work' },
    description: {
      en: 'Olive wood, acacia and palm rope — natural enrichment that prevents boredom and protects plumage.',
    },
    image: '/images/toys-wood.jpg',
    href: '/shop?category=toys-enrichment',
    itemCountLabel: { en: '4 pieces' },
    span: 'standard',
  },
];
