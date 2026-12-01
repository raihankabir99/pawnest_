import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Heart, Plus, ShieldCheck, Star, Truck, ZoomIn } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { useStore } from '../context/StoreContext';
import { categoryLabels, productById, products, sizeLabels } from '../data/products';
import { discountPercent, formatSAR } from '../lib/format';
import { waLink, waMessages } from '../lib/whatsapp';
import ProductCard from '../components/ui/ProductCard';
import QuantityStepper from '../components/ui/QuantityStepper';
import Arrow from '../components/ui/Arrow';
import ReviewsSection from '../components/reviews/ReviewsSection';
import RecentlyViewedStrip from '../components/ui/RecentlyViewedStrip';
import ResponsiveImage from '../components/ui/ResponsiveImage';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';
import { birds, familyLabels } from '../data/birds';
import { breadcrumbJsonLd, useDocumentMeta } from '../lib/meta';
import { useTrackView } from '../lib/recentlyViewed';

export default function ProductDetail() {
  const { id = '' } = useParams();
  const product = productById(id);
  const { t, L, lang } = useLocale();
  const { addToCart, openCart, notify, toggleWishlist, isWishlisted } = useStore();

  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setActiveImage(0);
    setQuantity(1);
    setZoom(false);
  }, [id]);

  useTrackView('product', product?.id ?? '');

  useDocumentMeta({
    title: product
      ? { en: `${product.name.en} · PawNest` }
      : { en: 'Shop · PawNest' },
    description: product ? product.shortDescription : { en: 'The PawNest shop.' },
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
            brand: { '@type': 'Brand', name: product.brand },
            aggregateRating: {
              '@type': 'AggregateRating',
              ratingValue: product.rating,
              reviewCount: product.reviewCount,
            },
            offers: {
              '@type': 'Offer',
              priceCurrency: 'SAR',
              price: product.price,
              availability:
                product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              url: `${window.location.origin}/product/${product.id}`,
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
    () =>
      product
        ? products.filter((item) => item.id !== product.id && item.category === product.category).slice(0, 3)
        : [],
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
  const discount = discountPercent(product.price, product.compareAt);
  const gallery = product.images;

  const handleAdd = () => {
    addToCart(product.id, quantity);
    notify(t('toast.addedToCart'));
  };

  return (
    <>
      <div className="container-page pb-28 pt-6 lg:pb-16 lg:pt-8">
        <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone">
          <Link to="/" className="transition hover:text-emerald">{t('common.home')}</Link>
          <span aria-hidden="true">/</span>
          <Link to="/shop" className="transition hover:text-emerald">{t('common.all')}</Link>
          <span aria-hidden="true">/</span>
          <Link
            to={`/shop?category=${product.category}`}
            className="transition hover:text-emerald"
          >
            {L(categoryLabels[product.category])}
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink/70">{L(product.name)}</span>
        </nav>

        <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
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
              aria-label={L(product.name)}
            >
              <div className="aspect-[4/5] w-full sm:aspect-square lg:aspect-[4/5]">
                <ResponsiveImage
                  src={gallery[activeImage]}
                  alt={L(product.name)}
                  priority
                  sizes="(min-width: 1024px) 620px, 100vw"
                  className={`h-full w-full cursor-zoom-in object-cover transition-transform duration-500 ${
                    zoom ? 'scale-[1.9]' : 'scale-100'
                  }`}
                />
              </div>
              <span className="pointer-events-none absolute bottom-3 end-3 flex items-center gap-1.5 rounded-full bg-ivory/90 px-2.5 py-1 text-[10px] font-medium text-stone backdrop-blur">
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
                    className={`overflow-hidden rounded-xl border transition ${
                      activeImage === index ? 'border-gold' : 'border-hairline hover:border-emerald/40'
                    }`}
                  >
                    <img
                      src={image}
                      alt=""
                      loading="lazy"
                      className="h-16 w-16 object-cover sm:h-20 sm:w-20"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold-ink">
              {product.brand} · {L(categoryLabels[product.category])}
            </p>
            <h1 className="mt-2 text-[23px] font-bold leading-snug text-ink sm:text-[28px]">
              {L(product.name)}
            </h1>

            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-stone">
              <span className="flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-gold text-gold" aria-hidden="true" />
                <strong className="font-semibold text-ink">{product.rating.toFixed(1)}</strong>
                <span>({product.reviewCount} {t('common.reviews')})</span>
              </span>
              <span className="h-3 w-px bg-hairline" aria-hidden="true" />
              <span>{t('product.sku')}: <span dir="ltr">{product.sku}</span></span>
            </div>

            <p className="mt-4 text-[13px] leading-relaxed text-stone">{L(product.shortDescription)}</p>

            <div className="mt-5 flex flex-wrap items-end gap-3">
              <span className="text-[26px] font-bold leading-none tabular-nums text-emerald">
                {formatSAR(product.price)}
              </span>
              {product.compareAt && (
                <span className="text-[13px] tabular-nums text-stone/70 line-through">
                  {formatSAR(product.compareAt)}
                </span>
              )}
              {discount > 0 && (
                <span className="rounded-full bg-terracotta px-2.5 py-1 text-[10px] font-bold text-white">
                  {t('common.save')} {discount}%
                </span>
              )}
            </div>

            <div className="mt-3 flex items-center gap-2 text-[11px]">
              <span className={`h-1.5 w-1.5 rounded-full ${product.stock > 0 ? 'bg-emerald' : 'bg-terracotta'}`} aria-hidden="true" />
              <span className={product.stock > 0 ? 'text-emerald' : 'text-terracotta'}>
                {product.stock > 0
                  ? `${t('common.inStock')} — ${product.stock} ${t('product.stockLeft')}`
                  : t('common.outOfStock')}
              </span>
            </div>

            {product.sizes && product.sizes.length > 0 && (
              <div className="mt-5">
                <p className="field-label">{t('product.sizesTitle')}</p>
                <div className="flex flex-wrap gap-2">
                  {product.sizes.map((size) => (
                    <span
                      key={size}
                      className="rounded-full border border-hairline bg-white px-3 py-1.5 text-[11px] font-medium text-stone"
                    >
                      {L(sizeLabels[size])}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {product.fitsSpecies && product.fitsSpecies.length > 0 && (
              <div className="mt-4 rounded-2xl border border-hairline bg-sand/60 p-3.5">
                <p className="field-label !mb-1.5">{t('habitats.compatible')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {product.fitsSpecies.map((family) => {
                    const match = birds.find((bird) => bird.family === family);
                    const label = L(familyLabels[family]);
                    return match ? (
                      <Link
                        key={family}
                        to={`/birds/${match.id}`}
                        className="chip transition hover:border-emerald/40 hover:text-emerald"
                      >
                        {label}
                      </Link>
                    ) : (
                      <span key={family} className="chip">{label}</span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <QuantityStepper value={quantity} onChange={setQuantity} max={Math.max(1, Math.min(product.stock, 20))} />
              <button type="button" onClick={handleAdd} className="btn-primary flex-1" disabled={product.stock <= 0}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('product.addToCart')}
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleWishlist('product', product.id);
                  notify(saved ? t('toast.wishlistRemoved') : t('toast.wishlistAdded'));
                }}
                aria-label={t('common.wishlist')}
                aria-pressed={saved}
                className={`btn-icon h-11 w-11 ${saved ? 'border-terracotta text-terracotta' : ''}`}
              >
                <Heart className={`h-4 w-4 ${saved ? 'fill-terracotta' : ''}`} aria-hidden="true" />
              </button>
            </div>

            <a
              href={waLink(waMessages.product(L(product.name), product.sku, formatSAR(product.price)))}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp mt-2.5 w-full"
            >
              <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
              {t('product.orderWhatsapp')}
            </a>

            <div className="mt-4 grid gap-2 rounded-2xl border border-hairline bg-white p-4 text-[11px] text-stone">
              <p className="flex items-start gap-2">
                <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                {t('product.shippingNote')}
              </p>
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
                {t('cartPage.secureNote')}
              </p>
            </div>

            <div className="mt-6">
              <h2 className="text-[12px] font-bold uppercase tracking-[0.16em] text-ink">
                {t('product.tabsSpecs')}
              </h2>
              <dl className="mt-3 divide-y divide-hairline border-y border-hairline text-[11.5px]">
                {product.specs.map((spec) => (
                  <div key={spec.label.en} className="grid grid-cols-[38%_1fr] gap-3 py-2.5">
                    <dt className="text-stone">{L(spec.label)}</dt>
                    <dd className="font-medium text-ink">{L(spec.value)}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-5">
              <h2 className="text-[12px] font-bold uppercase tracking-[0.16em] text-ink">
                {t('product.tabsDesc')}
              </h2>
              <p className="mt-2 text-[12px] leading-[1.9] text-stone">{L(product.description)}</p>
            </div>
          </div>
        </div>

        <ReviewsSection targetType="product" targetId={product.id} />

        {related.length > 0 && (
          <section className="mt-14 border-t border-hairline pt-10">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[20px] font-bold text-emerald sm:text-[24px]">{t('product.related')}</h2>
                <p className="mt-1 text-[12px] text-stone">{t('product.relatedSub')}</p>
              </div>
              <Link
                to={`/shop?category=${product.category}`}
                className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald"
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
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-ivory/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-lg lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] text-stone">{product.brand}</p>
            <p className="text-[14px] font-bold tabular-nums text-emerald">
              {formatSAR(product.price * quantity)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              handleAdd();
              openCart();
            }}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-emerald px-4 text-[12px] font-semibold text-ivory"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {t('product.stickyLabel')}
          </button>
          {/* Read-only count: the interactive stepper sits beside “Add to bag”. */}
          <span className="flex h-11 shrink-0 items-center rounded-full border border-hairline px-3 text-[11px] tabular-nums text-stone">
            {t('common.qty')} {quantity}
          </span>
        </div>
      </div>
    </>
  );
}
