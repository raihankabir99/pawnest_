import { Link } from 'react-router-dom';
import { useLocale } from '../../context/LocaleContext';
import { productById } from '../../data/products';
import { birdById } from '../../data/birds';
import { formatSAR } from '../../lib/format';
import { useRecentlyViewed } from '../../lib/recentlyViewed';
import type { WishlistType } from '../../types';

interface Props {
  type: WishlistType;
  excludeId?: string;
}

/**
 * Horizontal trail of the last pieces a visitor opened. Reads localStorage
 * through the persistence layer, so it survives reloads without a server.
 */
export default function RecentlyViewedStrip({ type, excludeId }: Props) {
  const { t, L, lang } = useLocale();
  const entries = useRecentlyViewed(type, excludeId);

  const items = entries
    .map((entry) => {
      if (type === 'product') {
        const product = productById(entry.id);
        if (!product) return null;
        return {
          id: product.id,
          href: `/product/${product.id}`,
          image: product.images[0],
          title: L(product.name),
          meta: formatSAR(product.price),
        };
      }
      const bird = birdById(entry.id);
      if (!bird) return null;
      return {
        id: bird.id,
        href: `/birds/${bird.id}`,
        image: bird.images[0],
        title: L(bird.name),
        meta: t('common.priceOnRequest'),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 6);

  if (items.length === 0) return null;

  return (
    <section className="border-t border-hairline pt-8">
      <h2 className="text-[13px] font-bold uppercase tracking-[0.16em] text-ink">
        {type === 'product' ? t('recently.productsTitle') : t('recently.birdsTitle')}
      </h2>
      <ul className="hide-scrollbar mt-4 flex snap-x gap-3 overflow-x-auto pb-1">
        {items.map((item) => (
          <li key={item.id} className="snap-start">
            <Link
              to={item.href}
              className="group flex w-[148px] shrink-0 flex-col overflow-hidden rounded-2xl border border-hairline bg-white transition hover:border-gold/45 hover:shadow-card"
            >
              <img
                src={item.image}
                alt={item.title}
                loading="lazy"
                decoding="async"
                width={296}
                height={296}
                className="h-[116px] w-full object-cover transition duration-500 group-hover:scale-[1.04]"
              />
              <span className="flex flex-1 flex-col gap-0.5 p-2.5">
                <span className="line-clamp-2 text-[11.5px] font-semibold leading-snug text-ink">{item.title}</span>
                <span className="mt-auto text-[10.5px] tabular-nums text-stone">{item.meta}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
