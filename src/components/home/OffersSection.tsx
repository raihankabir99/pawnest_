import { useEffect, useRef, useState } from 'react';
import { CalendarClock, Check, Copy, ShoppingBag, Tag } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { bundles } from '../../data/content';
import { formatDate, formatSAR, discountPercent } from '../../lib/format';
import { isCampaignExpired } from '../../lib/promotions';
import { useStorefrontConfig } from '../../lib/storefrontConfig';
import { waLink, waMessages } from '../../lib/whatsapp';
import Arrow from '../ui/Arrow';
import ResponsiveImage from '../ui/ResponsiveImage';
import SectionHeading from '../ui/SectionHeading';
import WhatsAppIcon from '../ui/WhatsAppIcon';

function getCountdownParts(endsAt: string | null | undefined, nowMs: number) {
  if (!endsAt) return null;
  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(endMs)) return null;
  const diff = Math.max(0, endMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    mins: String(mins).padStart(2, '0'),
    secs: String(secs).padStart(2, '0'),
  };
}

export default function OffersSection() {
  const { t, L } = useLocale();
  const { addToCart, addBundleToCart, hasBundle, applyPromoCode, notify, openCart } = useStore();
  const { royalBundle } = useStorefrontConfig();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedPromo, setCopiedPromo] = useState(false);
  const copyTimerRef = useRef<number | undefined>(undefined);

  const bundleExpired = isCampaignExpired(royalBundle.campaignEndsAt, nowMs);
  const bundleSaving = discountPercent(royalBundle.price, royalBundle.compareAt);
  const bundleInBag = hasBundle(royalBundle.id);
  const countdown = getCountdownParts(royalBundle.campaignEndsAt, nowMs);

  useEffect(() => {
    if (!royalBundle.campaignEndsAt || bundleExpired) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [royalBundle.campaignEndsAt, bundleExpired]);

  useEffect(() => () => window.clearTimeout(copyTimerRef.current), []);

  const handleCopyPromo = async () => {
    if (!royalBundle.promoCode) return;
    try {
      await navigator.clipboard?.writeText(royalBundle.promoCode);
    } catch {
      // Clipboard may be unavailable in restricted contexts; feedback still confirms action.
    }
    const result = applyPromoCode(royalBundle.promoCode);
    setCopiedPromo(true);
    window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedPromo(false), 2200);

    if (result.valid) {
      notify(
        L({
          en: `Promo code ${royalBundle.promoCode} copied & applied.`,
          ar: `تم نسخ وتطبيق رمز الخصم ${royalBundle.promoCode}.`,
        }),
      );
    } else {
      notify(
        L({
          en: `Promo code ${royalBundle.promoCode} copied — valid on eligible orders over 150 SAR.`,
          ar: `تم نسخ رمز الخصم ${royalBundle.promoCode} — صالح للطلبات المؤهلة فوق 150 ر.س.`,
        }),
      );
    }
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

  const metricBoxes = countdown
    ? [
        { value: countdown.days, label: L({ en: 'Days', ar: 'أيام' }) },
        { value: countdown.hours, label: L({ en: 'Hours', ar: 'ساعات' }) },
        { value: countdown.mins, label: L({ en: 'Mins', ar: 'دقائق' }) },
        { value: countdown.secs, label: L({ en: 'Secs', ar: 'ثوانٍ' }) },
      ]
    : [
        {
          value: String(royalBundle.includes.length).padStart(2, '0'),
          label: L({ en: 'Pieces', ar: 'قطع' }),
        },
        {
          value: bundleSaving > 0 ? `${bundleSaving}%` : '—',
          label: L({ en: 'Savings', ar: 'التوفير' }),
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

        {royalBundle.enabled && (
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
                style={{ background: 'linear-gradient(180deg, rgba(8,42,32,0.12) 0%, rgba(8,42,32,0.72) 100%)' }}
                aria-hidden="true"
              />
              <div className="absolute inset-x-4 top-4 flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-gold px-3 py-1 text-[10px] font-bold text-emerald-deep">
                  {L(royalBundle.badge)}
                </span>
                {bundleSaving > 0 && (
                  <span className="rounded-full bg-ivory/95 px-3 py-1 text-[10px] font-bold text-terracotta">
                    {t('offers.savings')} {bundleSaving}%
                  </span>
                )}
              </div>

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
                <span className="text-[10.5px] font-medium tracking-wide text-gold-soft/80">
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
                  <li key={item.en} className="flex items-start gap-2 text-[11.5px] text-ivory/75">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                    <span>{L(item)}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                {metricBoxes.map((box) => (
                  <div
                    key={box.label}
                    className="flex min-w-[60px] flex-col items-center justify-center rounded-xl border border-gold/25 bg-emerald/85 px-3 py-2 text-center"
                  >
                    <span className="text-[17px] font-bold leading-none tabular-nums text-ivory">
                      {box.value}
                    </span>
                    <span className="mt-1 text-[10px] font-medium text-gold-soft/80">
                      {box.label}
                    </span>
                  </div>
                ))}

                {royalBundle.promoCode && (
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
                      <span className="font-mono font-bold tracking-wider text-ivory">
                        {royalBundle.promoCode}
                      </span>
                    </span>
                  </button>
                )}
              </div>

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
                    disabled={bundleExpired}
                    onClick={handleRoyalBundleAction}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-[12.5px] font-bold shadow-sm transition ${
                      bundleExpired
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

        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {bundles.map((bundle) => {
            const saving = discountPercent(bundle.price, bundle.compareAt);
            return (
              <article
                key={bundle.id}
                className="flex flex-col overflow-hidden rounded-[22px] border border-ivory/12 bg-emerald text-ivory"
              >
                <div className="relative aspect-[16/10] overflow-hidden">
                  <ResponsiveImage
                    src={bundle.image}
                    alt={L(bundle.name)}
                    sizes="(min-width: 1024px) 380px, 100vw"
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
