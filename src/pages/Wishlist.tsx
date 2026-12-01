import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { useLocale } from '../context/LocaleContext';
import { useStore } from '../context/StoreContext';
import { productById } from '../data/products';
import { birdById } from '../data/birds';
import { formatSAR } from '../lib/format';
import { useDocumentMeta } from '../lib/meta';
import PageHero from '../components/ui/PageHero';

export default function Wishlist() {
  const { t, L, lang } = useLocale();
  const { wishlist, toggleWishlist, addToCart, notify } = useStore();

  useDocumentMeta({
    title: { en: 'Saved pieces · PawNest' },
    description: { en: 'The parrots and habitats you saved at the PawNest boutique.' },
    path: '/wishlist',
    noindex: true,
  });

  const savedProducts = wishlist.flatMap((entry) => {
    if (entry.type !== 'product') return [];
    const product = productById(entry.id);
    return product ? [product] : [];
  });

  const savedBirds = wishlist.flatMap((entry) => {
    if (entry.type !== 'bird') return [];
    const bird = birdById(entry.id);
    return bird ? [bird] : [];
  });

  const empty = savedProducts.length === 0 && savedBirds.length === 0;

  return (
    <>
      <PageHero eyebrow={t('common.wishlist')} title={t('wishlistPage.title')} subtitle={t('wishlistPage.subtitle')} />

      <div className="container-page py-8 sm:py-10">
        {empty ? (
          <div className="rounded-2xl border border-hairline bg-white py-16 text-center">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-hairline bg-sand">
              <Heart className="h-6 w-6 text-gold" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-[16px] font-bold text-ink">{t('wishlistPage.empty')}</h2>
            <p className="mx-auto mt-1.5 max-w-sm text-[12px] leading-relaxed text-stone">{t('wishlistPage.emptyDesc')}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link to="/shop" className="btn-primary">{t('featured.viewAll')}</Link>
              <Link to="/birds" className="btn-outline">{t('birdsShowcase.viewAll')}</Link>
            </div>
          </div>
        ) : (
          <div className="space-y-10">
            {savedProducts.length > 0 && (
              <section>
                <h2 className="mb-4 flex items-center gap-2 text-[15px] font-bold text-emerald">
                  {t('wishlistPage.savedProducts')}
                  <span className="rounded-full bg-sand px-2 py-0.5 text-[10px] text-stone">{savedProducts.length}</span>
                </h2>
                <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {savedProducts.map((product) => (
                    <li key={product.id} className="flex gap-3.5 rounded-2xl border border-hairline bg-white p-3.5">
                      <Link to={`/product/${product.id}`} className="shrink-0">
                        <img
                          src={product.images[0]}
                          alt={L(product.name)}
                          loading="lazy"
                          className="h-[92px] w-[76px] rounded-xl border border-hairline object-cover"
                        />
                      </Link>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <Link
                          to={`/product/${product.id}`}
                          className="line-clamp-2 text-[12px] font-semibold leading-snug text-ink transition hover:text-emerald"
                        >
                          {L(product.name)}
                        </Link>
                        <span className="mt-1 text-[12px] font-bold tabular-nums text-emerald">
                          {formatSAR(product.price)}
                        </span>
                        <div className="mt-auto flex items-center gap-1.5 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              addToCart(product.id);
                              toggleWishlist('product', product.id);
                              notify(t('wishlistPage.addedToCart'));
                            }}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-emerald px-3 py-2 text-[10.5px] font-semibold text-ivory transition hover:bg-emerald-deep"
                          >
                            <ShoppingBag className="h-3 w-3" aria-hidden="true" />
                            {t('wishlistPage.moveToCart')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              toggleWishlist('product', product.id);
                              notify(t('toast.wishlistRemoved'));
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-stone transition hover:border-terracotta hover:text-terracotta"
                            aria-label={`${t('common.remove')} ${L(product.name)}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {savedBirds.length > 0 && (
              <section>
                <h2 className="mb-4 flex items-center gap-2 text-[15px] font-bold text-emerald">
                  {t('wishlistPage.savedBirds')}
                  <span className="rounded-full bg-sand px-2 py-0.5 text-[10px] text-stone">{savedBirds.length}</span>
                </h2>
                <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {savedBirds.map((bird) => (
                    <li key={bird.id} className="flex gap-3.5 rounded-2xl border border-hairline bg-white p-3.5">
                      <Link to={`/birds/${bird.id}`} className="shrink-0">
                        <img
                          src={bird.images[0]}
                          alt={L(bird.name)}
                          loading="lazy"
                          className="h-[92px] w-[76px] rounded-xl border border-hairline object-cover"
                        />
                      </Link>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <Link
                          to={`/birds/${bird.id}`}
                          className="line-clamp-2 text-[12px] font-semibold leading-snug text-ink transition hover:text-emerald"
                        >
                          {L(bird.name)}
                        </Link>
                        <span className="mt-1 text-[10px] italic text-stone">{bird.latinName}</span>
                        <span className="mt-1 w-fit rounded-full bg-emerald-mist px-2 py-0.5 text-[9px] font-semibold text-emerald">
                          {t('common.availableForInquiry')}
                        </span>
                        <div className="mt-auto flex items-center gap-1.5 pt-2">
                          <Link
                            to={`/birds/${bird.id}`}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-emerald/25 px-3 py-2 text-[10.5px] font-semibold text-emerald transition hover:bg-emerald hover:text-ivory"
                          >
                            {t('wishlistPage.viewBird')}
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              toggleWishlist('bird', bird.id);
                              notify(t('toast.wishlistRemoved'));
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-stone transition hover:border-terracotta hover:text-terracotta"
                            aria-label={`${t('common.remove')} ${L(bird.name)}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}
