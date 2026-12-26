import { useSyncExternalStore } from 'react';
import type {
  GalleryHeroImage,
  HeroCarouselConfig,
  HeroSlide,
  PromoCodeRule,
  RoyalBundleConfig,
  ShopCategoryConfig,
  StorefrontConfig,
} from '../types';
import { STORAGE_KEYS, driver } from './persistence';
import { dedupeValidMobileImages, sanitizeMobileImageMeta } from './mobileHeroImages.mjs';
import { normaliseBundleIncludes } from './promotions';
import { supabase } from './supabase';

const EVENT = 'pawnest:storefront-config';

const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-birds',
    speciesKey: 'birds',
    badge: { en: 'Birds · Private Inquiry', ar: 'الطيور · استفسار خاص' },
    title: { en: 'Health-Documented Rare Parrots', ar: 'ببغاوات نادرة موثّقة صحيًا' },
    subtitle: {
      en: 'African Greys, macaws, and cockatoos with clear care notes and showroom introductions.',
      ar: 'رمادي أفريقي ومكاو وكوكاتو بمعلومات عناية واضحة وزيارات تعريفية في المعرض.',
    },
    image: '/images/hero-macaw.jpg',
    mobileImage: '/images/hero-macaw-mobile.jpg',
    mobileImages: [
      '/images/hero-macaw-mobile.jpg',
      '/images/hero-cockatoo-mobile.jpg',
      '/images/hero-scarlet-macaw-palm-mobile.jpg',
      '/images/hero-blue-gold-macaw-mobile.jpg',
      '/images/hero-cockatoo-palm-mobile.jpg',
    ],
    alt: {
      en: 'A blue-and-gold macaw on a brass perch in the PawNest studio',
      ar: 'مكاو أزرق وذهبي على مجثم نحاسي في استوديو PawNest',
    },
    ctaLabel: { en: 'Explore Birds', ar: 'استكشف الطيور' },
    ctaHref: '/birds',
    specLabel: { en: 'African Grey · Congo', ar: 'الرمادي الأفريقي · الكونغو' },
    specDetail: { en: '2 years · Pellets + nuts', ar: 'سنتان · حبيبات ومكسرات' },
    visible: true,
    order: 1,
  },
  {
    id: 'slide-aquarium',
    speciesKey: 'aquarium-fish',
    badge: { en: 'Aquarium Fish · Living Serenity', ar: 'أسماك الزينة · هدوء حي' },
    title: { en: 'Planted Aquariums & Freshwater Care', ar: 'أحواض مزروعة وعناية بالمياه العذبة' },
    subtitle: {
      en: 'Rimless glass habitats, silent canister filtration, and balanced lighting for living rooms.',
      ar: 'أحواض زجاجية صافية، وفلاتر هادئة، وإضاءة متوازنة للمجالس.',
    },
    image: '/images/hero-aquarium.jpg',
    mobileImage: '/images/hero-aquarium-mobile.jpg',
    mobileImages: [
      '/images/hero-aquarium-mobile.jpg',
      '/images/hero-aquarium-fish-mobile.jpg',
      '/images/hero-aquarium-coral-mobile.jpg',
      '/images/hero-aquarium-discus-mobile.jpg',
    ],
    mobileImageMeta: {
      '/images/hero-aquarium-coral-mobile.jpg': { tone: 'dark' },
    },
    alt: {
      en: 'Rimless planted freshwater aquarium on an oak and brass cabinet in a sunlit salon',
      ar: 'حوض أسماك مزروع بزجاج صافٍ على خزانة بلوط ونحاس في صالون مضيء',
    },
    ctaLabel: { en: 'Browse Aquarium Fish', ar: 'تصفّح أحواض الأسماك' },
    ctaHref: '/shop?species=aquarium-fish',
    specLabel: { en: 'Oasis Rimless 60 L', ar: 'حوض الواحة الزجاجي 60 لتر' },
    specDetail: { en: 'Silent filter · Full-spectrum LED', ar: 'فلتر صامت · إضاءة كاملة الطيف' },
    visible: true,
    order: 2,
  },
  {
    id: 'slide-tortoises',
    speciesKey: 'tortoises',
    badge: { en: 'Tortoises · Desert & Oasis Craft', ar: 'السلاحف · حرفة الصحراء والواحة' },
    title: { en: 'Sunlit Sandstone & Oak Terrariums', ar: 'موائل الحجر الرملي والبلوط الدافئة' },
    subtitle: {
      en: 'Measured UVB basking equipment, natural hides, and stable thermal zones built to last.',
      ar: 'مصابيح UVB مدروسة ومخابئ طبيعية ومناطق حرارة متوازنة تدوم طويلًا.',
    },
    image: '/images/hero-tortoise.jpg',
    mobileImage: '/images/hero-tortoise-mobile.jpg',
    mobileImages: [
      '/images/hero-tortoise-mobile.jpg',
      '/images/hero-tortoise-palm-mobile.jpg',
    ],
    alt: {
      en: 'Greek tortoise resting inside a glass and solid oak sunlit terrarium with sandstone',
      ar: 'سلحفاة داخل حوض زجاج وبلوط صلب مع حجر رملي مضاء بالشمس',
    },
    ctaLabel: { en: 'Browse Tortoises & Habitats', ar: 'تصفّح السلاحف والبيوت' },
    ctaHref: '/shop?species=tortoises',
    specLabel: { en: 'Sandstone & Oak Habitat', ar: 'موطن الحجر الرملي والبلوط' },
    specDetail: { en: 'UVB dome · Dual ceramic dishes', ar: 'إضاءة UVB · أطباق سيراميك' },
    visible: true,
    order: 3,
  },
  {
    id: 'slide-accessories',
    speciesKey: 'accessories',
    badge: { en: 'Pet Accessories · Curated Craft', ar: 'إكسسوارات الحيوانات · اختيار متقن' },
    title: { en: 'Brass Perches, Filtration & Enrichments', ar: 'مجاثم النحاس والفلاتر والإثراء اليومي' },
    subtitle: {
      en: 'Carefully matched accessories across birds, aquariums, and tortoise habitats.',
      ar: 'مستلزمات متناغمة للطيور وأحواض الأسماك وموائل السلاحف.',
    },
    image: '/images/hero-accessories.jpg',
    mobileImage: '/images/hero-accessories-mobile.jpg',
    mobileImages: [
      '/images/hero-accessories-mobile.jpg',
      '/images/hero-accessories-perch-mobile.jpg',
    ],
    alt: {
      en: 'Curated brass perches, ceramic bowls, olive wood blocks, and palm rope accessories',
      ar: 'مجاثم نحاسية وأطباق سيراميك وقطع خشب زيتون وحبال نخيل مختارة',
    },
    ctaLabel: { en: 'Shop All Accessories', ar: 'تسوّق الإكسسوارات' },
    ctaHref: '/shop?species=accessories',
    specLabel: { en: 'All-Species Boutique Craft', ar: 'مستلزمات مختارة لكل الأنواع' },
    specDetail: { en: 'Same-day Al Ahsa dispatch', ar: 'شحن في اليوم نفسه بالأحساء' },
    visible: true,
    order: 4,
  },
];

const DEFAULT_GALLERY_HERO_IMAGES: GalleryHeroImage[] = [
  ['macaw', 'Scarlet Macaw', 'مكاو سكارليت', '/images/hero-macaw.jpg'],
  ['african-grey', 'African Grey', 'الببغاء الرمادي الأفريقي', '/images/bird-grey.jpg'],
  ['sun-conure', 'Sun Conure', 'كونيور الشمس', '/images/bird-conure.jpg'],
  ['umbrella-cockatoo', 'Umbrella Cockatoo', 'كوكاتو المظلة', '/images/bird-cockatoo.jpg'],
  ['blue-fronted-amazon', 'Blue-Fronted Amazon', 'أمازون أزرق الجبهة', '/images/bird-amazon.jpg'],
  ['cockatiel', 'Cockatiel', 'كوكاتيل', '/images/bird-cockatiel.jpg'],
  ['senegal-parrot', 'Senegal Parrot', 'ببغاء السنغال', '/images/bird-senegal.jpg'],
].map(([id, en, ar, image], index) => ({
  id,
  image,
  title: { en, ar },
  alt: { en: `${en} at PawNest`, ar: `${ar} في PawNest` },
  visible: true,
  order: index + 1,
}));

const DEFAULT_SHOP_CATEGORIES: ShopCategoryConfig[] = [
  { id: 'all', label: { en: 'All Products', ar: 'جميع المنتجات' }, visible: true, order: 1 },
  { id: 'birds', label: { en: 'Birds', ar: 'الطيور' }, visible: true, order: 2 },
  { id: 'aquarium-fish', label: { en: 'Aquarium Fish', ar: 'أسماك الزينة' }, visible: true, order: 3 },
  { id: 'tortoises', label: { en: 'Tortoises', ar: 'السلاحف' }, visible: true, order: 4 },
  { id: 'accessories', label: { en: 'Accessories', ar: 'الإكسسوارات' }, visible: true, order: 5 },
];

const DEFAULT_ROYAL_BUNDLE: RoyalBundleConfig = {
  id: 'royal-starter-bundle',
  enabled: true,
  visible: true,
  badge: { en: 'Seasonal Offer', ar: 'عرض موسمي' },
  title: { en: 'Royal Starter Bundle', ar: 'باقة البداية الملكية' },
  subtitle: {
    en: 'Al Ahsa habitat, balanced cold-pressed nutrition, and daily foraging enrichment together.',
    ar: 'قفص صالون الأحساء وتغذية معصورة على البارد ولعبة بحث في باقة واحدة متوازنة.',
  },
  description: {
    en: 'Configured by our care desk using stocked salon pieces only — single add per bag with transparent itemized contents.',
    ar: 'باقة مُعدّة من مكتب العناية باستخدام قطع المتجر المتوفرة فقط — إضافة واحدة لكل حقيبة وبمحتويات واضحة.',
  },
  image: '/images/habitat-tower.jpg',
  price: 2350,
  compareAt: 2700,
  promoCode: 'AHSA25',
  campaignEndsAt: null,
  availabilityLabel: { en: 'Available while stocked in Al Hofuf', ar: 'متوفر حسب المخزون في الهفوف' },
  productIds: ['ahsa-domed-salon-cage', 'cold-pressed-grey-pellets', 'olive-wood-foraging-ladder'],
  includes: [
    {
      id: 'royal-include-cage',
      en: 'Al Ahsa Domed Salon Cage — Oasis Green',
      ar: 'قفص صالون الأحساء المقبّب — أخضر الواحة',
    },
    {
      id: 'royal-include-pellets',
      en: 'Cold-Pressed Pellets — African Grey Formula 1 kg',
      ar: 'حبيبات معصورة على البارد — تركيبة الرمادي الأفريقي 1 كجم',
    },
    {
      id: 'royal-include-ladder',
      en: 'Olive Wood Foraging Ladder',
      ar: 'سلّم البحث عن الطعام من خشب الزيتون',
    },
    {
      id: 'royal-include-guide',
      en: 'Showroom Printed Care Guide',
      ar: 'دليل العناية المطبوع من المعرض',
    },
  ],
  termsNote: {
    en: 'Single bundle per bag while stocked; promo code AHSA25 applies on eligible orders over 150 SAR.',
    ar: 'باقة واحدة لكل طلب حسب التوفر؛ ويُطبّق رمز الخصم AHSA25 على الطلبات المؤهلة فوق 150 ر.س.',
  },
};

const DEFAULT_PROMO_CODES: PromoCodeRule[] = [
  {
    code: 'AHSA25',
    label: { en: 'Al Ahsa Boutique 25% Savings', ar: 'خصم بوتيك الأحساء 25%' },
    type: 'percent',
    value: 25,
    minSubtotal: 150,
    active: true,
    expiresAt: null,
  },
];

export const DEFAULT_STOREFRONT_CONFIG: StorefrontConfig = {
  heroCarousel: {
    autoplay: true,
    intervalMs: 5500,
    slides: DEFAULT_HERO_SLIDES,
  },
  galleryHero: {
    enabled: true,
    autoplay: true,
    intervalMs: 4800,
    images: DEFAULT_GALLERY_HERO_IMAGES,
  },
  shopCategories: DEFAULT_SHOP_CATEGORIES,
  royalBundle: DEFAULT_ROYAL_BUNDLE,
  promoCodes: DEFAULT_PROMO_CODES,
  offersSectionVisible: true,
  promoVisible: true,
  updatedAt: null,
};

let cache: StorefrontConfig | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function numberOr(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Missing data falls back to defaults; explicitly empty data, zero prices, and
 * disabled switches are preserved. Defaults come back only through Reset.
 */
export function mergeWithDefaults(raw: Partial<StorefrontConfig> | null | undefined): StorefrontConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_STOREFRONT_CONFIG;

  const slides = Array.isArray(raw.heroCarousel?.slides)
    ? raw.heroCarousel.slides
        .map((slide, index) => {
          const {
            mobileImage: _defaultMobile,
            mobileImages: _defaultMobileImages,
            mobileImageMeta: _defaultMobileMeta,
            ...fallbackRest
          } =
            DEFAULT_HERO_SLIDES.find((item) => item.id === slide.id) ??
            DEFAULT_HERO_SLIDES[index % DEFAULT_HERO_SLIDES.length];
          const hasExplicitMobileImages = Array.isArray(slide.mobileImages);
          const cleanedMobileImages = hasExplicitMobileImages
            ? dedupeValidMobileImages(slide.mobileImages)
            : undefined;
          const cleanedMeta =
            slide.mobileImageMeta && typeof slide.mobileImageMeta === 'object'
              ? sanitizeMobileImageMeta(slide.mobileImageMeta)
              : undefined;
          return {
            ...fallbackRest,
            ...slide,
            ...(typeof slide.mobileImage === 'string' ? { mobileImage: slide.mobileImage } : {}),
            ...(hasExplicitMobileImages ? { mobileImages: cleanedMobileImages } : {}),
            ...(cleanedMeta && Object.keys(cleanedMeta).length > 0 ? { mobileImageMeta: cleanedMeta } : {}),
            order: typeof slide.order === 'number' ? slide.order : index + 1,
            visible: slide.visible !== false,
          };
        })
        .sort((a, b) => a.order - b.order)
    : DEFAULT_STOREFRONT_CONFIG.heroCarousel.slides;

  const shopCategories = Array.isArray(raw.shopCategories)
    ? raw.shopCategories
        .map((cat, index) => ({
          ...cat,
          order: typeof cat.order === 'number' ? cat.order : index + 1,
          visible: cat.visible !== false,
        }))
        .sort((a, b) => a.order - b.order)
    : DEFAULT_SHOP_CATEGORIES;

  const rawBundle = (
    raw.royalBundle && typeof raw.royalBundle === 'object' ? raw.royalBundle : {}
  ) as Partial<RoyalBundleConfig>;
  const royalBundle: RoyalBundleConfig = {
    ...DEFAULT_ROYAL_BUNDLE,
    ...rawBundle,
    enabled: rawBundle.enabled !== false,
    visible: rawBundle.visible !== false,
    price: numberOr(rawBundle.price, DEFAULT_ROYAL_BUNDLE.price),
    compareAt: numberOr(rawBundle.compareAt, DEFAULT_ROYAL_BUNDLE.compareAt),
    includes: normaliseBundleIncludes(rawBundle.includes, DEFAULT_ROYAL_BUNDLE.includes),
    productIds: Array.isArray(rawBundle.productIds)
      ? rawBundle.productIds.filter((id): id is string => typeof id === 'string')
      : DEFAULT_ROYAL_BUNDLE.productIds,
  };

  const promoCodes = Array.isArray(raw.promoCodes) ? raw.promoCodes : DEFAULT_PROMO_CODES;
  const galleryImages = Array.isArray(raw.galleryHero?.images)
    ? raw.galleryHero.images
        .filter((item) => item && typeof item.image === 'string' && item.image.trim())
        .map((item, index) => {
          const fallback = DEFAULT_GALLERY_HERO_IMAGES[index % DEFAULT_GALLERY_HERO_IMAGES.length];
          return {
            ...fallback,
            ...item,
            order: typeof item.order === 'number' ? item.order : index + 1,
            visible: item.visible !== false,
            title: item.title?.en ? item.title : fallback.title,
            alt: item.alt?.en ? item.alt : fallback.alt,
          };
        })
        .sort((a, b) => a.order - b.order)
    : DEFAULT_GALLERY_HERO_IMAGES;

  return {
    heroCarousel: {
      autoplay: raw.heroCarousel?.autoplay ?? DEFAULT_STOREFRONT_CONFIG.heroCarousel.autoplay,
      intervalMs:
        numberOr(raw.heroCarousel?.intervalMs, DEFAULT_STOREFRONT_CONFIG.heroCarousel.intervalMs) ||
        5500,
      slides,
    },
    galleryHero: {
      enabled: raw.galleryHero?.enabled !== false,
      autoplay: raw.galleryHero?.autoplay !== false,
      intervalMs: Math.max(2800, Math.min(15000, numberOr(raw.galleryHero?.intervalMs, 4800))),
      images: galleryImages,
    },
    shopCategories,
    royalBundle,
    promoCodes,
    offersSectionVisible: raw.offersSectionVisible !== false,
    promoVisible: raw.promoVisible !== false,
    updatedAt: raw.updatedAt ?? null,
  };
}

export function readStorefrontConfig(): StorefrontConfig {
  if (!cache) {
    const stored = driver.read<Partial<StorefrontConfig> | null>(STORAGE_KEYS.storefrontConfig, null);
    cache = mergeWithDefaults(stored);
  }
  return cache;
}

function persistLocal(next: StorefrontConfig): void {
  cache = next;
  driver.write(STORAGE_KEYS.storefrontConfig, next);
  if (isBrowser()) window.dispatchEvent(new CustomEvent(EVENT));
}

export function subscribeStorefrontConfig(listener: () => void): () => void {
  if (!isBrowser()) return () => undefined;
  const handler = () => listener();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.storefrontConfig) {
      cache = null;
      listener();
    }
  };
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function useStorefrontConfig(): StorefrontConfig {
  return useSyncExternalStore(subscribeStorefrontConfig, readStorefrontConfig, readStorefrontConfig);
}

export async function loadRemoteStorefrontConfig(): Promise<StorefrontConfig> {
  const local = readStorefrontConfig();
  if (!supabase) return local;
  try {
    const { data, error } = await supabase
      .from('storefront_config')
      .select('config_json, updated_at')
      .eq('id', 'global')
      .maybeSingle();
    if (error || !data) return local;
    const remoteJson = (data.config_json ?? {}) as Partial<StorefrontConfig>;
    if (Object.keys(remoteJson).length === 0) return local;
    const remoteUpdated = typeof data.updated_at === 'string' ? data.updated_at : null;
    if (local.updatedAt && remoteUpdated && local.updatedAt > remoteUpdated) {
      return local;
    }
    const merged = mergeWithDefaults({ ...remoteJson, updatedAt: remoteUpdated });
    persistLocal(merged);
    return merged;
  } catch {
    return local;
  }
}

export interface SaveStorefrontResult {
  ok: boolean;
  synced: boolean;
  conflict?: boolean;
  error?: string;
}

export async function saveStorefrontConfig(
  patch: Partial<Omit<StorefrontConfig, 'updatedAt'>>,
): Promise<SaveStorefrontResult> {
  const current = readStorefrontConfig();
  const updatedAt = new Date().toISOString();
  const next = mergeWithDefaults({
    ...current,
    ...patch,
    updatedAt,
  });

  let user: { id: string } | null = null;
  if (supabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      user = sessionData?.session?.user ?? null;
    } catch {
      user = null;
    }

    if (user) {
      const { data: remote, error: readError } = await supabase
        .from('storefront_config')
        .select('updated_at')
        .eq('id', 'global')
        .maybeSingle();
      const remoteMs = Date.parse(String(remote?.updated_at ?? ''));
      const localMs = Date.parse(String(current.updatedAt ?? ''));
      if (
        !readError &&
        Number.isFinite(remoteMs) &&
        Number.isFinite(localMs) &&
        remoteMs > localMs + 1000
      ) {
        return {
          ok: false,
          synced: false,
          conflict: true,
          error:
            'Newer storefront settings were published from another device. Reload latest before publishing your changes.',
        };
      }
    }
  }

  persistLocal(next);

  if (!supabase) {
    return { ok: true, synced: false, error: 'Saved locally on this device only — Supabase is not configured.' };
  }

  if (!user) {
    return {
      ok: true,
      synced: false,
      error: 'Saved on this device only — sign in with a Supabase admin account to publish globally.',
    };
  }

  const { error } = await supabase.from('storefront_config').upsert(
    {
      id: 'global',
      config_json: next,
      updated_by: user.id,
      updated_at: updatedAt,
    },
    { onConflict: 'id' },
  );

  if (error) {
    return { ok: true, synced: false, error: `Saved locally, but publishing to Supabase failed: ${error.message}` };
  }
  return { ok: true, synced: true };
}

export function resetStorefrontConfigLocal(): StorefrontConfig {
  persistLocal(DEFAULT_STOREFRONT_CONFIG);
  return DEFAULT_STOREFRONT_CONFIG;
}
