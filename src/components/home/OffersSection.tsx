import { Check } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { bundles } from '../../data/content';
import { formatSAR, discountPercent } from '../../lib/format';
import { waLink, waMessages } from '../../lib/whatsapp';
import SectionHeading from '../ui/SectionHeading';
import Arrow from '../ui/Arrow';
import WhatsAppIcon from '../ui/WhatsAppIcon';

export default function OffersSection() {
  const { t, L, lang } = useLocale();
  const { addToCart, notify, openCart } = useStore();

  return (
    <section className="relative overflow-hidden bg-emerald-deep py-16 sm:py-20">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/50 to-transparent"
        aria-hidden="true"
      />
      <div className="container-page">
        <SectionHeading
          tone="dark"
          eyebrow={t('offers.eyebrow')}
          title={t('offers.title')}
          subtitle={t('offers.subtitle')}
        />

        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {bundles.map((bundle) => {
            const saving = discountPercent(bundle.price, bundle.compareAt);
            return (
              <article
                key={bundle.id}
                className="flex flex-col overflow-hidden rounded-[22px] border border-ivory/12 bg-emerald text-ivory"
              >
                <div className="relative aspect-[16/10] overflow-hidden">
                  <img
                    src={bundle.image}
                    alt={L(bundle.name)}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                  <div
                    className="absolute inset-0"
                    style={{ background: 'linear-gradient(180deg, rgba(8,42,32,0) 40%, rgba(8,42,32,0.75) 100%)' }}
                    aria-hidden="true"
                  />
                  <span className="absolute start-3 top-3 rounded-full bg-gold px-2.5 py-1 text-[9.5px] font-bold text-emerald-deep">
                    {L(bundle.badge)}
                  </span>
                  <span className="absolute end-3 top-3 rounded-full bg-ivory/95 px-2.5 py-1 text-[9.5px] font-bold text-terracotta">
                    {t('offers.savings')} {saving}%
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-[15px] font-bold leading-snug text-ivory">{L(bundle.name)}</h3>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-ivory/60">{L(bundle.description)}</p>

                  <p className="mt-4 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-gold-soft">
                    {t('offers.includes')}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {bundle.includes.map((item) => (
                      <li key={item.en} className="flex items-start gap-2 text-[11px] text-ivory/75">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-gold" aria-hidden="true" />
                        {L(item)}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto pt-5">
                    <div className="flex items-baseline gap-2">
                      <span className="text-[18px] font-bold tabular-nums text-gold-soft">
                        {formatSAR(bundle.price)}
                      </span>
                      <span className="text-[11px] tabular-nums text-ivory/40 line-through">
                        {formatSAR(bundle.compareAt)}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          bundle.productIds.forEach((id) => addToCart(id));
                          notify(t('toast.addedToCart'));
                          openCart();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-gold px-4 py-2.5 text-[11px] font-bold text-emerald-deep transition hover:bg-gold-soft"
                      >
                        {t('offers.addSuite')}
                        <Arrow className="h-3.5 w-3.5" />
                      </button>
                      <a
                        href={waLink(waMessages.bundles(L(bundle.name)))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-[38px] w-[38px] items-center justify-center rounded-full border border-ivory/20 text-ivory/80 transition hover:border-gold hover:text-gold-soft"
                        aria-label={`${t('common.whatsapp')}: ${L(bundle.name)}`}
                      >
                        <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
