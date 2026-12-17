import { Link } from 'react-router-dom';
import { Leaf, Plus, Stethoscope } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { useCatalog } from '../../lib/catalog';
import { formatSAR } from '../../lib/format';
import Arrow from '../ui/Arrow';

export default function NutritionSpotlight() {
  const { t, L, lang } = useLocale();
  const { addToCart, notify, openCart } = useStore();
  const { products } = useCatalog();

  const lineup = products.filter((product) => product.category === 'food-nutrition').slice(0, 3);

  const addNutritionSet = () => {
    lineup.forEach((product) => addToCart(product.id));
    notify(t('toast.addedToCart'));
    openCart();
  };

  return (
    <section className="bg-sand py-16 sm:py-20">
      <div className="container-page grid items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
        <div className="relative">
          <div className="overflow-hidden rounded-t-[180px] rounded-b-[24px] border border-hairline bg-white">
            <div className="aspect-[4/5] sm:aspect-[5/5]">
              <img
                src="/images/nutrition-bowls.jpg"
                alt={
                  'Ceramic bowls of pellets, nuts and dried fruit on travertine'
                }
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
          <div className="absolute bottom-4 start-4 flex items-center gap-2 rounded-full bg-ivory/95 px-3.5 py-2 shadow-lift backdrop-blur">
            <Leaf className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
            <span className="text-[10.5px] font-semibold text-ink">{t('nutrition.perks')}</span>
          </div>
        </div>

        <div>
          <p className="mb-3 flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.24em] text-gold-ink">
            <span className="h-px w-7 bg-gold/60" aria-hidden="true" />
            {t('nutrition.eyebrow')}
          </p>
          <h2 className="text-balance text-[26px] font-bold leading-[1.2] text-emerald sm:text-[34px]">
            {t('nutrition.title')}
          </h2>
          <p className="mt-3 max-w-xl text-pretty text-[13px] leading-relaxed text-stone">{t('nutrition.subtitle')}</p>

          <ul className="mt-6 divide-y divide-hairline border-y border-hairline">
            {lineup.map((product) => (
              <li key={product.id} className="flex items-center gap-3 py-3.5">
                <Link to={`/product/${product.id}`} className="shrink-0">
                  <img
                    src={product.images[0]}
                    alt={L(product.name)}
                    loading="lazy"
                    className="h-14 w-14 rounded-xl border border-hairline object-cover"
                  />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/product/${product.id}`}
                    className="line-clamp-1 text-[12.5px] font-semibold text-ink transition hover:text-emerald"
                  >
                    {L(product.name)}
                  </Link>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-stone">{L(product.shortDescription)}</p>
                  <span className="text-[11.5px] font-bold tabular-nums text-emerald">
                    {formatSAR(product.price)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    addToCart(product.id);
                    notify(t('toast.addedToCart'));
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald/25 text-emerald transition hover:bg-emerald hover:text-ivory"
                  aria-label={`${t('common.addToCart')}: ${L(product.name)}`}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-gold/35 bg-ivory/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[12.5px] font-bold text-ink">{t('nutrition.bundleTitle')}</p>
              <p className="mt-0.5 text-[11px] text-stone">{t('nutrition.bundleDesc')}</p>
            </div>
            <button type="button" onClick={addNutritionSet} className="btn-primary shrink-0 px-5 py-3 text-[11.5px]">
              {t('nutrition.addBundle')}
              <Arrow className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-[10.5px] text-stone">
            <Stethoscope className="h-3.5 w-3.5 text-gold-ink" aria-hidden="true" />
            {t('nutrition.vetNote')}
          </p>
        </div>
      </div>
    </section>
  );
}
