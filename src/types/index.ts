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

/** Unified catalogue item type stored in products.product_type. */
export type CatalogueItemType =
  | 'product'
  | 'bird'
  | 'tortoise'
  | 'aquarium-fish'
  | 'other-live-pet';

/** Live-pet profile stored in products.metadata.live. Empty values are omitted from the UI. */
export interface LivePetProfile {
  species?: string;
  family?: string | null;
  latinName?: string;
  ageLabel?: string;
  size?: string | null;
  sizeText?: string;
  availability?: string;
  vocal?: string | null;
  temperament?: string | null;
  lifespan?: string;
  origin?: string;
  temperamentNote?: string;
  diet?: string;
  care?: string;
  health?: string;
  minHabitat?: string;
  tier?: string | null;
  noiseLevel?: number | null;
  talkLevel?: number | null;
  traits?: string[];
}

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
  /** Unified catalogue item type. Missing on legacy/static records = ordinary product. */
  productType?: CatalogueItemType;
  /** Publication or creation timestamp from the database (ISO string). */
  createdAt?: string;
  /** Live-pet profile for bird, tortoise, aquarium fish and other live pets. */
  live?: LivePetProfile;
  /** Unified shop species tab and accessories cabinet shelf mapping. */
  speciesGroup?: Exclude<UnifiedShopSpecies, 'all'>;
  accessoryGroup?: AccessoryGroup;
  /** Optional maker name. `''` or missing means the shop has no brand for it. */
  brand?: string;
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
  /** Database inventory mode: one product-level count or one count per variant. */
  inventoryMode?: 'product' | 'variant';
  /** Active stock-bearing variants when `inventoryMode === 'variant'`. */
  variants?: ProductVariant[];
}

/** One database variant, with its own stock target and option values. */
export interface ProductVariant {
  id: string;
  sku: string;
  optionValues: Record<string, string>;
  price?: number | null;
  priceAdjustment: number;
  active: boolean;
  stock: number;
  sortOrder?: number;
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

export interface CartLineOptions {
  /** The size the customer chose from the product's own `sizes` list. */
  size?: BirdSize;
}

/** One Admin-approved Gallery tile, linked to its active product. */
export interface GalleryItem {
  product: Product;
  image: string;
  imageId?: string;
}

export interface CartLine {
  productId: string;
  /** Explicit stock-bearing variant, when the product uses variant inventory. */
  variantId?: string;
  quantity: number;
  /** Chosen product options. Absent for products that offer none. */
  options?: CartLineOptions;
  /** Stable line identity: `productId` or `productId|size=medium`. */
  key?: string;
}

/** WhatsApp ordering only: delivery to an address, or pickup at the showroom. */
export type FulfilmentMethod = 'delivery' | 'pickup';

/** Paying happens in person; staff set this by hand. No online payment exists. */
export type PaymentStatus = 'unpaid' | 'paid';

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
  active: boolean;
  sortOrder: number;
  updatedAt: string;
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
  /** The WhatsApp window was opened with this order. Not proof of sending. */
  | 'sent_whatsapp'
  | 'confirmed'
  | 'packed'
  | 'ready_for_pickup'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

/** Who changed what, and when. Kept on the order for the desk. */
export interface OrderEvent {
  status: OrderStatus;
  at: string;
  by?: string;
}

export interface OrderDeliveryDetails {
  city: string;
  area: string;
  address: string;
}

export interface OrderPickupDetails {
  showroom: string;
  /** `YYYY-MM-DD`, as the date input returns it. */
  date: string;
  time?: string;
}

export interface Order {
  id: string;
  createdAt: string;
  updatedAt?: string;
  lines: CartLine[];
  bundleLines?: CartBundleLine[];
  promoCode?: string;
  discountAmount?: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  zoneId: string;
  status: OrderStatus;
  /** Defaults to `delivery` for orders saved before pickup existed. */
  fulfilment?: FulfilmentMethod;
  delivery?: OrderDeliveryDetails;
  pickup?: OrderPickupDetails;
  /** `unpaid` until staff record the showroom payment. */
  paymentStatus?: PaymentStatus;
  paidAt?: string;
  paidBy?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  events?: OrderEvent[];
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

export type MobileHeroTone = 'light' | 'dark';

export type MobileHeroFocalPreset =
  | 'center'
  | 'lower-right'
  | 'lower-left'
  | 'lower-center'
  | 'upper-center'
  | 'subject-right'
  | 'subject-left';

export interface MobileHeroImageMeta {
  tone?: MobileHeroTone;
  focal?: MobileHeroFocalPreset;
}

export interface HeroSlide {
  id: string;
  speciesKey: 'birds' | 'aquarium-fish' | 'tortoises' | 'accessories';
  badge: Bilingual;
  title: Bilingual;
  subtitle: Bilingual;
  image: string;
  /** Optional portrait background used below 1024px; falls back to `image` when omitted. */
  mobileImage?: string;
  /** Optional ordered portrait gallery used below 1024px; first valid entry is primary. */
  mobileImages?: string[];
  /** Optional per-image overlay tone and focal position overrides keyed by image URL/path. */
  mobileImageMeta?: Record<string, MobileHeroImageMeta>;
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

export interface GalleryHeroImage {
  id: string;
  image: string;
  title: Bilingual;
  alt: Bilingual;
  visible: boolean;
  order: number;
}

export interface GalleryHeroConfig {
  enabled: boolean;
  autoplay: boolean;
  intervalMs: number;
  images: GalleryHeroImage[];
}

export interface ShopCategoryConfig {
  id: UnifiedShopSpecies;
  label: Bilingual;
  visible: boolean;
  order: number;
}

export interface BundleIncludeItem extends Bilingual {
  /** Stable identifier so editing EN/AR never depends on English text. */
  id: string;
}

export interface RoyalBundleConfig {
  id: string;
  /** Purchasability. Independent from public visibility. */
  enabled: boolean;
  /** Public card visibility. Missing means visible (legacy configs). */
  visible?: boolean;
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
  includes: BundleIncludeItem[];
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

/**
 * One promo rule as the owner manages it. Percent only: the older fixed-amount
 * rules stay readable through `PromoCodeRule`, but new ones are not created.
 */
export interface PromoRule {
  id: string;
  code: string;
  label: Bilingual;
  percent: number;
  /** Highest discount in SAR. `0` means no cap. */
  maxDiscount: number;
  minSubtotal: number;
  /** Minimum number of eligible pieces in the bag. */
  minQuantity: number;
  startsAt: string | null;
  endsAt: string | null;
  /** `0` means unlimited. */
  usageLimit: number;
  usedCount: number;
  active: boolean;
  archivedAt: string | null;
  notes: string;
  /** Every eligible product, before exclusions. */
  includeAll: boolean;
  includeProductIds: string[];
  includeCategories: CategoryId[];
  excludeProductIds: string[];
  allowAnimals: boolean;
  allowDiscounted: boolean;
  updatedAt: string;
}

/** One recorded use of a promo code on one order. Never deleted. */
export interface PromoRedemption {
  id: string;
  promoId: string;
  code: string;
  orderReference: string;
  customerPhone?: string;
  eligibleSubtotal: number;
  discountAmount: number;
  percent: number;
  createdAt: string;
}

/**
 * A product discount rule. The regular price is the catalogue price and is
 * never overwritten; this row only says when the product sells for less.
 */
export interface ProductDiscount {
  productId: string;
  regularPrice: number;
  percent: number;
  salePrice: number | null;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  updatedAt: string;
}

export interface StorefrontConfig {
  heroCarousel: HeroCarouselConfig;
  galleryHero: GalleryHeroConfig;
  shopCategories: ShopCategoryConfig[];
  royalBundle: RoyalBundleConfig;
  /** Legacy display-only list. Authoritative promo rules live in promo_codes. */
  promoCodes: PromoCodeRule[];
  /** Controls the complete homepage Offers section. */
  offersSectionVisible?: boolean;
  /** Controls public promotional copy, never backend eligibility. */
  promoVisible?: boolean;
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
  /** Seeded articles are published; a CMS article can be a draft. */
  status?: 'draft' | 'published';
  updatedAt?: string;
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

/** One frozen line snapshot; database rows also keep line keys, variants and options. */
export interface OrderPriceSnapshotLine {
  productId?: string | null;
  product_id?: string | null;
  variantId?: string | null;
  variant_id?: string | null;
  key?: string;
  lineKey?: string;
  lineType?: string;
  bundleId?: string | null;
  options?: CartLineOptions | Record<string, string>;
  quantity?: number;
  unitPrice?: number;
  regularPrice?: number;
  sku?: string | null;
  [field: string]: unknown;
}

/** Stored order draft created when a bag is handed to WhatsApp. */
export interface StoredOrder extends Order {
  reference: string;
  /** Stable UUID written to `order_drafts.id`; separate from local `id` and customer `reference`. */
  databaseId?: string;
  /** High-entropy client-only guest token proving ownership on retry/reconcile; never sent in payload JSON or WhatsApp messages. */
  guestAccessToken?: string;
  zoneName: Bilingual;
  /** Discount percentage frozen with the order, for the desk and the history. */
  promoPercent?: number;
  /** The part of the bag the promo code was allowed to touch. */
  eligibleSubtotal?: number;
  /** The unit prices the customer was shown, frozen at handoff. */
  priceSnapshot?: OrderPriceSnapshotLine[];
  /** Route the draft was created from. */
  sourcePage?: string;
  /** Primary key of the row in the shared database, once it is stored. */
  remoteId?: string;
  /** Optimistic concurrency version of the saved row. */
  version?: number;
  /** Explicit checkout attempt state; never proves WhatsApp delivery. */
  syncState?:
    | 'draft_local'
    | 'promo_reserved'
    | 'save_pending'
    | 'save_uncertain'
    | 'sync_failed'
    | 'server_persisted'
    | 'whatsapp_pending'
    | 'whatsapp_opened';
  /** Hash of the frozen commercial snapshot for this attempt. */
  commercialHash?: string;
  /** Staff action the preview record asks the server RPC to apply. */
  pendingStaffAction?: 'status' | 'payment' | 'confirm';
  /** Optional offline-only payment collection method recorded by staff. */
  paymentMethod?: 'cash' | 'pos_in_person' | 'whatsapp_confirmed' | 'other_offline';
  /** Optional offline-only source where staff received or confirmed payment. */
  paymentSource?: 'whatsapp' | 'in_person' | 'desk';
  /** Append-only payment audit copied from the server row. */
  paymentHistory?: Array<{
    paymentStatus?: string;
    at?: string;
    by?: string;
    paymentMethod?: string | null;
    paymentSource?: string | null;
  }>;
}

/** Optional marketing follow-up a customer explicitly opted into. */
export interface FollowUpRequest {
  id: string;
  /** Stable UUID written to `follow_up_requests.id`; separate from local `id`. */
  databaseId?: string;
  createdAt: string;
  name: string;
  phone: string;
  consent: boolean;
  channel: 'whatsapp' | 'call';
  reference?: string;
}
