import type { BirdSize, Bilingual, CategoryId, Product, SpeciesFamily } from '../types';
import { applyCmsToProducts } from '../lib/cmsStore';

export const categoryLabels: Record<CategoryId, Bilingual> = {
  'rare-parrots': { en: 'Rare Parrots' },
  'cages-habitats': { en: 'Cages & Habitats' },
  'food-nutrition': { en: 'Food & Nutrition' },
  'toys-enrichment': { en: 'Toys & Enrichment' },
  'care-grooming': { en: 'Care & Grooming' },
  'aquarium-fish': { en: 'Aquarium Fish' },
  tortoises: { en: 'Tortoises' },
  accessories: { en: 'Pet Accessories' },
};

export const sizeLabels: Record<BirdSize, Bilingual> = {
  small: { en: 'Small' },
  medium: { en: 'Medium' },
  large: { en: 'Large' },
};

const dimensionSpec = (value: string) => ({ label: { en: 'Dimensions' }, value: { en: value } });
const materialSpec = (value: string) => ({ label: { en: 'Materials' }, value: { en: value } });
const careSpec = (value: string) => ({ label: { en: 'Care' }, value: { en: value } });
const originSpec = (value: string) => ({ label: { en: 'Origin' }, value: { en: value } });

export const products: Product[] = [
  {
    id: 'majlis-flight-aviary',
    sku: 'AH-CAGE-185',
    name: {
      en: 'Majlis Flight Tower — Oak & Brass Aviary',
    },
    category: 'cages-habitats',
    brand: 'Al Ahsa Atelier',
    price: 4850,
    compareAt: 5600,
    images: ['/images/habitat-aviary.jpg', '/images/habitat-tower.jpg'],
    shortDescription: {
      en: 'A matte brass frame on a solid oak base at 185 cm — vertical flight space that belongs in a majlis.',
    },
    description: {
      en: 'This tower is designed to read as furniture before it reads as a cage. The base is humidity-sealed solid oak, the frame is matte brass with a bird-safe finish, and the upper ventilation bays keep air moving through an Al Ahsa summer.',
    },
    specs: [
      dimensionSpec('105 × 75 × 185 cm'),
      materialSpec('Solid oak · matte brass · 3 mm stainless mesh'),
      careSpec('Damp cloth and wood-safe oil monthly'),
      originSpec('Made in the Al Ahsa workshop'),
    ],
    sizes: ['medium', 'large'],
    rating: 4.9,
    reviewCount: 47,
    stock: 4,
    badges: [{ en: 'Exclusive' }],
    featured: true,
  },
  {
    id: 'ahsa-domed-salon-cage',
    sku: 'AH-CAGE-140',
    name: {
      en: 'Al Ahsa Domed Salon Cage — Oasis Green',
    },
    category: 'cages-habitats',
    brand: 'Al Ahsa Atelier',
    price: 2390,
    compareAt: 2750,
    images: ['/images/habitat-tower.jpg', '/images/habitat-aviary.jpg'],
    shortDescription: {
      en: 'A brass finial and wide doors in matte oasis green, 140 cm tall — made for salon corners.',
    },
    description: {
      en: 'A mid-size habitat with a domed top opening for easy daily dish changes and adjustable wooden perches. The powder coating is bird-safe and lick-resistance tested.',
    },
    specs: [
      dimensionSpec('80 × 60 × 140 cm'),
      materialSpec('Powder-coated steel · brass finial · ceramic dishes'),
      careSpec('Weekly wipe-down and hinge greasing every 6 months'),
      originSpec('Free home assembly across Al Ahsa'),
    ],
    sizes: ['small', 'medium'],
    rating: 4.8,
    reviewCount: 31,
    stock: 6,
    badges: [{ en: 'Free assembly' }],
    featured: true,
  },
  {
    id: 'riyadh-atrium-tower',
    sku: 'AH-CAGE-170',
    name: {
      en: 'Riyadh Atrium Tower — Wide Flight Habitat',
    },
    category: 'cages-habitats',
    brand: 'Maison Perroquet',
    price: 3150,
    images: ['/images/habitat-tower.jpg'],
    shortDescription: {
      en: 'Wide horizontal space with a removable lower tray and tile-safe anchoring.',
    },
    description: {
      en: 'Built for villas and open living rooms: flat castors that will not mark marble, and horizontal bars that encourage climbing instead of cramped vertical flight.',
    },
    specs: [
      dimensionSpec('120 × 80 × 170 cm'),
      materialSpec('Coated aluminium · beech · bird-safe ABS'),
      careSpec('Weekly cleaning of the lower tray'),
      originSpec('Imported and assembled in KSA'),
    ],
    sizes: ['medium', 'large'],
    rating: 4.7,
    reviewCount: 18,
    stock: 3,
    featured: false,
  },
  {
    id: 'heritage-sandstone-table-cage',
    sku: 'AH-CAGE-090',
    name: {
      en: 'Heritage Sandstone Table Cage',
    },
    category: 'cages-habitats',
    brand: 'Al Ahsa Atelier',
    price: 1180,
    images: ['/images/habitat-aviary.jpg'],
    shortDescription: {
      en: 'A 90 cm tabletop piece with a stone finish drawn from Al Ahsa’s mud-brick houses.',
    },
    description: {
      en: 'Suited to small birds and reception spaces, with a weighted base that stops wobble and a wide front door.',
    },
    specs: [
      dimensionSpec('60 × 45 × 90 cm'),
      materialSpec('Bird-safe stone composite · coated mesh'),
      careSpec('Damp cloth only — no harsh cleaners'),
      originSpec('Made in Al Ahsa'),
    ],
    sizes: ['small'],
    rating: 4.6,
    reviewCount: 22,
    stock: 9,
  },
  {
    id: 'cold-pressed-grey-pellets',
    sku: 'BL-NUT-001',
    name: {
      en: 'Cold-Pressed Pellets — African Grey Formula 1 kg',
    },
    category: 'food-nutrition',
    brand: 'Oasis Mills',
    price: 145,
    images: ['/images/nutrition-bowls.jpg'],
    shortDescription: {
      en: 'No artificial colours, rich in calcium and vitamin A for plumage and beak health.',
    },
    description: {
      en: 'Low-heat pressed to preserve enzymes and sealed with a clear batch date. Daily serving is 30–45 g for a medium bird.',
    },
    specs: [
      { label: { en: 'Weight' }, value: { en: '1 kg' } },
      { label: { en: 'Ingredients' }, value: { en: 'Corn · whole wheat · soy · calcium' } },
      { label: { en: 'Shelf life' }, value: { en: '12 months from batch date' } },
      originSpec('Blended in KSA'),
    ],
    sizes: ['small', 'medium', 'large'],
    rating: 4.9,
    reviewCount: 128,
    stock: 42,
    badges: [{ en: 'Bestseller' }],
    featured: true,
  },
  {
    id: 'oasis-nut-fruit-blend',
    sku: 'BL-NUT-014',
    name: {
      en: 'Oasis Nut & Fruit Blend 2 kg',
    },
    category: 'food-nutrition',
    brand: 'Oasis Mills',
    price: 189,
    compareAt: 225,
    images: ['/images/nutrition-bowls.jpg'],
    shortDescription: {
      en: 'Almonds, Brazil nuts and unsweetened papaya — a healthy reward that will not cause obesity.',
    },
    description: {
      en: 'The nut ratio is controlled so this stays a supplement, not a staple: 20 g a day maximum for a medium bird. Store cool and dry.',
    },
    specs: [
      { label: { en: 'Weight' }, value: { en: '2 kg' } },
      { label: { en: 'Ingredients' }, value: { en: 'Almond · Brazil nut · papaya · raisin' } },
      { label: { en: 'Shelf life' }, value: { en: '9 months' } },
      originSpec('Imported nuts, packed locally'),
    ],
    sizes: ['small', 'medium', 'large'],
    rating: 4.8,
    reviewCount: 96,
    stock: 33,
    featured: true,
  },
  {
    id: 'golden-feathers-omega',
    sku: 'BL-NUT-023',
    name: {
      en: 'Golden Feathers Omega-3 Supplement 250 ml',
    },
    category: 'food-nutrition',
    brand: 'Natura Avian',
    price: 96,
    images: ['/images/nutrition-bowls.jpg'],
    shortDescription: {
      en: 'Flax and chia oil drops to strengthen plumage after moulting season.',
    },
    description: {
      en: 'Add three drops to daily food. Recommended for six weeks, then a month’s pause to avoid over-supplementation.',
    },
    specs: [
      { label: { en: 'Volume' }, value: { en: '250 ml' } },
      { label: { en: 'Dosage' }, value: { en: '3 drops daily' } },
      careSpec('Refrigerate after opening'),
      originSpec('Veterinary-lab certified'),
    ],
    sizes: ['small', 'medium', 'large'],
    rating: 4.7,
    reviewCount: 64,
    stock: 51,
  },
  {
    id: 'hand-rearing-formula',
    sku: 'BL-NUT-031',
    name: {
      en: 'Hand-Rearing Weaning Formula 800 g',
    },
    category: 'food-nutrition',
    brand: 'Natura Avian',
    price: 128,
    images: ['/images/nutrition-bowls.jpg'],
    shortDescription: {
      en: 'A smooth, easily dissolved 22% protein formula — used under veterinary supervision only.',
    },
    description: {
      en: 'Intended for licensed breeders and critical weaning windows. Mix with 40 °C water and use within the hour.',
    },
    specs: [
      { label: { en: 'Weight' }, value: { en: '800 g' } },
      { label: { en: 'Protein' }, value: { en: '22%' } },
      careSpec('Freeze after opening'),
      originSpec('Vet-licensed production'),
    ],
    sizes: ['small', 'medium'],
    rating: 4.8,
    reviewCount: 41,
    stock: 21,
  },
  {
    id: 'vitality-seed-low-sunflower',
    sku: 'BL-NUT-045',
    name: {
      en: 'Daily Vitality Seed Mix — Low Sunflower 1.5 kg',
    },
    category: 'food-nutrition',
    brand: 'Oasis Mills',
    price: 78,
    images: ['/images/nutrition-bowls.jpg', '/images/nutrition-bowls.jpg'],
    shortDescription: {
      en: 'A balanced blend with low sunflower content to protect the liver and reduce aggression.',
    },
    description: {
      en: 'Use for variety, never as the sole diet. Contains millet, flax and hulled oats.',
    },
    specs: [
      { label: { en: 'Weight' }, value: { en: '1.5 kg' } },
      { label: { en: 'Sunflower' }, value: { en: 'Under 8%' } },
      { label: { en: 'Shelf life' }, value: { en: '10 months' } },
      originSpec('Al Ahsa · packed locally'),
    ],
    sizes: ['small', 'medium'],
    rating: 4.5,
    reviewCount: 73,
    stock: 58,
  },
  {
    id: 'olive-wood-foraging-ladder',
    sku: 'BL-TOY-008',
    name: {
      en: 'Olive Wood Foraging Ladder',
    },
    category: 'toys-enrichment',
    brand: 'PawNest Select',
    price: 165,
    images: ['/images/toys-wood.jpg'],
    shortDescription: {
      en: 'Untreated natural olive wood in three tiers — hides treats and rewards foraging.',
    },
    description: {
      en: 'Hangs from four brass hooks and takes fruit pieces or pellets. Replace rather than sterilise once the wood wears.',
    },
    specs: [
      dimensionSpec('45 × 20 × 8 cm'),
      materialSpec('Olive wood · hemp rope · brass hooks'),
      careSpec('Warm-water rinse and full drying before use'),
      originSpec('Local craft'),
    ],
    sizes: ['small', 'medium'],
    rating: 4.9,
    reviewCount: 58,
    stock: 27,
    featured: true,
  },
  {
    id: 'palm-rope-swing',
    sku: 'BL-TOY-012',
    name: {
      en: 'Hand-Woven Palm Rope Swing',
    },
    category: 'toys-enrichment',
    brand: 'PawNest Select',
    price: 210,
    images: ['/images/toys-wood.jpg'],
    shortDescription: {
      en: 'Hand-woven palm fibre on a wooden frame — climbing and balance work for every size.',
    },
    description: {
      en: 'Woven in Al Ahsa from sterilised palm fibre and rated to 4 kg. Encourages foot use instead of cage-bar clinging.',
    },
    specs: [
      dimensionSpec('35 × 35 × 45 cm'),
      materialSpec('Sterilised palm fibre · beech frame'),
      careSpec('Dry clean · replace when the weave frays'),
      originSpec('Hand-woven in Al Ahsa'),
    ],
    sizes: ['small', 'medium', 'large'],
    rating: 4.8,
    reviewCount: 44,
    stock: 19,
    badges: [{ en: 'Artisan' }],
    featured: true,
  },
  {
    id: 'brass-bell-leather-tassel',
    sku: 'BL-TOY-019',
    name: {
      en: 'Brass Bell & Leather Tassel Set',
    },
    category: 'toys-enrichment',
    brand: 'PawNest Select',
    price: 135,
    images: ['/images/toys-wood.jpg'],
    shortDescription: {
      en: 'A matte bell with vegetable-tanned leather strips for small and medium birds.',
    },
    description: {
      en: 'Chrome-free vegetable-tanned leather and a smooth-edged bell that cannot catch a beak. Monitor during first use.',
    },
    specs: [
      dimensionSpec('25 × 6 cm'),
      materialSpec('Matte brass · vegetable-tanned leather'),
      careSpec('Dry wipe only'),
      originSpec('Locally assembled'),
    ],
    sizes: ['small', 'medium'],
    rating: 4.6,
    reviewCount: 37,
    stock: 31,
  },
  {
    id: 'acacia-foraging-wheel',
    sku: 'BL-TOY-025',
    name: {
      en: 'Acacia Foraging Wheel',
    },
    category: 'toys-enrichment',
    brand: 'PawNest Select',
    price: 98,
    images: ['/images/toys-wood.jpg'],
    shortDescription: {
      en: 'A rotating wheel with hiding chambers that keeps a clever bird busy for twenty minutes.',
    },
    description: {
      en: 'Built for macaws, African Greys and Amazons. Fill with pellets and mount on the cage side with the safety clip.',
    },
    specs: [
      dimensionSpec('30 × 30 × 6 cm'),
      materialSpec('Solid acacia · stainless clip'),
      careSpec('Replace once cracks appear'),
      originSpec('Local craft'),
    ],
    sizes: ['medium', 'large'],
    rating: 4.7,
    reviewCount: 52,
    stock: 36,
  },
  {
    id: 'grooming-beak-care-kit',
    sku: 'BL-CARE-003',
    name: {
      en: 'Grooming & Beak Care Kit',
    },
    category: 'care-grooming',
    brand: 'Natura Avian',
    price: 175,
    images: ['/images/care-kit.jpg'],
    shortDescription: {
      en: 'Stainless tools, a smooth polishing step and a brush — no unnecessary sharp instruments.',
    },
    description: {
      en: 'For light home care between veterinary visits. Never use for deep trimming without professional supervision.',
    },
    specs: [
      { label: { en: 'Contents' }, value: { en: '6 stainless pieces · file · brush' } },
      materialSpec('Rust-resistant stainless · silicone grip'),
      careSpec('Sterilise before each use and dry fully'),
      originSpec('Veterinary approved'),
    ],
    sizes: ['small', 'medium', 'large'],
    rating: 4.7,
    reviewCount: 29,
    stock: 24,
  },
  {
    id: 'oasis-mist-bath-station',
    sku: 'BL-CARE-011',
    name: {
      en: 'Oasis Mist Bath Station',
    },
    category: 'care-grooming',
    brand: 'Natura Avian',
    price: 690,
    compareAt: 820,
    images: ['/images/care-kit.jpg', '/images/habitat-tower.jpg'],
    shortDescription: {
      en: 'Adjustable fine mist on a non-slip ceramic base — bath time without stress.',
    },
    description: {
      en: 'Mounts to the cage edge or wall with a silent pump and collection basin. Helps plumage condition in Al Ahsa’s dry air.',
    },
    specs: [
      dimensionSpec('28 × 22 × 38 cm'),
      materialSpec('Ceramic · bird-safe ABS · silent pump'),
      careSpec('Clean the basin after every use'),
      originSpec('Two-year warranty'),
    ],
    sizes: ['small', 'medium', 'large'],
    rating: 4.8,
    reviewCount: 33,
    stock: 12,
    featured: true,
  },
  {
    id: 'oasis-planted-nano-aquarium',
    sku: 'AQ-TANK-060',
    name: {
      en: 'Oasis Rimless Aquarium — 60 L Glass & Oak Cabinet',
    },
    category: 'aquarium-fish',
    speciesGroup: 'aquarium-fish',
    accessoryGroup: 'aquarium',
    brand: 'Al Ahsa Atelier',
    price: 1680,
    compareAt: 1920,
    images: ['/images/hero-aquarium.jpg', '/images/supplies-aquarium.jpg'],
    shortDescription: {
      en: 'Low-iron crystal glass 60 L aquarium on a sealed oak plinth with hidden filtration routing.',
    },
    description: {
      en: 'Engineered for living spaces and majlis corners: 8 mm optical glass, quiet rear hose routing, and a humidity-sealed solid oak stand.',
    },
    specs: [
      dimensionSpec('60 × 35 × 35 cm (Tank) · 90 cm stand'),
      materialSpec('Low-iron optical glass · solid oak · brass trim'),
      careSpec('Weekly 20% water change & glass wipe'),
      originSpec('Prepared & leak-tested in Al Hofuf'),
    ],
    rating: 4.9,
    reviewCount: 19,
    stock: 5,
    badges: [{ en: 'Aquarium' }],
  },
  {
    id: 'silent-lily-filtration-kit',
    sku: 'AQ-ACC-014',
    name: {
      en: 'Silent Canister & Glass Lily Filter Set',
    },
    category: 'accessories',
    speciesGroup: 'aquarium-fish',
    accessoryGroup: 'aquarium',
    brand: 'Oasis Hydro',
    price: 540,
    images: ['/images/supplies-aquarium.jpg'],
    shortDescription: {
      en: 'Borosilicate lily pipes, sintered bio-media rings, and a whisper-quiet circulation pump.',
    },
    description: {
      en: 'Maintains gentle surface agitation and biological clarity without noisy splashing in calm home salons.',
    },
    specs: [
      { label: { en: 'Flow rate' }, value: { en: '450 L/h adjustable' } },
      materialSpec('Borosilicate glass · sintered ceramic media'),
      careSpec('Rinse mechanical sponge in tank water monthly'),
      originSpec('Two-year pump warranty'),
    ],
    rating: 4.8,
    reviewCount: 24,
    stock: 16,
  },
  {
    id: 'full-spectrum-aquarium-led',
    sku: 'AQ-ACC-022',
    name: {
      en: 'Brass-Mount Full-Spectrum Aquarium LED & Water Care Kit',
    },
    category: 'accessories',
    speciesGroup: 'aquarium-fish',
    accessoryGroup: 'aquarium',
    brand: 'Oasis Hydro',
    price: 420,
    images: ['/images/supplies-aquarium.jpg', '/images/hero-aquarium.jpg'],
    shortDescription: {
      en: 'Programmable sunrise-to-moonlight LED bar paired with trace mineral water conditioner.',
    },
    description: {
      en: 'Brings out natural fish colours and healthy aquatic plant growth while avoiding harsh blue glare.',
    },
    specs: [
      dimensionSpec('45–65 cm extendable bracket'),
      materialSpec('Anodised aluminium · brushed brass mounts'),
      careSpec('Wipe lens dry weekly'),
      originSpec('One-year warranty'),
    ],
    rating: 4.7,
    reviewCount: 14,
    stock: 22,
  },
  {
    id: 'sandstone-oak-tortoise-habitat',
    sku: 'TR-HAB-110',
    name: {
      en: 'Al Ahsa Sandstone & Oak Tortoise Terrarium',
    },
    category: 'tortoises',
    speciesGroup: 'tortoises',
    accessoryGroup: 'tortoises',
    brand: 'Al Ahsa Atelier',
    price: 1890,
    compareAt: 2150,
    images: ['/images/hero-tortoise.jpg', '/images/supplies-tortoise.jpg'],
    shortDescription: {
      en: 'Ventilated glass-and-oak tabletop habitat sized for juvenile Mediterranean tortoises.',
    },
    description: {
      en: 'Combines unobstructed viewing, deep substrate tray depth for natural digging, and top mesh mounts for heat & UVB lamps.',
    },
    specs: [
      dimensionSpec('110 × 55 × 45 cm'),
      materialSpec('Solid oak frame · tempered glass · steel ventilation mesh'),
      careSpec('Spot-clean daily; refresh substrate quarterly'),
      originSpec('Built in the Al Ahsa workshop'),
    ],
    rating: 4.9,
    reviewCount: 15,
    stock: 4,
    badges: [{ en: 'Tortoise Habitat' }],
  },
  {
    id: 'brass-uvb-basking-climate-set',
    sku: 'TR-ACC-009',
    name: {
      en: 'Matte Brass UVB Basking Dome & Climate Kit',
    },
    category: 'accessories',
    speciesGroup: 'tortoises',
    accessoryGroup: 'tortoises',
    brand: 'Natura Reptilia',
    price: 465,
    images: ['/images/supplies-tortoise.jpg'],
    shortDescription: {
      en: 'Ceramic-socket brass lamp dome with calibrated digital thermometer-hygrometer.',
    },
    description: {
      en: 'Supports shell health and calcium synthesis with stable warm basking temperatures and clear humidity monitoring.',
    },
    specs: [
      { label: { en: 'Contents' }, value: { en: 'Brass dome · UVB bulb guide · digital sensor' } },
      materialSpec('Heat-rated ceramic socket · brushed brass shade'),
      careSpec('Replace UVB bulb every 6 months'),
      originSpec('Veterinary-recommended setup'),
    ],
    rating: 4.8,
    reviewCount: 21,
    stock: 18,
  },
  {
    id: 'ceramic-tortoise-feeding-hide-set',
    sku: 'TR-ACC-017',
    name: {
      en: 'Tortoise Timber Hide & Ceramic Feeding Dish Set',
    },
    category: 'accessories',
    speciesGroup: 'tortoises',
    accessoryGroup: 'tortoises',
    brand: 'PawNest Select',
    price: 240,
    images: ['/images/supplies-tortoise.jpg', '/images/hero-tortoise.jpg'],
    shortDescription: {
      en: 'Low-lip stoneware food and soaking dishes paired with an untreated natural bark shelter.',
    },
    description: {
      en: 'Shallow dishes keep substrate out of greens and allow easy tortoise entry for hydration.',
    },
    specs: [
      { label: { en: 'Contents' }, value: { en: '2 stoneware dishes · carved bark shelter' } },
      materialSpec('Food-safe glazed ceramic · untreated natural bark'),
      careSpec('Wash dishes daily with warm water'),
      originSpec('Curated by PawNest'),
    ],
    rating: 4.7,
    reviewCount: 17,
    stock: 25,
  },
];

// Boutique desk edits (price, stock, copy, new pieces) are applied once here so
// every page that imports the catalogue reads the same edited records.
applyCmsToProducts(products);

export const productById = (id: string): Product | undefined =>
  products.find((product) => product.id === id);

export const brands = Array.from(new Set(products.map((product) => product.brand)));

/*
 * Which species each habitat is sized for. Kept beside the catalogue so the
 * bird page and the product page read from one source.
 */
const habitatSpecies: Record<string, SpeciesFamily[]> = {
  'majlis-flight-aviary': ['macaw', 'cockatoo', 'amazon', 'african-grey'],
  'ahsa-domed-salon-cage': ['african-grey', 'amazon', 'eclectus'],
  'riyadh-atrium-tower': ['cockatoo', 'macaw', 'amazon'],
  'heritage-sandstone-table-cage': ['cockatiel', 'senegal', 'conure', 'eclectus'],
};

for (const product of products) {
  if (product.category === 'cages-habitats') {
    product.fitsSpecies = habitatSpecies[product.id] ?? [];
  }
  if (!product.accessoryGroup) {
    product.accessoryGroup = 'birds';
  }
  if (!product.speciesGroup) {
    product.speciesGroup =
      product.category === 'aquarium-fish'
        ? 'aquarium-fish'
        : product.category === 'tortoises'
          ? 'tortoises'
          : 'accessories';
  }
}

export const priceBounds = {
  min: Math.min(...products.map((product) => product.price)),
  max: Math.max(...products.map((product) => product.price)),
};
