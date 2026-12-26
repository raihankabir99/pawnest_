import { useEffect, useRef, useState } from 'react';
import { CalendarClock, Check, Copy, ShoppingBag, Tag } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { bundles } from '../../data/content';
import { formatDate, formatSAR, discountPercent } from '../../lib/format';
import { bundleIsVisible, isCampaignExpired } from '../../lib/promotions';
import { findPromoRule, usePromoRules } from '../../lib/promoCodes';
import { promoWindow, usageLeft } from '../../lib/promoRules.mjs';
import { useStorefrontConfig } from '../../lib/storefrontConfig';
import { CAROUSEL_AUTOPLAY_MS } from '../../lib/carouselConfig.mjs';
import { waLink, waMessages } from '../../lib/whatsapp';
import Arrow from '../ui/Arrow';
import ResponsiveCarousel from '../ui/ResponsiveCarousel';
import ResponsiveImage from '../ui/ResponsiveImage';
import SectionHeading from '../ui/SectionHeading';
import WhatsAppIcon from '../ui/WhatsAppIcon';

export default function OffersSection() {
  const { t, L } = useLocale();
  const { addToCart, addBundleToCart, hasBundle, notify, openCart } = useStore();
  const { royalBundle, offersSectionVisible, promoVisible } = useStorefrontConfig();
  const promoRules = usePromoRules();

  const [copiedPromo, setCopiedPromo] = useState(false);
  const copyTimerRef = useRef<number | undefined>(undefined);

  const showRoyalBundle = bundleIsVisible(royalBundle);
  const bundleEnabled = royalBundle.enabled !== false;
  const bundleExpired = isCampaignExpired(royalBundle.campaignEndsAt);
  const bundleUnavailable = bundleExpired || !bundleEnabled;
  const bundleSaving = discountPercent(royalBundle.price, royalBundle.compareAt);
  const bundleInBag = hasBundle(royalBundle.id);
  const promoRule = findPromoRule(promoRules, royalBundle.promoCode ?? '');
  const showPromo =
    promoVisible !== false &&
    Boolean(
      promoRule &&
        !promoRule.archivedAt &&
        promoRule.active &&
        usageLeft(promoRule) > 0 &&
        promoWindow(promoRule) === 'open',
    );
  const displayedPromo = showPromo && promoRule ? promoRule : null;

  useEffect(() => () => window.clearTimeout(copyTimerRef.current), []);

  /**
   * Copies the code only. A promo is applied in the cart, where its eligibility
   * is checked — never from the homepage.
   */
  const handleCopyPromo = async () => {
    if (!displayedPromo) return;
    try {
      await navigator.clipboard?.writeText(displayedPromo.code);
    } catch {
      // Clipboard may be unavailable in restricted contexts; the code stays on screen.
    }
    setCopiedPromo(true);
    window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedPromo(false), 2200);
    notify(
      L({
        en: `Promo code ${displayedPromo.code} copied. Apply it in the cart.`,
        ar: `تم نسخ الرمز ${displayedPromo.code}. طبّقه في السلة.`,
      }),
    );
  };

  const handleRoyalBundleAction = () => {
    if (bundleInBag) {
      openCart();
      return;
    }
    const status = addBundleToCart();
    if (status === 'added') {
      notify(L({ en: 'Royal Starter Bundle added to bag.', ar: 'تمت إضافة باقة البداية الملكية إلى الحقيبة.' }));
      openCart();
    } else if (status === 'duplicate') {
      notify(L({ en: 'Already in bag — single bundle per order.', ar: 'مضافة مسبقًا — باقة واحدة لكل طلب.' }));
      openCart();
    } else if (status === 'expired') {
      notify(L({ en: 'This seasonal bundle offer has ended.', ar: 'انتهى عرض هذه الباقة الموسمية.' }));
    } else {
      notify(L({ en: 'This bundle is currently unavailable.', ar: 'هذه الباقة غير متاحة حاليًا.' }));
    }
  };

  const promoTerms = displayedPromo
    ? {
        en: `Code ${displayedPromo.code} takes ${displayedPromo.percent}% off eligible products${
          displayedPromo.maxDiscount > 0 ? ` (up to ${formatSAR(displayedPromo.maxDiscount)})` : ''
        }${displayedPromo.minSubtotal > 0 ? ` of ${formatSAR(displayedPromo.minSubtotal)} or more` : ''}.${
          displayedPromo.minQuantity > 1 ? ` Minimum ${displayedPromo.minQuantity} eligible pieces.` : ''
        }${displayedPromo.includeAll ? '' : ' Only selected products or categories are eligible.'}${
          displayedPromo.excludeProductIds.length > 0 ? ' Some products are excluded.' : ''
        }${displayedPromo.allowAnimals ? '' : ' Live animals are excluded.'}${
          displayedPromo.allowDiscounted ? '' : ' Already discounted products are excluded.'
        } Bundles are excluded. Apply it in the cart — never automatically.`,
        ar: `يمنحك الرمز ${displayedPromo.code} خصم ${displayedPromo.percent}% على المنتجات المؤهلة${
          displayedPromo.maxDiscount > 0 ? ` (بحد أقصى ${formatSAR(displayedPromo.maxDiscount)})` : ''
        }${displayedPromo.minSubtotal > 0 ? ` من ${formatSAR(displayedPromo.minSubtotal)} فأكثر` : ''}.${
          displayedPromo.minQuantity > 1 ? ` الحد الأدنى ${displayedPromo.minQuantity} قطع مؤهلة.` : ''
        }${displayedPromo.includeAll ? '' : ' المنتجات أو الفئات المحددة فقط مؤهلة.'}${
          displayedPromo.excludeProductIds.length > 0 ? ' بعض المنتجات مستثناة.' : ''
        }${displayedPromo.allowAnimals ? '' : ' الحيوانات الحية غير مشمولة.'}${
          displayedPromo.allowDiscounted ? '' : ' المنتجات المخفّضة مسبقًا غير مشمولة.'
        } الباقات غير مشمولة. يُطبّق من السلة ولا يُطبّق تلقائيًا.`,
      }
    : null;

  if (offersSectionVisible === false) return null;
  if (!showRoyalBundle && !bundles.some((bundle) => bundle.productIds.length > 0)) return null;

  const metricBoxes = [
    {
      value: String(royalBundle.includes.length).padStart(2, '0'),
      label: L({ en: 'Pieces', ar: 'قطع' }),
    },
    {
      value: bundleSaving > 0 ? `${bundleSaving}%` : '—',
      label: L({ en: 'Bundle Saving', ar: 'توفير الباقة' }),
    },
    { value: '01', label: L({ en: 'Per Bag', ar: 'للحقيبة' }) },
    {
      value: L({ en: 'Ahsa', ar: 'الأحساء' }),
      label: L({ en: 'Stocked', ar: 'متوفر' }),
    },
  ];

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

        {showRoyalBundle && (
          <article className="mt-8 grid overflow-hidden rounded-[24px] border border-gold/35 bg-emerald text-ivory shadow-lift lg:grid-cols-[1.05fr_1.35fr]">
            <div className="relative aspect-[16/11] overflow-hidden lg:aspect-auto lg:min-h-[340px]">
              <ResponsiveImage
                src={royalBundle.image}
                alt={L(royalBundle.title)}
                sizes="(min-width: 1024px) 520px, 100vw"
                className="h-full w-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{ background: 'linear-gradient(180deg, rgba(8,42,32,0.08) 0%, rgba(8,42,32,0.68) 100%)' }}
                aria-hidden="true"
              />

              {royalBundle.campaignEndsAt && (
                <div className="absolute bottom-4 start-4 inline-flex items-center gap-1.5 rounded-full border border-ivory/25 bg-emerald-deep/85 px-3 py-1.5 text-[10px] font-medium text-ivory backdrop-blur">
                  <CalendarClock className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                  {bundleExpired
                    ? L({ en: 'Offer ended', ar: 'انتهى العرض' })
                    : `${L({ en: 'Ends', ar: 'ينتهي في' })} ${formatDate(royalBundle.campaignEndsAt)}`}
                </div>
              )}
            </div>

            <div className="flex flex-col bg-emerald-deep/95 p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex w-fit items-center gap-2 rounded-full bg-gold px-4 py-1.5 text-[11px] font-bold text-emerald-deep shadow-sm">
                  <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {L(royalBundle.badge)}
                    {bundleSaving > 0 ? ` · ${t('offers.savings')} ${bundleSaving}%` : ''}
                  </span>
                </span>
                <span className="text-[10.5px] font-medium tracking-wide text-gold-soft/85">
                  {L(royalBundle.availabilityLabel)}
                </span>
              </div>

              <h3 className="mt-5 font-editorial text-[26px] font-semibold leading-[1.15] text-ivory sm:text-[32px]">
                {L(royalBundle.title)}
              </h3>
              <p className="mt-2.5 max-w-xl text-[13px] leading-relaxed text-ivory/80">
                {L(royalBundle.subtitle)}
              </p>

              <ul className="mt-3.5 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                {royalBundle.includes.map((item) => (
                  <li key={item.id} className="flex items-start gap-2 text-[11.5px] text-ivory/75">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                    <span>{L(item)}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                {metricBoxes.map((box) => (
                  <div
                    key={box.label}
                    className="flex min-w-[66px] flex-col items-center justify-center rounded-xl border border-gold/25 bg-emerald/85 px-3 py-2 text-center"
                  >
                    <span className="text-[16px] font-bold leading-none tabular-nums text-ivory">
                      {box.value}
                    </span>
                    <span className="mt-1 text-[10px] font-medium text-gold-soft/80">
                      {box.label}
                    </span>
                  </div>
                ))}

                {displayedPromo && (
                  <button
                    type="button"
                    onClick={handleCopyPromo}
                    className="inline-flex items-center gap-2 rounded-xl border border-dashed border-gold/55 bg-emerald/75 px-4 py-3 text-[12px] font-semibold text-gold-soft transition hover:border-gold hover:bg-emerald"
                  >
                    {copiedPromo ? (
                      <Check className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                    )}
                    <span>
                      {L({ en: 'Promo Code:', ar: 'رمز الخصم:' })}{' '}
                      <span className="font-mono font-bold tracking-wider text-ivory" dir="ltr">
                        {displayedPromo.code}
                      </span>
                    </span>
                  </button>
                )}
              </div>

              {promoTerms && (
                <p className="mt-2.5 text-[11px] leading-relaxed text-gold-soft/80">
                  {L(promoTerms)}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-ivory/12 pt-5 sm:mt-auto sm:pt-6">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-[24px] font-bold tabular-nums text-ivory sm:text-[26px]">
                    {formatSAR(royalBundle.price)}
                  </span>
                  {royalBundle.compareAt > royalBundle.price && (
                    <span className="text-[13px] tabular-nums text-ivory/45 line-through">
                      {formatSAR(royalBundle.compareAt)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={bundleUnavailable}
                    onClick={handleRoyalBundleAction}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-[12.5px] font-bold shadow-sm transition ${
                      bundleExpired
                        ? 'cursor-not-allowed bg-ivory/15 text-ivory/45'
                        : !bundleEnabled
                          ? 'cursor-not-allowed bg-ivory/15 text-ivory/45'
                          : bundleInBag
                            ? 'bg-ivory text-emerald-deep hover:bg-sand'
                            : 'bg-gold text-emerald-deep hover:bg-gold-soft'
                    }`}
                  >
                    <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {bundleExpired
                        ? L({ en: 'Offer ended', ar: 'انتهى العرض' })
                        : !bundleEnabled
                          ? L({ en: 'Currently unavailable', ar: 'غير متاحة حاليًا' })
                          : bundleInBag
                            ? L({ en: 'In bag · View cart', ar: 'في الحقيبة · عرض السلة' })
                            : L({ en: 'Add Bundle & Checkout', ar: 'أضف الباقة وأكمل الطلب' })}
                    </span>
                  </button>

                  <a
                    href={waLink(waMessages.bundles(L(royalBundle.title)))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-ivory/25 bg-emerald/60 text-ivory/85 transition hover:border-gold hover:text-gold-soft"
                    aria-label={`${t('common.whatsapp')}: ${L(royalBundle.title)}`}
                  >
                    <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </article>
        )}

        <ResponsiveCarousel
          mode="offers-2-3"
          tone="dark"
          className="mt-8"
          autoplayIntervalMs={CAROUSEL_AUTOPLAY_MS.offersSection}
          ariaLabel={t('offers.title')}
        >
          {bundles.map((bundle) => {
            const saving = discountPercent(bundle.price, bundle.compareAt);
            return (
              <article
                key={bundle.id}
                className="flex h-full flex-col overflow-hidden rounded-[22px] border border-ivory/12 bg-emerald text-ivory"
              >
                <div className="relative aspect-[16/10] overflow-hidden">
                  <ResponsiveImage
                    src={bundle.image}
                    alt={L(bundle.name)}
                    priority={false}
                    sizes="(min-width: 1024px) 380px, (min-width: 768px) 46vw, 82vw"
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
        </ResponsiveCarousel>
      </div>
    </section>
  );
}
