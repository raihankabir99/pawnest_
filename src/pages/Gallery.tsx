import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, ImageOff } from 'lucide-react';
import type { Bilingual, GalleryItem, Product } from '../types';
import { useCatalog } from '../lib/catalog';
import { useLocale } from '../context/LocaleContext';
import { useDocumentMeta } from '../lib/meta';
import ResponsiveImage from '../components/ui/ResponsiveImage';
import GalleryPageFlipHero from '../components/gallery/GalleryPageFlipHero';
import GalleryBotanicalAccents from '../components/gallery/GalleryBotanicalAccents';

const PAGE_TITLE: Bilingual = {
  en: 'PawNest Our Gallery | Explore Our Collection',
  ar: 'معرض PawNest | استكشف مجموعتنا',
};

const PAGE_DESCRIPTION: Bilingual = {
  en: 'Explore the PawNest collection through our gallery of birds, pet essentials and accessories.',
  ar: 'استكشف مجموعة PawNest من خلال معرضنا المصوّر للطيور ومستلزمات الحيوانات والإكسسوارات.',
};

/** Landmark name for assistive technology; not painted on the page. */
const GALLERY_LABEL: Bilingual = {
  en: 'PawNest Gallery',
  ar: 'معرض PawNest',
};

function isUsableImage(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * One stable key per picture: the full-size file, its -480/-800 WebP variants
 * and its query string all resolve to the same asset name.
 */
function imageAssetKey(src: string): string {
  const file = src.trim().split(/[?#]/)[0].split('/').pop() ?? src;
  return file
    .replace(/-\d+\.(?:webp|jpe?g|png)$/i, '')
    .replace(/\.(?:webp|jpe?g|png)$/i, '')
    .toLowerCase();
}

/**
 * One tile per publicly listed product.
 *
 * The catalogue is the same `products` export the Shop and Product Details
 * pages use: locally hidden entries are already removed at import time
 * (`applyCmsToProducts`), and the shared `products` table only exposes
 * `status = 'active'` rows through RLS. Duplicate ids and products without a
 * usable image are skipped. A product's own first image is used unless another
 * tile already shows that asset; then its next unused existing image wins. When
 * every image it owns is already on screen, the first image is kept so the
 * product is never dropped.
 */
function buildGalleryItems(catalog: Product[]): GalleryItem[] {
  const seen = new Set<string>();
  const usedAssets = new Set<string>();
  const items: GalleryItem[] = [];
  for (const product of catalog) {
    if (!product?.id || seen.has(product.id)) continue;
    const candidates = (product.images ?? []).filter(isUsableImage).map((image) => image.trim());
    if (candidates.length === 0) continue;
    const image =
      candidates.find((candidate) => !usedAssets.has(imageAssetKey(candidate))) ?? candidates[0];
    seen.add(product.id);
    usedAssets.add(imageAssetKey(image));
    items.push({ product, image });
  }
  return items;
}

function GalleryTile({ item, priority }: { item: GalleryItem; priority: boolean }) {
  const { L } = useLocale();
  const [failed, setFailed] = useState(false);
  const { product, image } = item;
  const name = L(product.name);

  return (
    <Link
      to={`/product/${product.id}`}
      aria-label={name}
      data-mascot-hover="true"
      className="group relative block aspect-[4/5] overflow-hidden rounded-[22px] border border-hairline bg-sand transition-[border-color,box-shadow] duration-200 hover:border-gold/45 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 motion-reduce:transition-none"
    >
      {failed ? (
        <span className="flex h-full w-full items-center justify-center bg-sand text-gold-ink/70">
          <ImageOff className="h-5 w-5" aria-hidden="true" />
        </span>
      ) : (
        <ResponsiveImage
          src={image}
          alt=""
          ariaHidden
          priority={priority}
          sizes="(min-width: 1280px) 24vw, (min-width: 768px) 32vw, 48vw"
          className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.05] group-focus-visible:scale-[1.05] motion-reduce:transition-none motion-reduce:group-hover:scale-100 motion-reduce:group-focus-visible:scale-100"
          onError={() => setFailed(true)}
        />
      )}

      {/* Quiet wash and a centered Eye cue; no text sits on the photograph. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-emerald-deep/25 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <span
          aria-hidden="true"
          className="flex h-11 w-11 scale-95 items-center justify-center rounded-full border border-ivory/50 bg-ivory/95 text-emerald opacity-0 shadow-[0_18px_40px_-20px_rgba(8,42,32,0.65)] transition-[transform,opacity] duration-150 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100 motion-reduce:scale-100 motion-reduce:transition-none"
        >
          <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
      </span>
    </Link>
  );
}

export default function Gallery() {
  const { L } = useLocale();
  const { products, gallery, source } = useCatalog();
  const items = useMemo<GalleryItem[]>(
    () => (source === 'supabase' ? gallery : buildGalleryItems(products)),
    [products, gallery, source],
  );
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  useDocumentMeta({
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    path: '/gallery',
    type: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: L(PAGE_TITLE),
      description: L(PAGE_DESCRIPTION),
      url: origin ? `${origin}/gallery` : '/gallery',
      mainEntity: {
        '@type': 'ImageGallery',
        numberOfItems: items.length,
        image: items.map((item) => {
          const absolute =
            item.image.startsWith('http') || !origin ? item.image : `${origin}${item.image}`;
          return {
            '@type': 'ImageObject',
            contentUrl: absolute,
            name: L(item.product.name),
            about: {
              '@type': 'Product',
              name: L(item.product.name),
              url: origin ? `${origin}/product/${item.product.id}` : `/product/${item.product.id}`,
            },
          };
        }),
      },
    },
  });

  return (
    <section aria-label={L(GALLERY_LABEL)}>
      <GalleryPageFlipHero />
      <div className="relative overflow-hidden bg-ivory pb-6 pt-4 sm:pb-8 sm:pt-5 lg:pb-10 lg:pt-6">
        <GalleryBotanicalAccents variant="grid" />
        <div className="container-page relative z-[1]">
        {items.length === 0 ? (
          <div className="mx-auto max-w-md rounded-[22px] border border-hairline bg-white px-6 py-8 text-center sm:py-10">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sand text-gold-ink/70">
              <ImageOff className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-[14px] font-bold text-ink">
              {L({ en: 'Approved Gallery images will appear here.', ar: 'ستظهر صور المعرض المعتمدة هنا.' })}
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-stone">
              {L({
                en: 'The shop team approves each Gallery image from the Product Manager.',
                ar: 'يعتمد فريق المتجر كل صورة في المعرض من إدارة المنتجات.',
              })}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:gap-5 md:grid-cols-3 xl:grid-cols-4">
            {items.map((item) => (
              <GalleryTile key={`${item.product.id}-${item.image}`} item={item} priority={false} />
            ))}
          </div>
        )}
        </div>
      </div>
    </section>
  );
}
