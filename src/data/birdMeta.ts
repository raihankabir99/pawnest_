import type { BirdMeta } from '../types';
import { applyCmsToBirdMeta } from '../lib/cmsStore';

/**
 * Commercial and spatial facts kept out of the care file: budget tier, starting
 * price, how much room the species needs, and 1–5 scales for noise and talking
 * ability. The matcher and the comparison table read only from here.
 */
export const birdMeta: Record<string, BirdMeta> = {
  'african-grey-congo': {
    tier: 'mid',
    priceFrom: 8500,
    spaceLevel: 'roomy',
    sizeLevel: 3,
    noiseLevel: 2,
    talkLevel: 5,
    minHabitat: {
      en: 'A habitat at least 90 cm wide plus daily flight time',
    },
  },
  'blue-and-gold-macaw': {
    tier: 'premium',
    priceFrom: 18000,
    spaceLevel: 'estate',
    sizeLevel: 5,
    noiseLevel: 5,
    talkLevel: 4,
    minHabitat: {
      en: 'A 150 cm habitat or a dedicated flight room',
    },
  },
  'umbrella-cockatoo': {
    tier: 'premium',
    priceFrom: 14000,
    spaceLevel: 'estate',
    sizeLevel: 4,
    noiseLevel: 5,
    talkLevel: 2,
    minHabitat: {
      en: 'A 120 cm habitat with long daily companionship',
    },
  },
  'sun-conure': {
    tier: 'entry',
    priceFrom: 3200,
    spaceLevel: 'compact',
    sizeLevel: 2,
    noiseLevel: 4,
    talkLevel: 2,
    minHabitat: {
      en: 'A 70 cm habitat with rotating enrichment',
    },
  },
  'eclectus-parrot': {
    tier: 'mid',
    priceFrom: 9500,
    spaceLevel: 'roomy',
    sizeLevel: 3,
    noiseLevel: 2,
    talkLevel: 3,
    minHabitat: {
      en: 'An 80 cm habitat with a fresh-food routine',
    },
  },
  'blue-fronted-amazon': {
    tier: 'mid',
    priceFrom: 11000,
    spaceLevel: 'roomy',
    sizeLevel: 3,
    noiseLevel: 3,
    talkLevel: 4,
    minHabitat: {
      en: 'A 90 cm habitat with an outside perch',
    },
  },
  'senegal-parrot': {
    tier: 'entry',
    priceFrom: 2800,
    spaceLevel: 'compact',
    sizeLevel: 2,
    noiseLevel: 2,
    talkLevel: 2,
    minHabitat: {
      en: 'A 65 cm habitat in a quiet corner of the home',
    },
  },
  'grey-cockatiel': {
    tier: 'entry',
    priceFrom: 1200,
    spaceLevel: 'compact',
    sizeLevel: 1,
    noiseLevel: 2,
    talkLevel: 1,
    minHabitat: {
      en: 'A 60 cm habitat with daily out-of-cage time',
    },
  },
};

applyCmsToBirdMeta(birdMeta);
