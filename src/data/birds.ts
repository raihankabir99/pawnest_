import type { Bird, BirdSize, SpeciesFamily, Temperament, VocalAbility } from '../types';
import type { Bilingual } from '../types';
import { applyCmsToBirds } from '../lib/cmsStore';

export const familyLabels: Record<SpeciesFamily, Bilingual> = {
  macaw: { en: 'Macaw' },
  'african-grey': { en: 'African Grey' },
  cockatoo: { en: 'Cockatoo' },
  conure: { en: 'Conure' },
  eclectus: { en: 'Eclectus' },
  amazon: { en: 'Amazon' },
  senegal: { en: 'Senegal' },
  cockatiel: { en: 'Cockatiel' },
};

export const vocalLabels: Record<VocalAbility, Bilingual> = {
  moderate: { en: 'Moderate' },
  high: { en: 'High' },
  exceptional: { en: 'Exceptional' },
};

export const temperamentLabels: Record<Temperament, Bilingual> = {
  gentle: { en: 'Gentle' },
  playful: { en: 'Playful' },
  social: { en: 'Social' },
  affectionate: { en: 'Affectionate' },
  independent: { en: 'Independent' },
};

export const birdSizeLabels: Record<BirdSize, Bilingual> = {
  small: { en: 'Small' },
  medium: { en: 'Medium' },
  large: { en: 'Large' },
};

export const birds: Bird[] = [
  {
    id: 'african-grey-congo',
    slug: 'african-grey-congo',
    name: { en: 'African Grey · Congo' },
    latinName: 'Psittacus erithacus',
    family: 'african-grey',
    vocal: 'exceptional',
    temperament: 'gentle',
    size: 'medium',
    ageMonths: 24,
    ageLabel: { en: '2 years' },
    lifespan: { en: '50–60 years' },
    origin: { en: 'West and Central Africa' },
    images: ['/images/bird-grey.jpg'],
    summary: {
      en: 'The most intelligent parrot kept in homes — a quiet companion that needs daily mental work more than noise.',
    },
    temperamentNote: {
      en: 'Highly sensitive to tone of voice. Thrives in a calm home with steady routine and daily conversation, and may mimic its keeper with startling accuracy.',
    },
    diet: {
      en: '65% species pellets, 25% leafy greens and fruit, 10% raw nuts — with attention to calcium and vitamin A.',
    },
    care: {
      en: 'A cage at least 90 cm wide, 10–12 hours of sleep in a quiet room, and daily foraging toys.',
    },
    health: {
      en: 'Current care notes, age, and diet routine are confirmed with our team on WhatsApp or during a showroom visit. For medical checks, consult a qualified avian veterinarian.',
    },
    availability: 'inquiry',
    traits: [
      { en: 'Exceptional intelligence' },
      { en: 'Speech mimicry' },
      { en: 'Noise sensitive' },
    ],
    featured: true,
  },
  {
    id: 'blue-and-gold-macaw',
    slug: 'blue-and-gold-macaw',
    name: { en: 'Blue-and-Gold Macaw' },
    latinName: 'Ara ararauna',
    family: 'macaw',
    vocal: 'high',
    temperament: 'playful',
    size: 'large',
    ageMonths: 26,
    ageLabel: { en: '2 years 2 months' },
    lifespan: { en: '50–60 years' },
    origin: { en: 'South America' },
    images: ['/images/hero-macaw.jpg'],
    summary: {
      en: 'A regal presence with high intelligence, needing generous flight space and a keeper who reads body language.',
    },
    temperamentNote: {
      en: 'Playful and curious, but tests boundaries. Needs daily positive training and at least two hours outside the cage.',
    },
    diet: {
      en: '60% large pellets, 15% nuts (almond, Brazil), 25% vegetables and fruit.',
    },
    care: {
      en: 'A flight cage at least 120 cm wide, wooden perches in varied diameters, and safe shredding toys.',
    },
    health: {
      en: 'Current care notes, age, and diet routine are confirmed with our team on WhatsApp or during a showroom visit. For medical checks, consult a qualified avian veterinarian.',
    },
    availability: 'inquiry',
    traits: [
      { en: 'High energy' },
      { en: 'Loud voice' },
      { en: 'Needs large space' },
    ],
    featured: true,
  },
  {
    id: 'umbrella-cockatoo',
    slug: 'umbrella-cockatoo',
    name: { en: 'Umbrella Cockatoo' },
    latinName: 'Cacatua alba',
    family: 'cockatoo',
    vocal: 'high',
    temperament: 'affectionate',
    size: 'large',
    ageMonths: 30,
    ageLabel: { en: '2.5 years' },
    lifespan: { en: '40–50 years' },
    origin: { en: 'Indonesia' },
    images: ['/images/bird-cockatoo.jpg'],
    summary: {
      en: 'A deeply affectionate companion that asks for daily contact — not a fit for a home that is empty all day.',
    },
    temperamentNote: {
      en: 'Affectionate and prone to separation stress, and may scream for attention. Needs independence training from week one.',
    },
    diet: {
      en: '60% pellets, 20% cooked vegetables, 10% low-sugar fruit, 10% nuts.',
    },
    care: {
      en: 'High play space, three hours outside the cage, and wooden toys to destroy daily.',
    },
    health: {
      en: 'Current care notes, age, and diet routine are confirmed with our team on WhatsApp or during a showroom visit. For medical checks, consult a qualified avian veterinarian.',
    },
    availability: 'inquiry',
    traits: [
      { en: 'Very affectionate' },
      { en: 'Loud call' },
      { en: 'Needs daily time' },
    ],
    featured: true,
  },
  {
    id: 'sun-conure',
    slug: 'sun-conure',
    name: { en: 'Sun Conure' },
    latinName: 'Aratinga solstitialis',
    family: 'conure',
    vocal: 'high',
    temperament: 'social',
    size: 'small',
    ageMonths: 14,
    ageLabel: { en: '1 year 2 months' },
    lifespan: { en: '25–30 years' },
    origin: { en: 'Northern South America' },
    images: ['/images/bird-conure.jpg'],
    summary: {
      en: 'Sunlit colours and a sociable, playful nature — one of the best fits for a small apartment.',
    },
    temperamentNote: {
      en: 'Highly social and wants to be part of everything, though its call is louder than its small size suggests.',
    },
    diet: {
      en: '65% small pellets, 20% fresh fruit, 15% vegetables.',
    },
    care: {
      en: 'A wide horizontal cage, a swing, and at least two hours of daily interaction.',
    },
    health: {
      en: 'Current care notes, age, and diet routine are confirmed with our team on WhatsApp or during a showroom visit. For medical checks, consult a qualified avian veterinarian.',
    },
    availability: 'inquiry',
    traits: [
      { en: 'Apartment friendly' },
      { en: 'Social' },
      { en: 'Very active' },
    ],
  },
  {
    id: 'eclectus-parrot',
    slug: 'eclectus-parrot',
    name: { en: 'Eclectus Parrot' },
    latinName: 'Eclectus roratus',
    family: 'eclectus',
    vocal: 'moderate',
    temperament: 'gentle',
    size: 'medium',
    ageMonths: 20,
    ageLabel: { en: '1 year 8 months' },
    lifespan: { en: '30–40 years' },
    origin: { en: 'New Guinea and nearby islands' },
    images: ['/images/bird-eclectus.jpg'],
    summary: {
      en: 'The calmest voice among medium parrots, with emerald plumage that glows in morning light.',
    },
    temperamentNote: {
      en: 'Calm and observant, dislikes chaos, and usually bonds deeply with one person.',
    },
    diet: {
      en: 'Higher fresh ratio than most: 50% fresh, 40% pellets, 10% nuts.',
    },
    care: {
      en: '50–60% humidity, a weekly mist bath, and a quiet space away from the kitchen.',
    },
    health: {
      en: 'Current care notes, age, and diet routine are confirmed with our team on WhatsApp or during a showroom visit. For medical checks, consult a qualified avian veterinarian.',
    },
    availability: 'inquiry',
    traits: [
      { en: 'Relatively quiet' },
      { en: 'Fruit-forward diet' },
      { en: 'Needs privacy' },
    ],
  },
  {
    id: 'blue-fronted-amazon',
    slug: 'blue-fronted-amazon',
    name: { en: 'Blue-Fronted Amazon' },
    latinName: 'Amazona aestiva',
    family: 'amazon',
    vocal: 'high',
    temperament: 'independent',
    size: 'medium',
    ageMonths: 36,
    ageLabel: { en: '3 years' },
    lifespan: { en: '50–60 years' },
    origin: { en: 'Brazil and Bolivia' },
    images: ['/images/bird-amazon.jpg'],
    summary: {
      en: 'A strong personality with practical intelligence — loves puzzles and picks up phrases quickly.',
    },
    temperamentNote: {
      en: 'Independent and dislikes being pushed, needing clear boundaries. Social with those who earn its trust.',
    },
    diet: {
      en: '60% pellets, 25% vegetables, 10% fruit, 5% nuts.',
    },
    care: {
      en: 'A wide cage with multiple perches, weekly puzzle toys, and two hours outside the cage.',
    },
    health: {
      en: 'Current care notes, age, and diet routine are confirmed with our team on WhatsApp or during a showroom visit. For medical checks, consult a qualified avian veterinarian.',
    },
    availability: 'inquiry',
    traits: [
      { en: 'Strong personality' },
      { en: 'Fast learner' },
      { en: 'Independent' },
    ],
  },
  {
    id: 'senegal-parrot',
    slug: 'senegal-parrot',
    name: { en: 'Senegal Parrot' },
    latinName: 'Poicephalus senegalus',
    family: 'senegal',
    vocal: 'moderate',
    temperament: 'playful',
    size: 'small',
    ageMonths: 12,
    ageLabel: { en: '1 year' },
    lifespan: { en: '25–30 years' },
    origin: { en: 'West Africa' },
    images: ['/images/bird-senegal.jpg'],
    summary: {
      en: 'Small in size, generous in heart — moderate voice and surprising intelligence.',
    },
    temperamentNote: {
      en: 'Playful but far less demanding of attention than a cockatoo, which suits working households.',
    },
    diet: {
      en: '60% pellets, 25% vegetables, 10% fruit, 5% nuts.',
    },
    care: {
      en: 'A medium cage, frequently rotated small toys, and a short daily training session.',
    },
    health: {
      en: 'Current care notes, age, and diet routine are confirmed with our team on WhatsApp or during a showroom visit. For medical checks, consult a qualified avian veterinarian.',
    },
    availability: 'inquiry',
    traits: [
      { en: 'Compact size' },
      { en: 'Moderate voice' },
      { en: 'Clever and playful' },
    ],
  },
  {
    id: 'grey-cockatiel',
    slug: 'grey-cockatiel',
    name: { en: 'Grey Cockatiel' },
    latinName: 'Nymphicus hollandicus',
    family: 'cockatiel',
    vocal: 'moderate',
    temperament: 'affectionate',
    size: 'small',
    ageMonths: 9,
    ageLabel: { en: '9 months' },
    lifespan: { en: '15–20 years' },
    origin: { en: 'Australia' },
    images: ['/images/bird-cockatiel.jpg'],
    summary: {
      en: 'The best first parrot: gentle, compact and quick to train.',
    },
    temperamentNote: {
      en: 'Friendly and whistles melodies, though may stay fearful without gradual taming. Prefers company and routine.',
    },
    diet: {
      en: '60% small pellets, 25% vegetables, 15% fruit with calcium.',
    },
    care: {
      en: 'A horizontal cage, 1.5–2 cm perches, and a weekly mist bath.',
    },
    health: {
      en: 'Current care notes, age, and diet routine are confirmed with our team on WhatsApp or during a showroom visit. For medical checks, consult a qualified avian veterinarian.',
    },
    availability: 'inquiry',
    traits: [
      { en: 'Beginner friendly' },
      { en: 'Whistles tunes' },
      { en: 'Gentle' },
    ],
  },
];

applyCmsToBirds(birds);

export const birdById = (id: string): Bird | undefined => birds.find((bird) => bird.id === id);

export const featuredBirds = birds.filter((bird) => bird.featured);
