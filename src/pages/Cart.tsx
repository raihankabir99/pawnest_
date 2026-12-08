import { Link } from 'react-router-dom';
import { PackageCheck, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { useMemo, useState, type MouseEvent } from 'react';
import { useLocale } from '../context/LocaleContext';
import { useStore } from '../context/StoreContext';
import { deliveryZones } from '../data/content';
import { productById } from '../data/products';
import { formatSAR } from '../lib/format';
import { waLink, waMessages } from '../lib/whatsapp';
import { nextOrderReference, saveOrderDraft } from '../lib/orders';
import { isCampaignExpired } from '../lib/promotions';
import { useStorefrontConfig } from '../lib/storefrontConfig';
import { isValidSaudiPhone } from '../lib/submissions';
import { requestFollowUp } from '../lib/commerce';
import { useDocumentMeta } from '../lib/meta';
import PageHero from '../components/ui/PageHero';
import QuantityStepper from '../components/ui/QuantityStepper';
import Arrow from '../components/ui/Arrow';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';

export default function Cart() {
  const { t, L } = useLocale();
  const {
    cart,
    bundleCart,
    cartSubtotal,
    promoCode,
    promoResult,
    discountAmount,
    cartFinalSubtotal,
    setQuantity,
    removeFromCart,
    removeBundleFromCart,
    applyPromoCode,
    clearPromoCode,
    clearCart,
    notify,
  } = useStore();
  const { royalBundle } = useStorefrontConfig();

  const [zoneId, setZoneId] = useState('');
  const [orderRef, setOrderRef] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [followUp, setFollowUp] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ zone?: string; name?: string; phone?: string }>({});

  const [promoInput, setPromoInput] = useState(promoCode);
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const previewReference = useMemo(() => nextOrderReference(), []);

  useDocumentMeta({
    title: { en: 'Cart · PawNest', ar: 'السلة · PawNest' },
    description: { en: 'Review your PawNest selection and arrange the visit or delivery.' },
    path: '/cart',
    noindex: true,
  });

  const bundleExpiredInBag =
    bundleCart.some((line) => line.bundleId === royalBundle.id) &&
    (!royalBundle.enabled || isCampaignExpired(royalBundle.campaignEndsAt));

  const zone = deliveryZones.find((item) => item.id === zoneId);
  const deliveryFee = useMemo(() => {
    if (!zone) return 0;
    return cartFinalSubtotal >= zone.freeOver ? 0 : zone.fee;
  }, [zone, cartFinalSubtotal]);

  const total = cartFinalSubtotal + deliveryFee;

  const summary = useMemo(() => {
    const productLines = cart
      .map((line) => {
        const product = productById(line.productId);
        if (!product) return '';
        return `${line.quantity} × ${L(product.name)} — ${formatSAR(product.price * line.quantity)}`;
      })
      .filter(Boolean);

    const bundleLinesText = bundleCart
      .map((line) => {
        if (line.bundleId !== royalBundle.id) return '';
        return `1 × ${L(royalBundle.title)} — ${formatSAR(royalBundle.price)}`;
      })
      .filter(Boolean);

    return [...bundleLinesText, ...productLines].join('\n');
  }, [cart, bundleCart, royalBundle, L]);

  const onApplyPromo = () => {
    const res = applyPromoCode(promoInput);
    if (res.reason === 'ok' && res.promo) {
      setPromoInput(res.promo.code);
      setPromoFeedback({
        ok: true,
        text: L({
          en: `${res.promo.code} applied (-${formatSAR(res.discount)}).`,
          ar: `تم تطبيق الرمز ${res.promo.code} (-${formatSAR(res.discount)}).`,
        }),
      });
    } else if (res.reason === 'min_subtotal') {
      setPromoFeedback({
        ok: false,
        text: L({
          en: `Minimum subtotal of ${formatSAR(res.promo?.minSubtotal ?? 150)} required for this code.`,
          ar: `الحد الأدنى لتفعيل هذا الرمز هو ${formatSAR(res.promo?.minSubtotal ?? 150)}.`,
        }),
      });
    } else if (res.reason === 'expired') {
      setPromoFeedback({
        ok: false,
        text: L({ en: 'This promo code has expired.', ar: 'انتهت صلاحية رمز الخصم.' }),
      });
    } else if (res.reason === 'inactive') {
      setPromoFeedback({
        ok: false,
        text: L({ en: 'This promo code is currently inactive.', ar: 'رمز الخصم غير مفعّل حاليًا.' }),
      });
    } else if (res.reason === 'empty') {
      setPromoFeedback(null);
    } else {
      setPromoFeedback({
        ok: false,
        text: L({ en: 'Promo code not recognized.', ar: 'رمز الخصم غير صحيح.' }),
      });
    }
  };

  const whatsappMessageFor = (reference: string): string =>
    waMessages.cart(
      [
        summary,
        '',
        `${t('common.subtotal')}: ${formatSAR(cartSubtotal)}`,
        promoResult.valid && discountAmount > 0 && promoResult.promo
          ? `${L({ en: 'Promo', ar: 'رمز الخصم' })} (${promoResult.promo.code}): -${formatSAR(discountAmount)}`
          : '',
        zone
          ? `${t('common.delivery')} (${L(zone.name)}): ${deliveryFee === 0 ? t('common.free') : formatSAR(deliveryFee)}`
          : '',
        `${t('common.total')}: ${formatSAR(total)}`,
      ]
        .filter(Boolean)
        .join('\n'),
      { reference, name: customerName.trim(), phone: customerPhone.trim() },
    );

  const whatsappMessage = whatsappMessageFor(orderRef ?? previewReference);

  const handleHandoff = (event: MouseEvent<HTMLAnchorElement>) => {
    if (bundleExpiredInBag) {
      event.preventDefault();
      setFormError(
        L({
          en: 'The Royal Starter Bundle in your bag has expired. Remove it before sending your order.',
          ar: 'انتهى عرض باقة البداية الملكية في حقيبتك. يُرجى إزالتها قبل إرسال الطلب.',
        }),
      );
      return;
    }

    const issues: { zone?: string; name?: string; phone?: string } = {};
    if (!zone) {
      issues.zone = L({
        en: 'Choose a delivery zone so the draft can be recorded.',
        ar: 'اختر منطقة التوصيل لتسجيل مسودة الطلب.',
      });
    }
    if (customerName.trim().length < 2) {
      issues.name = L({ en: 'Add the name for this order.', ar: 'أضف الاسم لهذا الطلب.' });
    }
    if (!isValidSaudiPhone(customerPhone)) {
      issues.phone = L({
        en: 'Add a valid Saudi mobile number, e.g. 05X XXX XXXX.',
        ar: 'أضف رقم جوال سعودي صحيح مثل 05X XXX XXXX.',
      });
    }

    if (Object.keys(issues).length > 0) {
      event.preventDefault();
      setFieldErrors(issues);
      setFormError(
        L({
          en: 'Finish the highlighted fields so the showroom can match this chat to your order.',
          ar: 'أكمل الحقول المحددة ليطابق المعرض طلبك مع المحادثة.',
        }),
      );
      const first = issues.zone ? 'delivery-zone' : issues.name ? 'order-name' : 'order-phone';
      const target = document.getElementById(first);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.focus({ preventScroll: true });
      }
      return;
    }

    event.preventDefault();
    setFieldErrors({});
    setFormError('');

    if (!zone) return;

    let reference = orderRef ?? previewReference;
    if (!orderRef) {
      const draft = saveOrderDraft({
        reference,
        lines: cart,
        bundleLines: bundleCart,
        promoCode: promoResult.valid ? promoResult.promo?.code : undefined,
        discountAmount: discountAmount > 0 ? discountAmount : undefined,
        subtotal: cartSubtotal,
        deliveryFee,
        total,
        zoneId: zone.id,
        zoneName: zone.name,
        customer: {
          fullName: customerName,
          phone: customerPhone,
          city: zone.name.en,
        },
        status: 'sent_whatsapp',
      });
      reference = draft.reference;
      setOrderRef(draft.reference);
      if (followUp) {
        requestFollowUp({
          name: customerName.trim(),
          phone: customerPhone.trim(),
          consent: true,
          channel: 'whatsapp',
          reference: draft.reference,
        });
      }
    }

    window.open(waLink(whatsappMessageFor(reference)), '_blank', 'noopener,noreferrer');
  };

  const bagLineCount = cart.length + bundleCart.length;

  return (
    <>
      <PageHero eyebrow={t('common.cart')} title={t('cartPage.title')} subtitle={t('cartPage.subtitle')} />

      <div className="container-page py-8 sm:py-10">
        {bagLineCount === 0 ? (
          <div className="rounded-2xl border border-hairline bg-white py-16 text-center">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-hairline bg-sand">
              <ShoppingBag className="h-6 w-6 text-gold" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-[16px] font-bold text-ink">{t('cartPage.empty')}</h2>
            <p className="mx-auto mt-1.5 max-w-sm text-[12px] leading-relaxed text-stone">
              {t('cartPage.emptyDesc')}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link to="/shop" className="btn-primary">
                {t('common.continueShopping')}
              </Link>
              <Link to="/birds" className="btn-outline">
                {t('common.exploreBirds')}
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[12px] text-stone">
                  <strong className="font-semibold text-ink">{bagLineCount}</strong> {t('cartPage.itemsInBag')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    clearCart();
                    setPromoInput('');
                    setPromoFeedback(null);
                    notify(t('toast.cartCleared'));
                  }}
                  className="text-[10.5px] font-semibold text-stone underline underline-offset-4 transition hover:text-terracotta"
                >
                  {t('cartPage.clearBag')}
                </button>
              </div>

              {bundleExpiredInBag && (
                <div className="mb-3 rounded-xl border border-terracotta/40 bg-terracotta/10 px-4 py-3 text-[11.5px] text-terracotta">
                  {L({
                    en: 'The Royal Starter Bundle offer in your bag has ended or was disabled. Please remove it before checking out.',
                    ar: 'انتهى عرض باقة البداية الملكية في حقيبتك. يُرجى إزالتها قبل إتمام الطلب.',
                  })}
                </div>
              )}

              <ul className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-white">
                {bundleCart.map((bundleLine) => {
                  if (bundleLine.bundleId !== royalBundle.id) return null;
                  return (
                    <li key={bundleLine.bundleId} className="flex gap-3.5 bg-sand/30 p-4">
                      <img
                        src={royalBundle.image}
                        alt={L(royalBundle.title)}
                        loading="lazy"
                        className="h-[104px] w-[86px] shrink-0 rounded-xl border border-gold/45 object-cover"
                      />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="inline-flex items-center gap-1 rounded-full bg-gold/25 px-2 py-0.5 text-[9.5px] font-bold text-emerald">
                              <PackageCheck className="h-3 w-3" aria-hidden="true" />
                              {L(royalBundle.badge)}
                            </span>
                            <p className="mt-1 text-[13px] font-bold text-ink">{L(royalBundle.title)}</p>
                            <p className="mt-0.5 text-[10.5px] text-stone">
                              {royalBundle.includes.map((item) => L(item)).join(' · ')}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              removeBundleFromCart(bundleLine.bundleId);
                              notify(t('toast.removedFromCart'));
                            }}
                            className="shrink-0 text-stone transition hover:text-terracotta"
                            aria-label={`${t('common.remove')} ${L(royalBundle.title)}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="mt-auto flex items-center justify-between pt-3">
                          <span className="text-[11px] font-medium text-stone">
                            {L({ en: 'Qty: 1 bundle (limit 1)', ar: 'الكمية: باقة واحدة' })}
                          </span>
                          <span className="text-[13.5px] font-bold tabular-nums text-emerald">
                            {formatSAR(royalBundle.price)}
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}

                {cart.map((line) => {
                  const product = productById(line.productId);
                  if (!product) return null;
                  return (
                    <li key={line.productId} className="flex gap-3.5 p-4">
                      <Link to={`/product/${product.id}`} className="shrink-0">
                        <img
                          src={product.images[0]}
                          alt={L(product.name)}
                          loading="lazy"
                          className="h-[104px] w-[86px] rounded-xl border border-hairline object-cover"
                        />
                      </Link>

                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-gold-ink">
                              {product.brand}
                            </p>
                            <Link
                              to={`/product/${product.id}`}
                              className="mt-0.5 line-clamp-2 text-[12.5px] font-semibold text-ink transition hover:text-emerald"
                            >
                              {L(product.name)}
                            </Link>
                            <p className="mt-0.5 text-[10.5px] text-stone" dir="ltr">
                              {product.sku}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              removeFromCart(product.id);
                              notify(t('toast.removedFromCart'));
                            }}
                            className="shrink-0 text-stone transition hover:text-terracotta"
                            aria-label={`${t('common.remove')} ${L(product.name)}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                          <QuantityStepper
                            size="sm"
                            value={line.quantity}
                            onChange={(next) => setQuantity(product.id, next)}
                          />
                          <span className="text-[13px] font-bold tabular-nums text-emerald">
                            {formatSAR(product.price * line.quantity)}
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <Link to="/shop" className="mt-4 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald">
                <Arrow className="h-3.5 w-3.5 rotate-180" />
                {t('common.continueShopping')}
              </Link>
            </div>

            <aside>
              <div className="rounded-2xl border border-hairline bg-white p-5 lg:sticky lg:top-24">
                <h2 className="text-[14px] font-bold text-ink">{t('cartPage.summary')}</h2>

                {/* Promo Code box */}
                <div className="mt-4 border-b border-hairline pb-4">
                  <label htmlFor="promo-code" className="field-label flex items-center gap-1.5">
                    <Tag className="h-3 w-3 text-gold-ink" aria-hidden="true" />
                    {L({ en: 'Promo code', ar: 'رمز الخصم' })}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="promo-code"
                      type="text"
                      dir="ltr"
                      value={promoInput}
                      onChange={(event) => setPromoInput(event.target.value.toUpperCase())}
                      placeholder="AHSA25"
                      className="input-field !py-2 font-mono text-[12px] uppercase"
                    />
                    <button
                      type="button"
                      onClick={onApplyPromo}
                      className="shrink-0 rounded-full bg-emerald px-4 py-2 text-[11px] font-semibold text-ivory transition hover:bg-emerald-deep"
                    >
                      {L({ en: 'Apply', ar: 'تطبيق' })}
                    </button>
                  </div>

                  {promoResult.valid && promoResult.promo ? (
                    <div className="mt-2 flex items-center justify-between rounded-lg bg-emerald-mist px-3 py-1.5 text-[11px] text-emerald">
                      <span>
                        {promoResult.promo.code} · {L(promoResult.promo.label)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          clearPromoCode();
                          setPromoInput('');
                          setPromoFeedback(null);
                        }}
                        className="font-semibold underline underline-offset-2"
                      >
                        {L({ en: 'Remove', ar: 'إزالة' })}
                      </button>
                    </div>
                  ) : promoResult.reason === 'min_subtotal' && promoResult.promo && typeof promoResult.promo.minSubtotal === 'number' ? (
                    <p role="status" className="mt-1.5 text-[10.5px] text-stone">
                      {L({
                        en: `${promoResult.promo.code} requires ${formatSAR(promoResult.promo.minSubtotal)} (${formatSAR(Math.max(0, promoResult.promo.minSubtotal - cartSubtotal))} more).`,
                        ar: `الرمز ${promoResult.promo.code} يتطلب ${formatSAR(promoResult.promo.minSubtotal)} (تبقّى ${formatSAR(Math.max(0, promoResult.promo.minSubtotal - cartSubtotal))}).`,
                      })}
                    </p>
                  ) : promoFeedback ? (
                    <p role="alert" className="mt-1.5 text-[10.5px] text-terracotta">
                      {promoFeedback.text}
                    </p>
                  ) : cartSubtotal >= 150 ? (
                    <p className="mt-1.5 text-[10.5px] text-stone">
                      {L({
                        en: 'Eligible for AHSA25 (25% off) — ',
                        ar: 'طلبك مؤهل لرمز AHSA25 (خصم 25%) — ',
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setPromoInput('AHSA25');
                          applyPromoCode('AHSA25');
                        }}
                        className="font-semibold text-emerald underline underline-offset-2"
                      >
                        {L({ en: 'Apply AHSA25', ar: 'تطبيق AHSA25' })}
                      </button>
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[10.5px] text-stone">
                      {L({
                        en: `Add ${formatSAR(150 - cartSubtotal)} more to use code AHSA25.`,
                        ar: `أضف ${formatSAR(150 - cartSubtotal)} لاستخدام الرمز AHSA25.`,
                      })}
                    </p>
                  )}
                </div>

                <div className="mt-4">
                  <label htmlFor="delivery-zone" className="field-label">
                    {t('cartPage.zone')}
                  </label>
                  <select
                    id="delivery-zone"
                    value={zoneId}
                    onChange={(event) => {
                      setZoneId(event.target.value);
                      setFieldErrors((prev) => ({ ...prev, zone: undefined }));
                      setFormError('');
                    }}
                    aria-invalid={Boolean(fieldErrors.zone)}
                    aria-describedby={fieldErrors.zone ? 'zone-error' : undefined}
                    className={`input-field text-[12px] ${fieldErrors.zone ? 'border-terracotta' : ''}`}
                  >
                    <option value="">{t('cartPage.zonePlaceholder')}</option>
                    {deliveryZones.map((item) => (
                      <option key={item.id} value={item.id}>
                        {L(item.name)} — {L(item.eta)}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[10px] text-stone">
                    {zone
                      ? `${L(zone.eta)} · ${t('visit.freeOver')} ${formatSAR(zone.freeOver)}`
                      : t('cartPage.selectZone')}
                  </p>
                  {fieldErrors.zone && (
                    <p id="zone-error" role="alert" className="mt-1 text-[10.5px] text-terracotta">
                      {fieldErrors.zone}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-2.5 border-t border-hairline pt-4">
                  <div>
                    <label htmlFor="order-name" className="field-label">
                      {L({ en: 'Your name', ar: 'الاسم الكامل' })} <span className="text-terracotta">*</span>
                    </label>
                    <input
                      id="order-name"
                      type="text"
                      autoComplete="name"
                      value={customerName}
                      onChange={(event) => {
                        setCustomerName(event.target.value);
                        setFieldErrors((prev) => ({ ...prev, name: undefined }));
                        setFormError('');
                      }}
                      placeholder={L({ en: 'Name on the order', ar: 'الاسم على الطلب' })}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? 'name-error' : undefined}
                      className={`input-field text-[12px] ${fieldErrors.name ? 'border-terracotta' : ''}`}
                    />
                    {fieldErrors.name && (
                      <p id="name-error" role="alert" className="mt-1 text-[10.5px] text-terracotta">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="order-phone" className="field-label">
                      {L({ en: 'Mobile number', ar: 'رقم الجوال' })} <span className="text-terracotta">*</span>
                    </label>
                    <input
                      id="order-phone"
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      autoComplete="tel"
                      value={customerPhone}
                      onChange={(event) => {
                        setCustomerPhone(event.target.value);
                        setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                        setFormError('');
                      }}
                      placeholder="05X XXX XXXX"
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'phone-error' : undefined}
                      className={`input-field text-[12px] ${fieldErrors.phone ? 'border-terracotta' : ''}`}
                    />
                    {fieldErrors.phone && (
                      <p id="phone-error" role="alert" className="mt-1 text-[10.5px] text-terracotta">
                        {fieldErrors.phone}
                      </p>
                    )}
                  </div>
                  <label htmlFor="order-followup" className="flex items-start gap-2 text-[10px] leading-relaxed text-stone">
                    <input
                      id="order-followup"
                      type="checkbox"
                      checked={followUp}
                      onChange={(event) => setFollowUp(event.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                    />
                    <span>
                      {L({
                        en: 'Send me a WhatsApp follow-up about this order — one message, no marketing list.',
                        ar: 'أرسل لي متابعة واتساب حول هذا الطلب — رسالة واحدة فقط.',
                      })}
                    </span>
                  </label>
                </div>

                <dl className="mt-4 space-y-2.5 border-t border-hairline pt-4 text-[12px]">
                  <div className="flex items-center justify-between">
                    <dt className="text-stone">{t('common.subtotal')}</dt>
                    <dd className="font-semibold tabular-nums text-ink">{formatSAR(cartSubtotal)}</dd>
                  </div>
                  {promoResult.valid && discountAmount > 0 && (
                    <div className="flex items-center justify-between text-emerald">
                      <dt>
                        {L({ en: 'Promo discount', ar: 'خصم الرمز' })} ({promoResult.promo?.code})
                      </dt>
                      <dd className="font-semibold tabular-nums">-{formatSAR(discountAmount)}</dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <dt className="text-stone">{t('common.delivery')}</dt>
                    <dd className="font-semibold tabular-nums text-ink">
                      {!zone ? '—' : deliveryFee === 0 ? t('common.free') : formatSAR(deliveryFee)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-t border-hairline pt-3 text-[15px]">
                    <dt className="font-bold text-ink">{t('common.total')}</dt>
                    <dd className="font-bold tabular-nums text-emerald">{formatSAR(total)}</dd>
                  </div>
                  <p className="text-[10px] text-stone">{t('cartPage.deliveryNote')}</p>
                </dl>

                {formError && (
                  <p
                    id="order-form-error"
                    role="alert"
                    className="mt-3 text-[10.5px] leading-relaxed text-terracotta"
                  >
                    {formError}
                  </p>
                )}

                <a
                  href={waLink(whatsappMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleHandoff}
                  aria-describedby={formError ? 'order-form-error' : undefined}
                  className="btn-whatsapp mt-4 w-full"
                >
                  <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                  {t('cartPage.checkoutWhatsapp')}
                </a>

                {orderRef && (
                  <div className="mt-3 rounded-xl border border-emerald/20 bg-emerald-mist p-3">
                    <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-emerald">
                      {t('cartPage.reference')}
                    </p>
                    <p className="mt-0.5 font-mono text-[13px] font-bold text-emerald-deep" dir="ltr">
                      {orderRef}
                    </p>
                    <p className="mt-1 text-[10px] leading-relaxed text-stone">{t('cartPage.referenceNote')}</p>
                  </div>
                )}

                <p className="mt-3 rounded-xl bg-sand p-3 text-[10px] leading-relaxed text-stone">
                  {t('cartPage.checkoutNote')}
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>

      {bagLineCount > 0 && (
        <>
          <div className="h-[78px] lg:hidden" aria-hidden="true" />
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-lg lg:hidden">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0">
                <p className="text-[9px] uppercase tracking-[0.14em] text-stone">{t('common.total')}</p>
                <p className="text-[15px] font-bold tabular-nums text-emerald">{formatSAR(total)}</p>
              </div>
              <a
                href={waLink(whatsappMessage)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleHandoff}
                aria-describedby={formError ? 'order-form-error' : undefined}
                className="btn-whatsapp h-11 min-w-0 flex-1 justify-center px-4 text-[11.5px]"
              >
                <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
                {t('cartPage.checkoutWhatsapp')}
              </a>
            </div>
            {formError && <p className="mt-1.5 text-[10px] leading-relaxed text-terracotta">{formError}</p>}
          </div>
        </>
      )}
    </>
  );
}
