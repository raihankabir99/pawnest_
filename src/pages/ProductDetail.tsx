import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Heart, Plus, ShieldCheck, Star, Truck, ZoomIn } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { useStore } from '../context/StoreContext';
import type { BirdSize } from '../types';
import { categoryLabels, sizeLabels } from '../data/products';
import { useCatalog } from '../lib/catalog';
import { birds, familyLabels } from '../data/birds';
import { pairedProductsForProduct } from '../lib/searchCatalog';
import { discountPercent, formatSAR } from '../lib/format';
import { priceFor, useProductDiscounts } from '../lib/productDiscounts';
import { waLink, waMessages } from '../lib/whatsapp';
import { breadcrumbJsonLd, useDocumentMeta } from '../lib/meta';
import { useTrackView } from '../lib/recentlyViewed';
import ProductCard from '../components/ui/ProductCard';
import QuantityStepper from '../components/ui/QuantityStepper';
import Arrow from '../components/ui/Arrow';
import ReviewsSection from '../components/reviews/ReviewsSection';
import RecentlyViewedStrip from '../components/ui/RecentlyViewedStrip';
import ResponsiveImage from '../components/ui/ResponsiveImage';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';

export default function ProductDetail() {
  const { id = '' } = useParams();
  const { products } = useCatalog();
  const product = products.find((item) => item.id === id);
  const { t, L, lang } = useLocale();
  const { addToCart, openCart, notify, toggleWishlist, isWishlisted } = useStore();

  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [zoom, setZoom] = useState(false);
  // The chosen size comes from the product's own `sizes` list, so no product
  // ever shows a selector it does not really offer.
  const [selectedSize, setSelectedSize] = useState<BirdSize | undefined>(
    product?.sizes?.[0],
  );
  const [justAdded, setJustAdded] = useState(false);
  const addedTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setActiveImage(0);
    setQuantity(1);
    setZoom(false);
    setJustAdded(false);
    setSelectedSize(product?.sizes?.[0]);
  }, [id, product]);


  useEffect(() => () => window.clearTimeout(addedTimerRef.current), []);

  useTrackView('product', product?.id ?? '');
  const discounts = useProductDiscounts();

  useDocumentMeta({
    title: product ? `${L(product.name)} · PawNest` : t('meta.productFallback'),
    description: product ? L(product.shortDescription) : t('meta.productFallbackDesc'),
    path: `/product/${id}`,
    type: 'product',
    image: product?.images[0],
    jsonLd: product
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: L(product.name),
            description: L(product.shortDescription),
            sku: product.sku,
            ...(product.brand?.trim() ? { brand: { '@type': 'Brand', name: product.brand.trim() } } : {}),
            ...(product.rating > 0 && product.reviewCount > 0
              ? {
                  aggregateRating: {
                    '@type': 'AggregateRating',
                    ratingValue: product.rating,
                    reviewCount: product.reviewCount,
                  },
                }
              : {}),
            offers: {
              '@type': 'Offer',
              priceCurrency: 'SAR',
              price: product.price,
              availability:
                product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              url:
                typeof window !== 'undefined'
                  ? `${window.location.origin}/product/${product.id}`
                  : `/product/${product.id}`,
            },
          },
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Shop', path: '/shop' },
            { name: L(product.name), path: `/product/${product.id}` },
          ]),
        ]
      : undefined,
  });

  const related = useMemo(
    () => (product ? pairedProductsForProduct(product, 3) : []),
    [product],
  );

  if (!product) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="text-[22px] font-bold text-emerald">{t('notFound.title')}</h1>
        <p className="mt-2 text-[13px] text-stone">{t('notFound.body')}</p>
        <Link to="/shop" className="btn-primary mt-5">
          {t('common.continueShopping')}
        </Link>
      </div>
    );
  }

  const saved = isWishlisted('product', product.id);
  const sizeOptionsForStock =
    (product.inventoryMode === 'variant' || product.category === 'cages-habitats' || product.category === 'accessories') &&
    Array.isArray(product.sizes)
      ? product.sizes
      : undefined;
  const selectedVariant = product.inventoryMode === 'variant'
    ? product.variants?.find((variant) => variant.active && variant.optionValues?.size === selectedSize)
    : undefined;
  const availableStock = product.inventoryMode === 'variant' ? (selectedVariant?.stock ?? 0) : product.stock;
  const outOfStock = availableStock <= 0;
  const lowStock = availableStock > 0 && availableStock <= 5;
  /** Today's price: a live shop discount first, then the catalogue comparison. */
  const displayPrice = selectedVariant
    ? (selectedVariant.price ?? product.price + (Number(selectedVariant.priceAdjustment) || 0))
    : product.price;
  const sale = priceFor({ id: product.id, price: displayPrice }, discounts);
  const comparisonPrice = sale.active ? sale.regularPrice : product.compareAt;
  const discount = sale.active ? sale.percent : discountPercent(displayPrice, product.compareAt);
  const gallery = product.images;
  const hasRealRating = typeof product.rating === 'number' && product.rating > 0 && product.reviewCount > 0;
  const productName = L(product.name);

  /**
   * Only a piece whose own physical size is a choice offers a size option —
   * habitats and accessories. Nutrition shows its `sizes` as compatibility
   * information, which is not a variant to pick.
   */
  const sizeOptions = sizeOptionsForStock;

  const handleAdd = (): boolean => {
    const chosenSize = sizeOptions && selectedSize ? { size: selectedSize } : undefined;
    if (outOfStock || justAdded) return false;
    addToCart(product.id, quantity, chosenSize);
    notify(t('toast.addedToCart'));
    setJustAdded(true);
    window.clearTimeout(addedTimerRef.current);
    addedTimerRef.current = window.setTimeout(() => setJustAdded(false), 900);
    return true;
  };

  const whatsappText = waMessages.product(
    productName,
    product.sku,
    formatSAR(sale.finalPrice),
    {
      lang,
      quantity,
      total: formatSAR(sale.finalPrice * quantity),
      sizes: product.sizes?.map((size) => L(sizeLabels[size])),
      selected: sizeOptions && selectedSize ? L(sizeLabels[selectedSize]) : undefined,
      compatibleSpecies: product.fitsSpecies?.map((family) => L(familyLabels[family])),
    },
  );

  const structuredSpecs = [
    // Brand sits with the real specifications, and only when the shop has one.
    ...(product.brand?.trim()
      ? [{ label: t('product.brandLabel'), value: product.brand.trim() }]
      : []),
    ...product.specs.map((spec) => ({
      label: L(spec.label),
      value: L(spec.value),
    })),
    ...(product.sizes && product.sizes.length > 0
      ? [
          {
            label: t('product.sizesTitle'),
            value: product.sizes.map((size) => L(sizeLabels[size])).join(' · '),
          },
        ]
      : []),
    ...(product.fitsSpecies && product.fitsSpecies.length > 0
      ? [
          {
            label: t('habitats.compatible'),
            value: product.fitsSpecies.map((family) => L(familyLabels[family])).join(' · '),
          },
        ]
      : []),
  ];

  const stockLabel = outOfStock
    ? t('common.outOfStock')
    : lowStock
      ? `${t('common.lowStock')} — ${availableStock} ${t('product.stockLeft')}`
      : `${t('common.inStock')} — ${availableStock} ${t('product.stockLeft')}`;

  const stockTone = outOfStock
    ? 'text-terracotta font-semibold'
    : lowStock
      ? 'text-gold-ink font-semibold'
      : 'text-emerald font-medium';

  return (
    <>
      <div className="container-page pb-28 pt-5 sm:pt-6 lg:pb-16 lg:pt-8">
        <nav
          aria-label="Breadcrumb"
          className="mb-4 flex flex-wrap items-center gap-1.5 text-[11px] text-stone sm:mb-5"
        >
          <Link to="/" className="transition hover:text-emerald">{t('common.home')}</Link>
          <span aria-hidden="true">/</span>
          <Link to="/shop" className="transition hover:text-emerald">{t('product.breadcrumb')}</Link>
          <span aria-hidden="true">/</span>
          <Link
            to={`/shop?category=${product.category}`}
            className="transition hover:text-emerald"
          >
            {L(categoryLabels[product.category] ?? { en: product.category })}
          </Link>
          <span aria-hidden="true">/</span>
          <span className="max-w-[190px] truncate text-ink/75 sm:max-w-none">{productName}</span>
        </nav>

        <div className="grid gap-6 sm:gap-8 lg:grid-cols-[1.04fr_0.96fr] lg:gap-12">
          <div>
            <div
              className="group relative overflow-hidden rounded-[22px] border border-hairline bg-sand"
              onMouseEnter={() => setZoom(true)}
              onMouseLeave={() => setZoom(false)}
              // The zoom origin is written straight to the image node: moving
              // the pointer must never re-render the page around the gallery.
              onMouseMove={(event) => {
                if (!zoom) return;
                const image = event.currentTarget.querySelector('img');
                if (!image) return;
                const rect = event.currentTarget.getBoundingClientRect();
                image.style.transformOrigin = `${
                  ((event.clientX - rect.left) / rect.width) * 100
                }% ${((event.clientY - rect.top) / rect.height) * 100}%`;
              }}
              onClick={() => setZoom((prev) => !prev)}
              role="img"
              aria-label={productName}
            >
              <div className="flex aspect-[4/3] w-full items-center justify-center p-2 sm:aspect-square sm:p-3 lg:aspect-[4/5] lg:p-4">
                <ResponsiveImage
                  src={gallery[activeImage] ?? gallery[0]}
                  alt={productName}
                  priority
                  sizes="(min-width: 1024px) 620px, 100vw"
                  className={`h-auto w-auto max-h-full max-w-full cursor-zoom-in object-contain object-center transition-transform duration-500 motion-reduce:transition-none ${
                    zoom ? 'scale-[1.85]' : 'scale-100'
                  }`}
                />
              </div>
              <span className="pointer-events-none absolute bottom-3 end-3 hidden items-center gap-1.5 rounded-full bg-ivory/92 px-2.5 py-1 text-[10px] font-medium text-stone backdrop-blur sm:inline-flex">
                <ZoomIn className="h-3 w-3" aria-hidden="true" />
                {t('product.zoomHint')}
              </span>
            </div>

            {gallery.length > 1 && (
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('product.gallery')}>
                {gallery.map((image, index) => (
                  <button
                    key={`${image}-${index}`}
                    type="button"
                    onClick={() => setActiveImage(index)}
                    aria-label={`${t('product.gallery')} ${index + 1}`}
                    aria-pressed={activeImage === index}
                    className={`overflow-hidden rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                      activeImage === index
                        ? 'border-gold ring-1 ring-gold'
                        : 'border-hairline hover:border-emerald/45'
                    }`}
                  >
                    <img
                      src={image}
                      alt=""
                      loading="lazy"
                      className="h-16 w-16 bg-sand object-contain object-center p-1 sm:h-20 sm:w-20"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-gold-ink">
              <span className="text-stone">{L(categoryLabels[product.category] ?? { en: product.category })}</span>
            </p>

            <h1 className="mt-2 text-balance text-[22px] font-bold leading-snug text-ink sm:text-[28px]">
              {productName}
            </h1>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-stone">
              {hasRealRating && (
                <>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden="true" />
                    <strong className="font-semibold text-ink">{product.rating.toFixed(1)}</strong>
                    <span>({product.reviewCount} {t('common.reviews')})</span>
                  </span>
                  <span className="h-3 w-px bg-hairline" aria-hidden="true" />
                </>
              )}
              <span>
                {t('product.sku')}: <span dir="ltr" className="tabular-nums text-ink/85">{product.sku}</span>
              </span>
            </div>

            <p className="mt-3.5 text-[13.5px] leading-relaxed text-stone">{L(product.shortDescription)}</p>

            <div className="mt-5 border-y border-hairline/80 py-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
                <span className="text-[26px] font-bold leading-none tabular-nums text-emerald sm:text-[28px]">
                  {formatSAR(sale.finalPrice)}
                </span>
                {comparisonPrice && comparisonPrice > sale.finalPrice && (
                  <span className="text-[13.5px] tabular-nums text-stone/75 line-through">
                    {formatSAR(comparisonPrice)}
                  </span>
                )}
                {discount > 0 && (
                  <span className="rounded-full bg-terracotta px-2.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                    −{discount}%
                  </span>
                )}
              </div>

              <p className={`mt-2 text-[11.5px] tabular-nums ${stockTone}`}>{stockLabel}</p>
              {outOfStock && (
                <p className="mt-1 text-[11.5px] text-stone">{t('product.outOfStockNote')}</p>
              )}
            </div>

            {sizeOptions && sizeOptions.length > 1 && (
              <div className="mt-4">
                <p
                  id="product-size-label"
                  className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone"
                >
                  {t('product.sizesTitle')}
                </p>
                <div
                  className="mt-2 flex flex-wrap gap-1.5"
                  role="group"
                  aria-labelledby="product-size-label"
                >
                  {sizeOptions.map((size) => {
                    const active = selectedSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(size)}
                        aria-pressed={active}
                        className={`inline-flex items-center rounded-full border px-3.5 py-1.5 text-[11.5px] font-medium transition ${
                          active
                            ? 'border-emerald bg-emerald text-ivory'
                            : 'border-hairline bg-white text-ink hover:border-emerald/45'
                        }`}
                      >
                        {L(sizeLabels[size])}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[10.5px] text-stone">
                  {L({
                    en: 'Your chosen size is kept with this item in the bag and on the order.',
                    ar: 'يُحفظ المقاس المختار مع هذه القطعة في الحقيبة وعلى الطلب.',
                  })}
                </p>
              </div>
            )}

            {product.fitsSpecies && product.fitsSpecies.length > 0 && (
              <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12px] text-stone">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone">
                  {t('habitats.compatible')}:
                </span>
                {product.fitsSpecies.map((family, index) => {
                  const match = birds.find((bird) => bird.family === family);
                  const label = L(familyLabels[family]);
                  return (
                    <span key={family} className="inline-flex items-center gap-2">
                      {index > 0 && <span className="text-stone/50" aria-hidden="true">·</span>}
                      {match ? (
                        <Link
                          to={`/birds/${match.id}`}
                          className="font-medium text-emerald underline decoration-gold/65 underline-offset-4 transition hover:text-emerald-deep"
                        >
                          {label}
                        </Link>
                      ) : (
                        <span className="font-medium text-ink">{label}</span>
                      )}
                    </span>
                  );
                })}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <QuantityStepper
                value={quantity}
                onChange={setQuantity}
                max={outOfStock ? 1 : Math.max(1, Math.min(availableStock, 20))}
              />
              <button
                type="button"
                onClick={handleAdd}
                disabled={outOfStock || justAdded}
                aria-busy={justAdded}
                className={`btn-primary min-w-[160px] flex-1 ${justAdded ? 'disabled:opacity-100' : ''}`}
              >
                {justAdded ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
                {outOfStock
                  ? t('common.outOfStock')
                  : justAdded
                    ? t('common.added')
                    : t('product.addToCart')}
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleWishlist('product', product.id);
                  notify(saved ? t('toast.wishlistRemoved') : t('toast.wishlistAdded'));
                }}
                aria-label={`${t('common.wishlist')}: ${productName}`}
                aria-pressed={saved}
                className={`btn-icon h-11 w-11 ${
                  saved ? 'border-terracotta/50 bg-white text-terracotta' : ''
                }`}
              >
                <Heart className={`h-4 w-4 ${saved ? 'fill-terracotta' : ''}`} aria-hidden="true" />
              </button>
            </div>

            <a
              href={waLink(whatsappText)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp mt-2.5 w-full"
            >
              <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
              {t('product.orderWhatsapp')}
            </a>
            <p className="mt-1.5 text-[11px] leading-relaxed text-stone" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
              {t('product.whatsappOpenNote')}
            </p>

            <div className="mt-5 space-y-2 border-t border-hairline/80 pt-4 text-[11.5px] leading-relaxed text-stone">
              <p className="flex items-start gap-2">
                <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                <span>{t('product.shippingNote')}</span>
              </p>
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                <span>{t('cartPage.secureNote')}</span>
              </p>
            </div>

            {structuredSpecs.length > 0 && (
              <div className="mt-6 border-t border-hairline/80 pt-5">
                <h2 className="text-[12px] font-bold uppercase tracking-[0.16em] text-ink">
                  {t('product.tabsSpecs')}
                </h2>
                <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {structuredSpecs.map((spec) => (
                    <div
                      key={spec.label}
                      className="rounded-xl border border-hairline bg-white/85 px-3.5 py-3"
                    >
                      <dt className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-stone">
                        {spec.label}
                      </dt>
                      <dd className="mt-1 text-[12px] font-medium leading-snug text-ink">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <div className="mt-6 border-t border-hairline/80 pt-5">
              <h2 className="text-[12px] font-bold uppercase tracking-[0.16em] text-ink">
                {t('product.tabsDesc')}
              </h2>
              <p className="mt-2.5 text-[13px] leading-[1.85] text-stone">{L(product.description)}</p>
            </div>
          </div>
        </div>

        <ReviewsSection targetType="product" targetId={product.id} />

        {related.length > 0 && (
          <section className="mt-14 border-t border-hairline pt-10" aria-labelledby="pairs-well-heading">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="pairs-well-heading" className="text-[20px] font-bold text-emerald sm:text-[24px]">
                  {t('product.related')}
                </h2>
                <p className="mt-1 text-[12.5px] text-stone">{t('product.relatedSub')}</p>
              </div>
              <Link
                to={`/shop?category=${product.category}`}
                className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald transition hover:text-emerald-deep"
              >
                {t('common.all')}
                <Arrow className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-3">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}

        <div className="mt-10">
          <RecentlyViewedStrip type="product" excludeId={product.id} />
        </div>
      </div>

      {/* Thumb-friendly sticky purchase bar for mobile */}
      <div
        data-birdbot-avoid="true"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-ivory/95 px-4 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-lg lg:hidden"
      >
        <div className="flex items-center gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold tabular-nums text-emerald">
              {formatSAR(sale.finalPrice * quantity)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (handleAdd()) {
                openCart();
              }
            }}
            disabled={outOfStock || justAdded}
            aria-busy={justAdded}
            className={`flex h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[12px] font-semibold transition ${
              outOfStock
                ? 'cursor-not-allowed border border-hairline bg-sand text-stone'
                : 'bg-emerald text-ivory hover:bg-emerald-deep'
            }`}
          >
            {justAdded ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : !outOfStock ? (
              <Plus className="h-4 w-4" aria-hidden="true" />
            ) : null}
            {outOfStock
              ? t('common.outOfStock')
              : justAdded
                ? t('common.added')
                : t('product.addToCart')}
          </button>
          <span className="flex h-11 shrink-0 items-center rounded-full border border-hairline px-3 text-[11px] tabular-nums text-stone">
            {t('common.qty')} {quantity}
          </span>
        </div>
      </div>
    </>
  );
}
