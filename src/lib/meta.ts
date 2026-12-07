import { useEffect } from 'react';
import type { Bilingual } from '../types';
import { useLocale } from '../context/LocaleContext';
import { pickText } from '../i18n/localize';
import { SHOWROOM, openingHoursJsonLd } from './showroom';

type Localised = Bilingual | string;

export interface MetaOptions {
  title: Localised;
  description: Localised;
  /** Route path such as `/shop`; used for the canonical and alternates. */
  path: string;
  image?: string;
  type?: 'website' | 'product' | 'article';
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
  noindex?: boolean;
}

const JSON_LD_ID = 'birdlovers-route-jsonld';

/** Social card for routes that do not have a photograph of their own. */
const DEFAULT_SOCIAL_IMAGE = '/images/hero-macaw.jpg';

/**
 * The language lives in a query parameter rather than a path prefix, so the
 * Arabic document has its own real, shareable URL to point `hreflang` at.
 */
function localisedPath(path: string, lang: 'en' | 'ar'): string {
  if (lang !== 'ar') return path;
  return `${path}${path.includes('?') ? '&' : '?'}lang=ar`;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function upsertLink(rel: string, href: string, hreflang?: string): void {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let tag = document.head.querySelector<HTMLLinkElement>(selector);
  if (!tag) {
    tag = document.createElement('link');
    tag.rel = rel;
    if (hreflang) tag.hreflang = hreflang;
    document.head.appendChild(tag);
  }
  tag.href = href;
}

/**
 * Sets title, description, Open Graph, canonical, en/ar alternates and an
 * optional JSON-LD graph for the current route in the active language. Both
 * languages resolve to a real URL (`/path` and `/path?lang=ar`), so the
 * alternates are honest rather than three names for one document.
 */
export function useDocumentMeta({ title, description, path, image, type = 'website', jsonLd, noindex }: MetaOptions): void {
  const { lang } = useLocale();
  const pageTitle = pickText(title, lang);
  const pageDescription = pickText(description, lang);

  useEffect(() => {
    const origin = window.location.origin;
    const canonicalPath = localisedPath(path, lang);
    const canonical = `${origin}${canonicalPath}`;

    document.title = pageTitle;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

    upsertMeta('name', 'description', pageDescription);
    upsertMeta('property', 'og:site_name', 'PawNest');
    upsertMeta('property', 'og:title', pageTitle);
    upsertMeta('property', 'og:description', pageDescription);
    upsertMeta('property', 'og:type', type);
    upsertMeta('property', 'og:locale', lang === 'ar' ? 'ar_SA' : 'en_SA');
    upsertMeta('property', 'og:locale:alternate', lang === 'ar' ? 'en_SA' : 'ar_SA');
    upsertMeta('property', 'og:url', canonical);
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', pageTitle);
    upsertMeta('name', 'twitter:description', pageDescription);
    // Every route publishes a card image — its own when it has one, otherwise
    // the boutique hero — so a shared link never renders blank, and a route
    // without an image cannot inherit the previous page's photograph.
    const socialImage = image ?? DEFAULT_SOCIAL_IMAGE;
    const absoluteImage = socialImage.startsWith('http') ? socialImage : `${origin}${socialImage}`;
    upsertMeta('property', 'og:image', absoluteImage);
    upsertMeta('property', 'og:image:alt', pageTitle);
    upsertMeta('name', 'twitter:image', absoluteImage);
    upsertMeta('name', 'twitter:image:alt', pageTitle);
    upsertMeta(
      'name',
      'robots',
      noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large',
    );

    upsertLink('canonical', canonical);
    upsertLink('alternate', `${origin}${localisedPath(path, 'en')}`, 'en');
    upsertLink('alternate', `${origin}${localisedPath(path, 'ar')}`, 'ar');
    upsertLink('alternate', `${origin}${localisedPath(path, 'en')}`, 'x-default');

    const existing = document.getElementById(JSON_LD_ID);
    if (existing) existing.remove();
    if (jsonLd) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.id = JSON_LD_ID;
      script.textContent = JSON.stringify(jsonLd);
      document.head.appendChild(script);
    }

    return () => {
      const script = document.getElementById(JSON_LD_ID);
      if (script) script.remove();
    };
    // `title`/`description`/`jsonLd` are freshly constructed objects per render,
    // so the hook keys off their serialised content instead of identity.
  }, [path, type, image, noindex, lang, pageTitle, pageDescription, JSON.stringify(jsonLd ?? null)]);
}

/**
 * Breadcrumb trail for a detail route. Search engines use the positions to
 * render the path under the result instead of the raw URL.
 */
export function breadcrumbJsonLd(trail: Array<{ name: string; path: string }>): Record<string, unknown> {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${origin}${item.path}`,
    })),
  };
}

/**
 * LocalBusiness graph reused by the home and contact pages. Address, phone,
 * map and hours are read from `showroom.ts`, the same source the visible copy
 * and Aseel's answers use.
 */
export const localBusinessJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'PetStore',
  name: SHOWROOM.brand,
  description:
    'A curated avian boutique in Al Hofuf, Al Ahsa: rare parrots by private inquiry, architectural habitats, and premium nutrition.',
  address: {
    '@type': 'PostalAddress',
    streetAddress: SHOWROOM.address.street,
    addressLocality: SHOWROOM.address.city,
    addressRegion: SHOWROOM.address.region,
    addressCountry: SHOWROOM.address.country,
  },
  telephone: SHOWROOM.phone.e164,
  email: SHOWROOM.email,
  hasMap: SHOWROOM.mapsUrl,
  openingHoursSpecification: openingHoursJsonLd,
  priceRange: 'SAR',
  currenciesAccepted: 'SAR',
  paymentAccepted: 'Cash, mada, bank transfer',
  areaServed: [
    { '@type': 'City', name: 'Al Hofuf' },
    { '@type': 'AdministrativeArea', name: 'Al Ahsa' },
    { '@type': 'Country', name: 'Saudi Arabia' },
  ],
};
