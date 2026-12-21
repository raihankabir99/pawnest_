import type { Bundle, DeliveryZone, Review, TrustPillar, Bilingual } from '../types';

export const trustPillars: TrustPillar[] = [
  {
    id: 'vet',
    title: { en: 'Veterinary health standards' },
    description: {
      en: 'A pre-handover exam, a written report, and oversight from an avian veterinarian.',
    },
  },
  {
    id: 'delivery',
    title: { en: 'Climate-controlled KSA delivery' },
    description: {
      en: 'Air-conditioned crates with secured perches and travel nutrition on every shipment.',
    },
  },
  {
    id: 'guidance',
    title: { en: 'Specialist post-adoption guidance' },
    description: {
      en: 'Two calls in the first month and lifetime WhatsApp support.',
    },
  },
  {
    id: 'brands',
    title: { en: 'Authentic global brands' },
    description: {
      en: 'We import only from approved suppliers, and every batch carries a clear production date.',
    },
  },
];

export const reviews: Review[] = [
  {
    id: 'rev-1',
    name: { en: 'Abdulaziz Al Shammari' },
    city: { en: 'Al Hofuf' },
    rating: 5,
    date: '2026-09-14',
    text: {
      en: 'I visited three times before buying and never felt pushed. They walked me through the African Grey’s full file — and refused to sell me a cage smaller than the bird needs.',
    },
    item: { en: 'African Grey · Congo' },
  },
  {
    id: 'rev-2',
    name: { en: 'Noura Al Abdullah' },
    city: { en: 'Dammam' },
    rating: 5,
    date: '2026-08-02',
    text: {
      en: 'The habitat reached Dammam in two days without a scratch, packed like fine furniture. Assembly took ten minutes and they collected the crate.',
    },
    item: { en: 'Al Ahsa Domed Salon Cage' },
  },
  {
    id: 'rev-3',
    name: { en: 'Saad Al Qahtani' },
    city: { en: 'Riyadh' },
    rating: 5,
    date: '2026-07-21',
    text: {
      en: 'The post-handover follow-up is what sets them apart. They called a week later about weight and sleep, and sent a revised nutrition plan at no cost.',
    },
    item: { en: 'African Grey nutrition plan' },
  },
  {
    id: 'rev-4',
    name: { en: 'Haya Al Dosari' },
    city: { en: 'Khobar' },
    rating: 4,
    date: '2026-06-09',
    text: {
      en: 'The nutrition is excellent with clear batch dates, and my son noticed the plumage shine within a month. I only wish smaller trial sizes were available.',
    },
    item: { en: 'Oasis Nut & Fruit Blend' },
  },
  {
    id: 'rev-5',
    name: { en: 'Majed Al Harbi' },
    city: { en: 'Al Ahsa' },
    rating: 5,
    date: '2026-05-18',
    text: {
      en: 'I booked a private visit for my daughter and we sat with the cockatoo for half an hour. It never felt like a shop — it felt like a home that knows what it is doing.',
    },
    item: { en: 'Private showroom visit' },
  },
];

/** Last-resort offline fallback only. Live values come from public.delivery_zones. */
export const deliveryZones: DeliveryZone[] = [
  {
    id: 'al-ahsa',
    name: { en: 'Al Ahsa & Al Hofuf' },
    eta: { en: 'Same-day delivery' },
    fee: 25,
    freeOver: 500,
    active: true,
    sortOrder: 10,
    updatedAt: '',
  },
  {
    id: 'eastern',
    name: { en: 'Eastern Province (Dammam, Khobar, Jubail)' },
    eta: { en: '1–2 working days' },
    fee: 45,
    freeOver: 750,
    active: true,
    sortOrder: 20,
    updatedAt: '',
  },
  {
    id: 'riyadh',
    name: { en: 'Riyadh & Qassim' },
    eta: { en: '2–3 working days' },
    fee: 65,
    freeOver: 1000,
    active: true,
    sortOrder: 30,
    updatedAt: '',
  },
  {
    id: 'jeddah',
    name: { en: 'Jeddah, Makkah & Madinah' },
    eta: { en: '2–4 working days' },
    fee: 85,
    freeOver: 1200,
    active: true,
    sortOrder: 40,
    updatedAt: '',
  },
];

export const bundles: Bundle[] = [
  {
    id: 'grey-welcome-suite',
    name: { en: 'Complete African Grey Welcome Suite' },
    description: {
      en: 'A home, cage, nutrition, toys and a written care guide — everything an African Grey needs in its first week.',
    },
    image: '/images/habitat-aviary.jpg',
    price: 6450,
    compareAt: 7890,
    includes: [
      { en: 'Al Ahsa domed salon cage' },
      { en: 'African Grey pellets 1 kg' },
      { en: 'Golden Feathers supplement' },
      { en: 'Olive wood foraging ladder' },
      { en: 'Printed care guide' },
    ],
    productIds: [
      'ahsa-domed-salon-cage',
      'cold-pressed-grey-pellets',
      'golden-feathers-omega',
      'olive-wood-foraging-ladder',
    ],
    badge: { en: 'Most requested' },
  },
  {
    id: 'oasis-nutrition-starter',
    name: { en: 'Oasis Nutrition Starter' },
    description: {
      en: 'Three nutrition essentials for a full month with a medium bird, plus a ceramic measuring scoop.',
    },
    image: '/images/nutrition-bowls.jpg',
    price: 399,
    compareAt: 512,
    includes: [
      { en: 'African Grey pellets 1 kg' },
      { en: 'Nut & fruit blend' },
      { en: 'Omega-3 supplement' },
      { en: 'Ceramic scoop' },
    ],
    productIds: ['cold-pressed-grey-pellets', 'oasis-nut-fruit-blend', 'golden-feathers-omega'],
    badge: { en: 'Save 22%' },
  },
  {
    id: 'salon-habitat-refresh',
    name: { en: 'Salon Habitat Refresh' },
    description: {
      en: 'A domed habitat with a palm swing and enrichment — a complete refresh of the bird’s salon corner.',
    },
    image: '/images/habitat-tower.jpg',
    price: 2890,
    compareAt: 3420,
    includes: [
      { en: 'Al Ahsa domed salon cage' },
      { en: 'Palm rope swing' },
      { en: 'Brass bell & leather set' },
      { en: 'Home assembly service' },
    ],
    productIds: ['ahsa-domed-salon-cage', 'palm-rope-swing', 'brass-bell-leather-tassel'],
    badge: { en: 'Al Ahsa exclusive' },
  },
];

export const aboutStandards: TrustPillar[] = [
  {
    id: 'vet-standard',
    title: { en: 'Permanent veterinary oversight' },
    description: {
      en: 'A standing agreement with an avian veterinarian, and a pre-handover exam with a written report.',
    },
  },
  {
    id: 'ethical',
    title: { en: 'Ethical sourcing' },
    description: {
      en: 'Birds from licensed breeders only, with any unverified source refused regardless of the offer.',
    },
  },
  {
    id: 'habitat-design',
    title: { en: 'Behaviour-led habitats' },
    description: {
      en: 'We design the habitat around the bird’s behaviour first, then the salon.',
    },
  },
  {
    id: 'follow-up',
    title: { en: 'Post-handover follow-up' },
    description: {
      en: 'Two calls in the first month, and lifetime WhatsApp support for every keeper.',
    },
  },
];

export const boutiqueStats: Array<{ id: string; value: string; label: Bilingual }> = [
  { id: 'species', value: '24', label: { en: 'rare species under care' } },
  { id: 'clients', value: '', label: { en: 'Proudly Serving Clients Across Al Hofuf & Al Ahsa' } },
  { id: 'years', value: '12', label: { en: 'years in Al Ahsa' } },
];

export const searchPopular: Bilingual[] = [
  { en: 'African Grey' },
  { en: 'Cage' },
  { en: 'Nutrition' },
  { en: 'Macaw' },
  { en: 'Toys' },
];

export const navLinks: Array<{ to: string; labelKey: string }> = [
  { to: '/shop', labelKey: 'nav.shop' },
  { to: '/birds', labelKey: 'nav.birds' },
  { to: '/journal', labelKey: 'nav.journal' },
  { to: '/gallery', labelKey: 'nav.gallery' },
  { to: '/about', labelKey: 'nav.about' },
  { to: '/contact', labelKey: 'nav.contact' },
];
