/**
 * Domain model for the PawNest storefront.
 *
 * Every record is shaped to be written straight into an owner dashboard
 * (inventory, orders, inquiries) later on: stable string ids, SKUs, stock
 * counts, availability states and timestamps are all present here.
 */

/** The boutique publishes English (LTR) and Arabic (RTL). */
export type Lang = 'en' | 'ar';
export type Direction = 'ltr' | 'rtl';

/**
 * Copy belonging to a record. English is always present — the seeded data, the
 * CMS overlay and every Supabase row carry it. `ar` is optional: when a record
 * (or the Arabic catalogue) has no translation, the English copy is shown
 * rather than a blank or an invented sentence.
 */
export interface Bilingual {
  en: string;
  ar?: string;
}

export type BirdSize = 'small' | 'medium' | 'large';

export type CategoryId =
  | 'rare-parrots'
  | 'cages-habitats'
  | 'food-nutrition'
  | 'toys-enrichment'
  | 'care-grooming'
  | 'aquarium-fish'
  | 'tortoises'
  | 'accessories';

export type UnifiedShopSpecies =
  | 'all'
  | 'birds'
  | 'aquarium-fish'
  | 'tortoises'
  | 'accessories';

export type AccessoryGroup = 'birds' | 'aquarium' | 'tortoises';

export interface Spec {
  label: Bilingual;
  value: Bilingual;
}

export interface Product {
  id: string;
  sku: string;
  name: Bilingual;
  category: CategoryId;
  /** Unified shop species tab and accessories cabinet shelf mapping. */
  speciesGroup?: Exclude<UnifiedShopSpecies, 'all'>;
  accessoryGroup?: AccessoryGroup;
  brand: string;
  price: number;
  compareAt?: number;
  images: string[];
  shortDescription: Bilingual;
  description: Bilingual;
  specs: Spec[];
  sizes?: BirdSize[];
  rating: number;
  reviewCount: number;
  stock: number;
  badges?: Bilingual[];
  featured?: boolean;
  curated?: boolean;
  bundleAddOnIds?: string[];
  /** Species this habitat is sized for — the bird ↔ habitat link. */
  fitsSpecies?: SpeciesFamily[];
}

export interface Category {
  id: CategoryId;
  name: Bilingual;
  tagline: Bilingual;
  description: Bilingual;
  image: string;
  href: string;
  itemCountLabel: Bilingual;
  span: 'hero' | 'tall' | 'wide' | 'standard';
}

export type SpeciesFamily =
  | 'macaw'
  | 'african-grey'
  | 'cockatoo'
  | 'conure'
  | 'eclectus'
  | 'amazon'
  | 'senegal'
  | 'cockatiel';

export type VocalAbility = 'moderate' | 'high' | 'exceptional';

export type Temperament = 'gentle' | 'playful' | 'social' | 'affectionate' | 'independent';

export interface Bird {
  id: string;
  slug: string;
  name: Bilingual;
  latinName: string;
  family: SpeciesFamily;
  vocal: VocalAbility;
  temperament: Temperament;
  size: BirdSize;
  ageMonths: number;
  ageLabel: Bilingual;
  lifespan: Bilingual;
  origin: Bilingual;
  images: string[];
  summary: Bilingual;
  temperamentNote: Bilingual;
  diet: Bilingual;
  care: Bilingual;
  health: Bilingual;
  /** Availability is always verified in person — never automated live stock. */
  availability: 'inquiry';
  traits: Bilingual[];
  featured?: boolean;
}

export interface CartLine {
  productId: string;
  quantity: number;
}

export interface CartBundleLine {
  bundleId: string;
  quantity: number;
}

export type WishlistType = 'product' | 'bird';

export interface WishlistEntry {
  type: WishlistType;
  id: string;
}

export interface DeliveryZone {
  id: string;
  name: Bilingual;
  eta: Bilingual;
  fee: number;
  freeOver: number;
}

export interface Review {
  id: string;
  name: Bilingual;
  city: Bilingual;
  rating: number;
  date: string;
  text: Bilingual;
  item: Bilingual;
}

export interface TrustPillar {
  id: string;
  title: Bilingual;
  description: Bilingual;
}

export interface Bundle {
  id: string;
  name: Bilingual;
  description: Bilingual;
  image: string;
  price: number;
  compareAt: number;
  includes: Bilingual[];
  productIds: string[];
  badge: Bilingual;
}

export type InquiryType = 'bird' | 'product' | 'visit' | 'general';

export interface Inquiry {
  id: string;
  type: InquiryType;
  referenceId?: string;
  /** Client-assigned reference like `PN-26-0001`, echoed in WhatsApp handoffs and desk views. */
  reference?: string;
  fullName: string;
  phone: string;
  /** Optional — the desk can follow up by email as well as WhatsApp. */
  email?: string;
  city?: string;
  preferredDate?: string;
  message: string;
  createdAt: string;
  status: 'new' | 'contacted' | 'closed';
  /** Free-text follow-up note kept by staff. */
  staffNotes?: string;
  /** Route the inquiry was submitted from, e.g. `/birds/congo-grey`. */
  sourcePage?: string;
  /** Short topic label, e.g. `visit` or `bird`. */
  topic?: string;
  /** Primary key of the row in the shared database, once it is stored. */
  remoteId?: string;
}

export type OrderStatus =
  | 'draft'
  | 'sent_whatsapp'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface Order {
  id: string;
  createdAt: string;
  lines: CartLine[];
  bundleLines?: CartBundleLine[];
  promoCode?: string;
  discountAmount?: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  zoneId: string;
  status: OrderStatus;
  customer: {
    fullName: string;
    phone: string;
    city: string;
    notes?: string;
  };
}

export type LightingMood = 'morning' | 'golden' | 'evening';

export type ReviewModerationStatus = 'pending' | 'approved' | 'rejected';

/** A review written in the storefront by a visitor, moderated before public listing. */
export interface UserReview {
  id: string;
  remoteId?: string;
  targetType: 'product' | 'bird';
  targetId: string;
  name: string;
  city: string;
  rating: number;
  text: string;
  /** Small data-URL preview of the uploaded photo. */
  photo?: string;
  orderRef?: string;
  verified: boolean;
  status: ReviewModerationStatus;
  staffNote?: string;
  createdAt: string;
}

export type QuestionStatus = 'pending' | 'published' | 'hidden';

export interface ProductQuestion {
  id: string;
  remoteId?: string;
  targetType: 'product' | 'bird';
  targetId: string;
  authorName: string;
  question: string;
  answer?: string;
  answeredBy?: string;
  answeredAt?: string;
  status: QuestionStatus;
  createdAt: string;
}

export type ClinicVerificationStatus =
  | 'pending'
  | 'under_review'
  | 'verified'
  | 'rejected'
  | 'expired'
  | 'suspended';

export type ClinicSpecialtyCategory =
  | 'avian'
  | 'aquatic'
  | 'tortoise_exotic'
  | 'general';

export interface VetClinic {
  id: string;
  remoteId?: string;
  name: string;
  city: string;
  area?: string;
  address: string;
  phone?: string;
  mapsUrl?: string;
  openingHours?: string;
  specialties: ClinicSpecialtyCategory[];
  services: string[];
  description?: string;
  verificationStatus: ClinicVerificationStatus;
  verified: boolean;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  verifiedByLabel?: string | null;
  identitySource?: string;
  addressSource?: string;
  contactSource?: string;
  specialtySource?: string;
  evidenceReference?: string;
  reviewDueAt?: string | null;
  statusReason?: string;
  active: boolean;
  cloudSynced?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HeroSlide {
  id: string;
  speciesKey: 'birds' | 'aquarium-fish' | 'tortoises' | 'accessories';
  badge: Bilingual;
  title: Bilingual;
  subtitle: Bilingual;
  image: string;
  alt: Bilingual;
  ctaLabel: Bilingual;
  ctaHref: string;
  specLabel: Bilingual;
  specDetail: Bilingual;
  visible: boolean;
  order: number;
}

export interface HeroCarouselConfig {
  autoplay: boolean;
  intervalMs: number;
  slides: HeroSlide[];
}

export interface ShopCategoryConfig {
  id: UnifiedShopSpecies;
  label: Bilingual;
  visible: boolean;
  order: number;
}

export interface RoyalBundleConfig {
  id: string;
  enabled: boolean;
  badge: Bilingual;
  title: Bilingual;
  subtitle: Bilingual;
  description: Bilingual;
  image: string;
  price: number;
  compareAt: number;
  promoCode?: string;
  campaignEndsAt?: string | null;
  availabilityLabel: Bilingual;
  productIds: string[];
  includes: Bilingual[];
  termsNote?: Bilingual;
}

export interface PromoCodeRule {
  code: string;
  label: Bilingual;
  type: 'percent' | 'fixed';
  value: number;
  minSubtotal?: number;
  active: boolean;
  expiresAt?: string | null;
}

export interface StorefrontConfig {
  heroCarousel: HeroCarouselConfig;
  shopCategories: ShopCategoryConfig[];
  royalBundle: RoyalBundleConfig;
  promoCodes: PromoCodeRule[];
  updatedAt: string | null;
}

export interface ArticleSection {
  heading: Bilingual;
  body: Bilingual;
}

export interface Article {
  id: string;
  slug: string;
  title: Bilingual;
  excerpt: Bilingual;
  category: Bilingual;
  readMinutes: number;
  publishedAt: string;
  hero: string;
  sections: ArticleSection[];
  takeaways: Bilingual[];
  relatedBirdIds: string[];
  relatedProductIds: string[];
}

/** Commercial figures that do not belong inside a bird's care file. */
export interface BirdMeta {
  tier: 'entry' | 'mid' | 'premium';
  priceFrom: number;
  spaceLevel: 'compact' | 'roomy' | 'estate';
  sizeLevel: 1 | 2 | 3 | 4 | 5;
  noiseLevel: 1 | 2 | 3 | 4 | 5;
  talkLevel: 1 | 2 | 3 | 4 | 5;
  minHabitat: Bilingual;
}

/** Stored order draft created when a bag is handed to WhatsApp. */
export interface StoredOrder extends Order {
  reference: string;
  zoneName: Bilingual;
  /** Route the draft was created from. */
  sourcePage?: string;
  /** Primary key of the row in the shared database, once it is stored. */
  remoteId?: string;
}

/** Optional marketing follow-up a customer explicitly opted into. */
export interface FollowUpRequest {
  id: string;
  createdAt: string;
  name: string;
  phone: string;
  consent: boolean;
  channel: 'whatsapp' | 'call';
  reference?: string;
}
