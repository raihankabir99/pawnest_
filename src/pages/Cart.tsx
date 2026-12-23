import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, PackageCheck, ShoppingBag, Store, Tag, Trash2, Truck } from 'lucide-react';
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { useLocale } from '../context/LocaleContext';
import { useStore } from '../context/StoreContext';
import { sizeLabels } from '../data/products';
import { useDeliveryZoneState } from '../lib/deliveryZones';
import { activeDeliveryZones, deliveryZoneText } from '../lib/deliveryZoneRules.mjs';
import { useCatalog } from '../lib/catalog';
import { formatSAR } from '../lib/format';
import { waLink } from '../lib/whatsapp';
import {
  nextOrderReference,
  readHandoffMemo,
  readOrders,
  rememberHandoffReference,
  resolvePlannedReference,
  saveOrderDraft,
  syncOrderDraft,
  updateOrder,
  type DraftSyncOutcome,
} from '../lib/orders';
import { useOrderSync } from '../lib/orderSync';
import {
  classifySaveResult,
  decidePromoReservation,
  decideQuote,
  isWhatsappReadyState,
  nextHandoffState,
  saveThenHandoff,
  shouldReleasePromoOnSyncFailure,
  type HandoffState,
} from '../lib/checkoutHandoff.mjs';
import {
  authoritativeMismatch,
  commercialSnapshotHash,
  messageInputFromAuthoritativeOrder,
} from '../lib/orderSnapshot.mjs';
import { track } from '../lib/analytics';
import { isCampaignExpired } from '../lib/promotions';
import {
  hasPendingPromoRelease,
  recordRedemption,
  releasePromo,
  reservePromo,
  retryPendingPromoRelease,
  revalidatePromo,
} from '../lib/promoCodes';
import { priceFor, quoteOrder, useProductDiscounts, type ServerQuoteLine } from '../lib/productDiscounts';
import { useStorefrontConfig } from '../lib/storefrontConfig';
import { isValidSaudiPhone, reconcileOrderDraft, syncOrderDetails } from '../lib/submissions';
import { authoritativeOrderFromRow } from '../lib/orderReadback.mjs';
import { isValidEmail, subscribeToNewsletter } from '../lib/newsletter';
import { requestFollowUp } from '../lib/commerce';
import { useDocumentMeta } from '../lib/meta';
import { SHOWROOM } from '../lib/showroom';
import { buildOrderMessage, lineKey, orderTotal, quoteLineUnitPrice, resolveDeliveryFee, validateCheckout } from '../lib/orderWorkflow.mjs';
import type { CartLine, FulfilmentMethod, Product, StoredOrder } from '../types';
import PageHero from '../components/ui/PageHero';
import QuantityStepper from '../components/ui/QuantityStepper';
import Arrow from '../components/ui/Arrow';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';

type ErrorKey = 'name' | 'phone' | 'zoneId' | 'city' | 'area' | 'address' | 'pickupDate';

const PICKUP_ZONE_ID = 'pickup';

export default function Cart() {
  const { t, L, lang } = useLocale();
  const {
    cart,
    bundleCart,
    cartSubtotal,
    promoCode,
    promoResult,
    discountAmount,
    promoEligibleSubtotal,
    bundleSubtotal,
    setLineQuantity,
    removeCartLine,
    removeBundleFromCart,
    applyPromoCode,
    clearPromoCode,
    clearCart,
    notify,
  } = useStore();
  const { royalBundle } = useStorefrontConfig();
  const productDiscounts = useProductDiscounts();
  const { products } = useCatalog();
  const zoneState = useDeliveryZoneState();
  const activeZones = useMemo(() => activeDeliveryZones(zoneState.zones), [zoneState.zones]);
  const productById = (productId: string) => products.find((product) => product.id === productId);

  /** Today's selling price for one line, including a variant's own price. */
  const priceOfProduct = (product: Product, line?: CartLine): number => {
    let base = product.price;
    if (product.inventoryMode === 'variant') {
      const variant = product.variants?.find(
        (item) => item.id === line?.variantId || item.optionValues?.size === line?.options?.size,
      );
      if (variant) base = variant.price ?? product.price + (Number(variant.priceAdjustment) || 0);
    }
    return priceFor({ id: product.id, price: base }, productDiscounts).finalPrice;
  };

  const [fulfilment, setFulfilment] = useState<FulfilmentMethod>('delivery');
  const [zoneId, setZoneId] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [followUp, setFollowUp] = useState(false);
  const [newsletterOptIn, setNewsletterOptIn] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [formError, setFormError] = useState('');
  const [handoffNotice, setHandoffNotice] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ErrorKey, string>>>({});
  const [orderRef, setOrderRef] = useState<string | null>(null);
  /** What the shared database said about this draft, if it was asked at all. */
  const syncEntry = useOrderSync(orderRef);
  /** The number in use now; a refused one is replaced by a free one. */
  const activeReference = syncEntry?.reference ?? orderRef;
  /**
   * Explicit handoff states: local draft, promo reserved, pending save,
   * uncertain save, server-persisted order, WhatsApp window pending/opened.
   * Opening the window is not proof the message was sent or confirmed.
   */
  const [handoffState, setHandoffState] = useState<HandoffState>('idle');
  const handedOff = isWhatsappReadyState(handoffState);
  const handoffOpened = handoffState === 'whatsapp_opened';
  /** The final message built from the successful server quote, reused on a repeat click. */
  const [handedOffMessage, setHandedOffMessage] = useState<string | null>(null);
  const handoffLock = useRef(false);

  const [promoInput, setPromoInput] = useState(promoCode);
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);

  const previewReference = useMemo(() => nextOrderReference(), []);

  /** The bag as the shop database sees it: product lines, bundles marked. */
  const promoSendLines = useMemo(
    () => [
      ...cart
        .map((line) => {
          const product = productById(line.productId);
          return product
            ? {
                productId: product.id,
                quantity: line.quantity,
                isBundle: false,
                ...(line.variantId ? { variantId: line.variantId } : {}),
                ...(line.options && Object.keys(line.options).length > 0 ? { options: line.options } : {}),
              }
            : null;
        })
        .filter((line): line is NonNullable<typeof line> => line !== null),
      ...bundleCart.map((line) => ({
        productId: line.bundleId,
        quantity: line.quantity,
        isBundle: true,
      })),
    ],
    [cart, bundleCart, products],
  );

  /** One place for the reason the shop gives for refusing a code. */
  const promoReasonText = (reason?: string): string => {
    const messages: Record<string, string> = {
      not_found: L({ en: 'Promo code not recognized.', ar: 'رمز الخصم غير صحيح.' }),
      inactive: L({ en: 'This promo code is currently inactive.', ar: 'رمز الخصم غير مفعّل حاليًا.' }),
      archived: L({ en: 'This promo code has ended.', ar: 'انتهى هذا الرمز.' }),
      not_started: L({ en: 'This promo code is not active yet.', ar: 'لم يبدأ هذا الرمز بعد.' }),
      expired: L({ en: 'This promo code has expired.', ar: 'انتهت صلاحية رمز الخصم.' }),
      usage_limit: L({
        en: 'This promo code has reached its usage limit.',
        ar: 'وصل رمز الخصم إلى حد الاستخدام.',
      }),
      not_eligible: L({
        en: 'This code does not apply to the products in your bag.',
        ar: 'لا ينطبق هذا الرمز على المنتجات في حقيبتك.',
      }),
      min_quantity: L({
        en: 'Your bag does not have enough eligible pieces for this code.',
        ar: 'لا تحتوي حقيبتك على عدد قطع مؤهل كافٍ لهذا الرمز.',
      }),
      min_subtotal: L({
        en: 'The eligible subtotal is below the minimum for this code.',
        ar: 'المبلغ المؤهل أقل من الحد الأدنى لهذا الرمز.',
      }),
      rate_limited: L({
        en: 'Too many attempts. Please try again later.',
        ar: 'محاولات كثيرة. يُرجى المحاولة لاحقًا.',
      }),
    };
    return messages[reason ?? 'not_found'] ?? messages.not_found;
  };

  useDocumentMeta({
    title: { en: 'Cart · PawNest', ar: 'السلة · PawNest' },
    description: { en: 'Review your PawNest selection and arrange the visit or delivery.' },
    path: '/cart',
    noindex: true,
  });

  const bundleExpiredInBag =
    bundleCart.some((line) => line.bundleId === royalBundle.id) &&
    (!royalBundle.enabled ||
      royalBundle.visible === false ||
      isCampaignExpired(royalBundle.campaignEndsAt));

  const isPickup = fulfilment === 'pickup';
  const zone = isPickup ? undefined : activeZones.find((item) => item.id === zoneId);
  // The free-delivery threshold applies to the bag before a discount, which is
  // the same rule the shop database applies. A missing/inactive zone is shown
  // as unknown, never as free.
  const deliveryFee = resolveDeliveryFee({
    fulfilment,
    zone,
    subtotal: cartSubtotal,
  });
  const total =
    deliveryFee === null
      ? null
      : orderTotal({
          subtotal: cartSubtotal,
          discount: discountAmount,
          deliveryFee,
        });

  const labelFor = (key: ErrorKey): string =>
    ({
      name: L({ en: 'Add the name for this order.', ar: 'أضف الاسم لهذا الطلب.' }),
      phone: L({
        en: 'Add a valid Saudi mobile number, e.g. 05X XXX XXXX.',
        ar: 'أضف رقم جوال سعودي صحيح مثل 05X XXX XXXX.',
      }),
      zoneId: L({ en: 'Choose a delivery zone.', ar: 'اختر منطقة التوصيل.' }),
      city: L({ en: 'Add the city.', ar: 'أضف المدينة.' }),
      area: L({ en: 'Add the district or area.', ar: 'أضف الحي.' }),
      address: L({
        en: 'Add the full delivery address, at least 8 characters.',
        ar: 'أضف عنوان التوصيل الكامل، 8 أحرف على الأقل.',
      }),
      pickupDate: L({
        en: 'Choose a pickup date today or later.',
        ar: 'اختر تاريخ استلام اليوم أو لاحقًا.',
      }),
    })[key];

  const summary = useMemo(() => {
    const productLines = cart
      .map((line) => {
        const product = productById(line.productId);
        if (!product) return '';
        const size = line.options?.size ? ` · ${L(sizeLabels[line.options.size])}` : '';
        return `${line.quantity} × ${L(product.name)}${size} — ${formatSAR(priceOfProduct(product, line) * line.quantity)}`;
      })
      .filter(Boolean);

    const bundleLinesText = bundleCart
      .map((line) => {
        if (line.bundleId !== royalBundle.id) return '';
        return `1 × ${L(royalBundle.title)} — ${formatSAR(royalBundle.price)}`;
      })
      .filter(Boolean);

    return [...bundleLinesText, ...productLines].join('\n');
  }, [cart, bundleCart, royalBundle, L, products, productDiscounts]);

  interface ServerNumbers {
    subtotal: number;
    discount: number;
    deliveryFee: number;
    total: number;
    unitPrices: Record<string, number>;
    lines: ServerQuoteLine[];
  }

  /** Local preview link before the handoff; the click always awaits the saved order. */
  const previewMessage = buildOrderMessage(
    {
      reference: activeReference ?? previewReference,
      customer: { name: customerName.trim(), phone: customerPhone.trim() },
      fulfilment,
      delivery: isPickup
        ? undefined
        : { city: city.trim(), area: area.trim(), address: address.trim() },
      pickup: isPickup
        ? { showroom: SHOWROOM.address.full, date: pickupDate, time: pickupTime.trim() }
        : undefined,
      lines: cart
        .map((line) => {
          const product = productById(line.productId);
          if (!product) return null;
          return {
            name: L(product.name),
            quantity: line.quantity,
            unitPrice: priceOfProduct(product, line),
            ...(line.options?.size ? { options: { size: line.options.size } } : {}),
          };
        })
        .filter((line): line is NonNullable<typeof line> => line !== null),
      bundles: bundleCart
        .filter((line) => line.bundleId === royalBundle.id)
        .map((line) => ({ name: L(royalBundle.title), quantity: line.quantity, price: royalBundle.price })),
      subtotal: cartSubtotal,
      discount: discountAmount,
      promoCode: promoResult.valid ? promoResult.promo?.code : undefined,
      deliveryFee: deliveryFee ?? 0,
      total:
        total ??
        orderTotal({ subtotal: cartSubtotal, discount: discountAmount, deliveryFee: deliveryFee ?? 0 }),
      notes: customerNotes.trim(),
    },
    lang === 'ar' ? 'ar' : 'en',
    (value) => formatSAR(value),
  );

  const whatsappMessage = handedOffMessage ?? previewMessage;

  /**
   * The bag itself, not the typed details: if the same items are handed off
   * again, the existing order is updated instead of duplicated.
   */
  const bagSignature = useMemo(
    () =>
      JSON.stringify({
        lines: cart.map((line) => `${lineKey(line)}:${line.quantity}`).sort(),
        bundles: bundleCart.map((line) => `${line.bundleId}:${line.quantity}`).sort(),
        promo: promoResult.valid ? (promoResult.promo?.code ?? null) : null,
      }),
    [cart, bundleCart, promoResult.valid, promoResult.promo?.code],
  );

  /**
   * Apply asks the shop database first, then the local preview. A code that the
   * server refuses is never shown as applied, even if the local copy is stale.
   */
  const onApplyPromo = async () => {
    if (promoBusy) return;
    setPromoBusy(true);
    try {
      const res = applyPromoCode(promoInput);
      const server = await revalidatePromo(promoInput, promoSendLines);

      if (server && !server.ok) {
        clearPromoCode();
        setPromoFeedback({ ok: false, text: promoReasonText(server.reason) });
        return;
      }

      if (res.reason === 'ok' && res.promo) {
        setPromoInput(res.promo.code);
        const discount = Math.max(0, (server && server.ok ? server.discount : res.discount) ?? 0);
        if (server && server.ok && typeof server.discount === 'number' && server.discount !== res.discount) {
          setPromoFeedback({
            ok: true,
            text: L({
              en: `${res.promo.code} applied. The shop recalculated the discount to ${formatSAR(server.discount)}.`,
              ar: `تم تطبيق الرمز ${res.promo.code}. أعاد المتجر حساب الخصم إلى ${formatSAR(server.discount)}.`,
            }),
          });
          return;
        }
        setPromoFeedback({
          ok: true,
          text: L({
            en: `${res.promo.code} applied (-${formatSAR(discount)}).`,
            ar: `تم تطبيق الرمز ${res.promo.code} (-${formatSAR(discount)}).`,
          }),
        });
      } else {
        setPromoFeedback({ ok: false, text: promoReasonText(res.reason) });
      }
    } finally {
      setPromoBusy(false);
    }
  };

  const clearErrors = () => {
    setFieldErrors({});
    setFormError('');
  };

  const completeHandoff = async () => {
    if (handoffLock.current) return;
    handoffLock.current = true;
    setFormError('');
    setHandoffNotice('');

    let reservedToken: string | null = null;
    let reservedReference: string | null = null;
    let activeOrder: StoredOrder | null = null;

    try {
      // A previous release that did not finish blocks new promo reservations and
      // order retries until it is resolved explicitly.
      if (hasPendingPromoRelease()) {
        const released = await retryPendingPromoRelease();
        if (!released.ok) {
          setFormError(
            L({
              en: 'A previous promo reservation is still waiting to be released. Check your connection and try again.',
              ar: 'ما زال حجز رمز خصم سابق في انتظار التحرير. تحقق من اتصالك وحاول مرة أخرى.',
            }),
          );
          return;
        }
      }

      const appliedPromo = promoResult.valid ? promoResult.promo : null;

      // The shop recomputes the discount from its own prices before the order
      // is accepted. If the code changed, stop instead of sending a price the
      // desk would have to refuse.
      if (appliedPromo) {
        const server = await revalidatePromo(appliedPromo.code, promoSendLines);
        if (server && !server.ok) {
          clearPromoCode();
          setPromoInput('');
          setPromoFeedback({ ok: false, text: promoReasonText(server.reason) });
          notify(L({ en: 'Promo code removed — it is no longer valid.', ar: 'أُزيل رمز الخصم — لم يعد صالحًا.' }));
          return;
        }
      }

      // Freeze the commercial snapshot for this attempt. A changed bag or promo
      // never reuses an earlier checkout attempt.
      const commercialHash = commercialSnapshotHash({
        lines: cart,
        bundleLines: bundleCart,
        promoCode: appliedPromo?.code ?? null,
        fulfilment,
        zoneId: isPickup ? PICKUP_ZONE_ID : (zone?.id ?? zoneId ?? ''),
      });

      const memo = readHandoffMemo(bagSignature);
      const memoReference = orderRef ?? memo?.reference ?? null;
      let existing = memoReference
        ? readOrders().find((order) => order.reference === memoReference)
        : undefined;
      if (!existing && memo?.databaseId) {
        existing = readOrders().find((order) => order.databaseId === memo.databaseId);
      }
      if (!existing && orderRef) {
        existing = readOrders().find((order) => order.reference === orderRef);
      }

      if (existing) {
        const existingHash = existing.commercialHash ?? commercialSnapshotHash(existing);
        if (existingHash !== commercialHash) {
          // Cart changed after an earlier attempt. Reconcile an uncertain old
          // attempt first (read-only), then start a new attempt with a new UUID
          // and reference. The old saved row, if any, stays untouched.
          if (
            !existing.remoteId &&
            (existing.syncState === 'save_uncertain' || existing.syncState === 'save_pending')
          ) {
            const inspected = await reconcileOrderDraft(existing);
            if (!inspected.ok) {
              setFormError(
                inspected.reason === 'invalid'
                  ? L({
                      en: 'This earlier order draft predates secure guest verification and cannot be checked automatically. Please confirm it with the shop on WhatsApp before placing a new order.',
                      ar: 'مسودة الطلب السابقة هذه أقدم من نظام التحقق الآمن ولا يمكن التحقق منها تلقائياً. يرجى تأكيدها مع المتجر عبر واتساب قبل إنشاء طلب جديد.',
                    })
                  : L({
                      en: 'The shop could not confirm the earlier order attempt. Check your connection and try again before starting a new order.',
                      ar: 'تعذّر على المتجر تأكيد محاولة الطلب السابقة. تحقق من اتصالك وحاول مرة أخرى قبل بدء طلب جديد.',
                    }),
              );
              return;
            }
            if (inspected.found && inspected.row) {
              updateOrder(existing.id, authoritativeOrderFromRow(existing, inspected.row));
            } else {
              updateOrder(existing.id, { syncState: 'sync_failed' });
            }
          }
          existing = undefined;
        }
      }

      const plannedReference = existing ? existing.reference : resolvePlannedReference();

      // Delivery and pickup both need a fresh successful server quote before any
      // promo use or draft is stored. Local cached prices are never the final
      // numbers on the order or the WhatsApp message.
      const quote = await quoteOrder({
        lines: promoSendLines,
        zoneId: isPickup ? PICKUP_ZONE_ID : (zone?.id ?? ''),
        fulfilment,
        code: appliedPromo?.code ?? null,
      });
      const quoteDecision = decideQuote(quote, { hasLines: promoSendLines.length > 0 });
      if (!quoteDecision.ok) {
        const zoneProblem =
          quote?.reason === 'unknown_delivery_zone' || quote?.reason === 'missing_delivery_zone';
        setFormError(
          zoneProblem && !isPickup
            ? L({
                en: 'This delivery zone is not available for delivery right now. Refresh the page and choose an active zone.',
                ar: 'منطقة التوصيل هذه غير متاحة للتوصيل الآن. حدّث الصفحة واختر منطقة نشطة.',
              })
            : quote?.reason === 'timeout'
              ? L({
                  en: 'The shop did not answer in time to confirm this order. Your order was not sent. Check your connection and try again.',
                  ar: 'لم يجب المتجر في الوقت المحدد لتأكيد الطلب. لم يُرسل طلبك. تحقق من اتصالك وحاول مرة أخرى.',
                })
              : isPickup
                ? L({
                    en: 'The shop could not confirm this pickup order. Check your connection and try again. Your order was not sent.',
                    ar: 'تعذّر على المتجر تأكيد طلب الاستلام. تحقق من اتصالك وحاول مرة أخرى. لم يُرسل طلبك.',
                  })
                : L({
                    en: 'The shop could not confirm the delivery fee and total. Check your connection and try again. Your order was not sent.',
                    ar: 'تعذّر على المتجر تأكيد رسوم التوصيل والإجمالي. تحقق من اتصالك وحاول مرة أخرى. لم يُرسل طلبك.',
                  }),
        );
        return;
      }
      const serverNumbers: ServerNumbers = {
        subtotal: quoteDecision.numbers.subtotal,
        discount: quoteDecision.numbers.discount,
        deliveryFee: quoteDecision.numbers.deliveryFee,
        total: quoteDecision.numbers.total,
        unitPrices: quoteDecision.numbers.unitPrices,
        lines: quoteDecision.numbers.lines as ServerQuoteLine[],
      };

      // The use is reserved before the order is stored, so two customers cannot
      // both take the last one. A saved order already owns its consumed use, so
      // it is not reserved again.
      let reservation: Awaited<ReturnType<typeof reservePromo>> = null;
      if (appliedPromo && !existing?.remoteId) {
        const reserved = await reservePromo(
          appliedPromo.code,
          plannedReference,
          promoSendLines,
          customerPhone.trim(),
        );
        const promoDecision = decidePromoReservation(reserved);
        if (!promoDecision.ok) {
          clearPromoCode();
          setPromoInput('');
          setPromoFeedback({
            ok: false,
            text:
              reserved === null || reserved?.timedOut
                ? L({
                    en: 'The shop did not confirm this promo code in time. Send the order again without it.',
                    ar: 'لم يؤكد المتجر رمز الخصم في الوقت المحدد. أرسل الطلب مرة أخرى بدونه.',
                  })
                : L({
                    en: 'This promo code cannot be used now. Send the order again without it.',
                    ar: 'لا يمكن استخدام رمز الخصم الآن. أرسل الطلب مرة أخرى بدونه.',
                  }),
          });
          notify(L({ en: 'Promo code removed.', ar: 'أُزيل رمز الخصم.' }));
          return;
        }
        reservation = reserved;
        reservedToken = promoDecision.token ?? null;
        reservedReference = plannedReference;
        setHandoffState(nextHandoffState('draft_local', 'promo_reserved'));
      }

      // The shop's own prices, delivery table and promo rule decide the numbers
      // written on the order. The local copy stays a preview.
      const finalDiscount = Math.max(0, serverNumbers.discount);
      const finalSubtotal = serverNumbers.subtotal;
      const finalDeliveryFee = serverNumbers.deliveryFee;
      const finalTotal = serverNumbers.total;

      const fields = {
        lines: cart,
        bundleLines: bundleCart,
        promoCode: promoResult.valid ? promoResult.promo?.code : undefined,
        discountAmount: finalDiscount > 0 ? finalDiscount : undefined,
        promoPercent: promoResult.valid ? promoResult.promo?.percent : undefined,
        eligibleSubtotal: promoResult.valid ? promoEligibleSubtotal : undefined,
        priceSnapshot: [
          ...cart
            .map((line) => {
              const product = productById(line.productId);
              if (!product) return null;
              return {
                productId: product.id,
                lineType: 'product',
                ...(line.variantId ? { variantId: line.variantId } : {}),
                ...(line.options ? { options: line.options } : {}),
                quantity: line.quantity,
                unitPrice: quoteLineUnitPrice(serverNumbers.lines, line) ?? priceOfProduct(product, line),
                regularPrice: product.price,
                productNameEn: product.name.en,
                productNameAr: product.name.ar,
              };
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
          ...bundleCart
            .filter((line) => line.bundleId === royalBundle.id)
            .map((line) => ({
              productId: royalBundle.id,
              bundleId: royalBundle.id,
              lineType: 'bundle',
              quantity: line.quantity,
              unitPrice: royalBundle.price,
              regularPrice: royalBundle.price,
              productNameEn: royalBundle.title.en,
              productNameAr: royalBundle.title.ar,
            })),
        ],
        subtotal: finalSubtotal,
        deliveryFee: finalDeliveryFee,
        total: finalTotal,
        zoneId: isPickup ? PICKUP_ZONE_ID : (zone?.id ?? ''),
        zoneName: isPickup
          ? { en: 'Store pickup', ar: 'استلام من المعرض' }
          : (zone?.name ?? { en: 'Delivery', ar: 'توصيل' }),
        fulfilment,
        delivery: isPickup
          ? undefined
          : { city: city.trim(), area: area.trim(), address: address.trim() },
        pickup: isPickup
          ? { showroom: SHOWROOM.address.full, date: pickupDate, time: pickupTime.trim() || undefined }
          : undefined,
        customer: {
          fullName: customerName,
          phone: customerPhone,
          city: isPickup ? SHOWROOM.address.city : city.trim(),
          notes: customerNotes,
        },
      };

      let orderToSync: StoredOrder;
      let syncDraft: (order: StoredOrder) => Promise<DraftSyncOutcome>;
      let hadStoredOrder = false;
      let isNewDraft = false;

      if (existing) {
        // Same bag, corrected details: keep the reference the customer saw and
        // the payment status staff may already have touched. The correction is
        // saved to the shared desk before WhatsApp opens, so staff do not work
        // from the old address on another device.
        const updated = updateOrder(existing.id, {
          ...fields,
          commercialHash,
          status: existing.status,
          events: existing.events,
        });
        if (!updated) {
          setFormError(
            L({
              en: 'The order could not be saved on this device. Try again.',
              ar: 'تعذّر حفظ الطلب على هذا الجهاز. حاول مرة أخرى.',
            }),
          );
          return;
        }
        setOrderRef(existing.reference);
        orderToSync = updated;
        activeOrder = updated;
        hadStoredOrder = Boolean(existing.remoteId);
        rememberHandoffReference(bagSignature, updated.reference, {
          databaseId: updated.databaseId,
          commercialHash,
        });
        if (existing.remoteId) {
          const storedRemoteId = existing.remoteId;
          syncDraft = async (candidate) => {
            const detail = await syncOrderDetails(candidate);
            if (detail.ok) {
              return {
                result: { transport: 'supabase' as const, ok: true, status: 'ok' as const, remoteId: storedRemoteId },
                order: candidate,
              };
            }
            if (detail.outcome === 'timeout') {
              return {
                result: {
                  transport: 'supabase' as const,
                  ok: false,
                  status: 'timeout' as const,
                  error: 'timeout',
                  code: 'timeout',
                  errorKind: 'timeout' as const,
                  retryable: true,
                  ambiguous: true,
                },
                order: candidate,
              };
            }
            if (detail.outcome === 'ambiguous') {
              return {
                result: {
                  transport: 'supabase' as const,
                  ok: false,
                  status: 'ambiguous' as const,
                  error: detail.reason ?? 'network_error',
                  code: 'ambiguous',
                  errorKind: 'transport' as const,
                  retryable: true,
                  ambiguous: true,
                },
                order: candidate,
              };
            }
            return {
              result: {
                transport: 'supabase' as const,
                ok: false,
                status: 'rejected' as const,
                error: detail.reason ?? 'update_refused',
                code: detail.reason ?? 'update_refused',
                errorKind: 'server' as const,
                retryable: false,
              },
              order: candidate,
            };
          };
        } else {
          syncDraft = (candidate) => syncOrderDraft(candidate);
        }
      } else {
        const draft = saveOrderDraft({
          ...fields,
          reference: plannedReference,
          status: 'sent_whatsapp',
          commercialHash,
        });
        setOrderRef(draft.reference);
        setHandoffState(nextHandoffState('idle', 'start'));
        orderToSync = draft;
        activeOrder = draft;
        syncDraft = (candidate) => syncOrderDraft(candidate);
        isNewDraft = true;
        // Persist the attempt identity before the first network call so a
        // refresh keeps the same UUID and reference.
        rememberHandoffReference(bagSignature, draft.reference, {
          databaseId: draft.databaseId,
          commercialHash,
        });
        if (appliedPromo) {
          setHandoffState(nextHandoffState('draft_local', 'promo_reserved'));
        }
      }

      const beforeSaveState: HandoffState = appliedPromo ? 'promo_reserved' : 'draft_local';
      setHandoffState(nextHandoffState(beforeSaveState, 'save_start'));

      // Database acknowledgement comes first. WhatsApp opens only inside
      // `saveThenHandoff` after the save succeeds, the saved totals match the
      // quote, and the message is built from the authoritative saved order.
      const handoff = await saveThenHandoff({
        draft: orderToSync,
        syncDraft,
        validateAuthoritative: (finalOrder) => {
          const mismatch = authoritativeMismatch(
            {
              subtotal: serverNumbers.subtotal,
              discount: serverNumbers.discount,
              deliveryFee: serverNumbers.deliveryFee,
              total: serverNumbers.total,
              promoCode: appliedPromo?.code ?? null,
            },
            finalOrder,
          );
          if (mismatch) {
            return {
              ok: false,
              reason: mismatch,
              authoritative: {
                reference: finalOrder.reference,
                subtotal: finalOrder.subtotal,
                discount: finalOrder.discountAmount ?? 0,
                deliveryFee: finalOrder.deliveryFee,
                total: finalOrder.total,
              },
            };
          }
          return { ok: true };
        },
        buildMessage: (finalOrder) =>
          buildOrderMessage(
            messageInputFromAuthoritativeOrder(finalOrder, {
              lang: lang === 'ar' ? 'ar' : 'en',
            }),
            lang === 'ar' ? 'ar' : 'en',
            (value) => formatSAR(value),
          ),
        openWhatsapp: (message) => openWhatsAppWindow(waLink(message)),
      });

      if (!handoff.ok) {
        const failedOrder = handoff.order ?? orderToSync;
        setOrderRef(failedOrder.reference);
        if (handoff.stage === 'authoritative') {
          // The row is saved; the saved totals differ from the quote. Block
          // WhatsApp and show the authoritative saved total instead.
          reservedToken = null;
          setHandoffState(nextHandoffState('save_pending', 'save_ok'));
          rememberHandoffReference(bagSignature, failedOrder.reference, {
            databaseId: failedOrder.databaseId,
            commercialHash,
          });
          setFormError(
            L({
              en: `The saved order total is ${formatSAR(failedOrder.total)} (${failedOrder.reference}). It differs from the earlier quote, so WhatsApp was not opened. Review the total and try again.`,
              ar: `إجمالي الطلب المحفوظ هو ${formatSAR(failedOrder.total)} (${failedOrder.reference}). يختلف عن العرض السابق، لذلك لم يُفتح واتساب. راجع الإجمالي وحاول مرة أخرى.`,
            }),
          );
          return;
        }
        if (handoff.result?.ok) {
          // The row was stored; only the local message could not be built.
          reservedToken = null;
          setHandoffState(nextHandoffState('save_pending', 'save_ok'));
          setFormError(
            L({
              en: 'The order was saved, but the WhatsApp message could not be prepared. Contact the shop with your order reference.',
              ar: 'تم حفظ الطلب، لكن تعذّر تجهيز رسالة واتساب. تواصل مع المعرض برقم الطلب.',
            }),
          );
          return;
        }
        // A definite refusal releases the reservation with the FINAL failed
        // reference and token. The release is awaited before the retry unlocks.
        if (
          reservedToken &&
          reservedReference &&
          shouldReleasePromoOnSyncFailure(handoff.result, { hadStoredOrder })
        ) {
          const released = await releasePromo(failedOrder.reference, reservedToken);
          reservedToken = null;
          if (released.pending) {
            setHandoffNotice(
              L({
                en: 'The promo reservation is still waiting to be released. New promo codes stay blocked until the release finishes.',
                ar: 'ما زال حجز رمز الخصم في انتظار التحرير. تبقى رموز الخصم الجديدة محظورة حتى ينتهي التحرير.',
              }),
            );
          }
        }
        reservedToken = null;
        const classified = classifySaveResult(handoff.result);
        if (classified.outcome === 'timeout' || classified.outcome === 'ambiguous') {
          setHandoffState(
            nextHandoffState(
              'save_pending',
              classified.outcome === 'timeout' ? 'save_timeout' : 'save_ambiguous',
            ),
          );
          setFormError(
            L({
              en: 'The shop did not confirm whether this order was saved. Do not send the WhatsApp message yet. Use “Try saving again” to check the saved order first.',
              ar: 'لم يؤكد المتجر ما إذا كان الطلب قد حُفظ. لا ترسل رسالة واتساب بعد. استخدم «حاول الحفظ مرة أخرى» للتحقق من الطلب المحفوظ أولًا.',
            }),
          );
          return;
        }
        setHandoffState(nextHandoffState('save_pending', 'save_rejected'));
        setFormError(
          handoff.result?.code === 'reference_taken'
            ? L({
                en: 'The shop system already uses this order number. Try again to save the order with a free one. Your order was not sent.',
                ar: 'رقم الطلب مستخدم في نظام المعرض. حاول مرة أخرى لحفظ الطلب برقم جديد. لم يُرسل طلبك.',
              })
            : handoff.result?.code === 'promo_reservation_missing'
              ? L({
                  en: 'The promo reservation for this draft is no longer active. Remove the promo code and send the order again.',
                  ar: 'حجز رمز الخصم لهذه المسودة لم يعد نشطًا. أزل رمز الخصم وأرسل الطلب مرة أخرى.',
                })
              : L({
                  en: 'The shop could not save this order. Check your connection and try again. Your order was not sent.',
                  ar: 'تعذّر على المتجر حفظ الطلب. تحقق من اتصالك وحاول مرة أخرى. لم يُرسل طلبك.',
                }),
        );
        return;
      }

      const finalOrder = handoff.order;
      const finalReference = finalOrder.reference;
      reservedToken = null;

      // Only a server-confirmed reservation and a saved order write the local
      // redemption history.
      if (appliedPromo && reservation) {
        recordRedemption({
          id: `redemption-${Date.now()}`,
          promoId: appliedPromo.id,
          code: appliedPromo.code,
          orderReference: finalReference,
          customerPhone: customerPhone.trim(),
          eligibleSubtotal: reservation.eligibleSubtotal || promoEligibleSubtotal,
          discountAmount: serverNumbers.discount,
          percent: reservation.percent || appliedPromo.percent,
          createdAt: new Date().toISOString(),
        });
      }

      if (isNewDraft) {
        if (followUp) {
          requestFollowUp({
            name: customerName.trim(),
            phone: customerPhone.trim(),
            consent: true,
            channel: 'whatsapp',
            reference: finalReference,
          });
        }

        // Newsletter consent is separate from the order and never blocks it.
        // The address is not stored on the order; only the list receives it.
        if (newsletterOptIn && isValidEmail(newsletterEmail)) {
          void subscribeToNewsletter(newsletterEmail, 'checkout');
        }
      }

      rememberHandoffReference(bagSignature, finalReference, {
        databaseId: finalOrder.databaseId,
        commercialHash,
      });
      setOrderRef(finalReference);
      setHandedOffMessage(handoff.message);
      const savedState = nextHandoffState('save_pending', 'save_ok');
      const readyState = nextHandoffState(savedState, 'message_ready');
      setHandoffState(handoff.opened ? nextHandoffState(readyState, 'whatsapp_opened') : readyState);
      if (handoff.opened) {
        track('order_whatsapp_handoff', { reference: finalReference });
      } else {
        setHandoffNotice(
          L({
            en: 'The order is saved in the shop system, but the WhatsApp window did not open. Use the button above to open WhatsApp and send it.',
            ar: 'تم حفظ الطلب في نظام المعرض، لكن نافذة واتساب لم تُفتح. استخدم الزر أعلاه لفتح واتساب وإرساله.',
          }),
        );
      }
    } catch {
      // Only a definite refusal may release; this catch cannot prove the row
      // was not stored, so keep the reservation and block WhatsApp.
      if (reservedToken && activeOrder) {
        const released = await releasePromo(activeOrder.reference, reservedToken);
        if (released.pending) {
          setHandoffNotice(
            L({
              en: 'The promo reservation is still waiting to be released. New promo codes stay blocked until the release finishes.',
              ar: 'ما زال حجز رمز الخصم في انتظار التحرير. تبقى رموز الخصم الجديدة محظورة حتى ينتهي التحرير.',
            }),
          );
        }
      }
      setFormError(
        L({
          en: 'The order was not confirmed. Check your connection and tap the checkout button again to check the saved order.',
          ar: 'لم يتم تأكيد الطلب. تحقق من اتصالك واضغط زر إتمام الطلب مرة أخرى للتحقق من الطلب المحفوظ.',
        }),
      );
    } finally {
      handoffLock.current = false;
    }
  };

  const handleHandoff = async (event: MouseEvent<HTMLAnchorElement>) => {
    // Once the order is saved, the anchor itself opens WhatsApp with the final
    // message. No second save and no second order are made.
    if (handedOff && orderRef) return;

    if (bundleExpiredInBag) {
      event.preventDefault();
      setFormError(
        L({
          en: 'The Royal Starter Bundle in your bag is no longer available. Remove it before sending your order.',
          ar: 'باقة البداية الملكية في حقيبتك لم تعد متاحة. يُرجى إزالتها قبل إرسال الطلب.',
        }),
      );
      return;
    }

    const check = validateCheckout({
      fulfilment,
      name: customerName,
      phone: customerPhone,
      zoneId,
      city,
      area,
      address,
      pickupDate,
    });

    if (!check.ok) {
      event.preventDefault();
      const nextErrors: Partial<Record<ErrorKey, string>> = {};
      for (const key of Object.keys(check.errors) as ErrorKey[]) {
        nextErrors[key] = labelFor(key);
      }
      setFieldErrors(nextErrors);
      setFormError(
        L({
          en: 'Finish the highlighted fields so the showroom can prepare this order.',
          ar: 'أكمل الحقول المحددة ليجهّز المعرض طلبك.',
        }),
      );
      const order: ErrorKey[] = ['name', 'phone', isPickup ? 'pickupDate' : 'zoneId', 'city', 'area', 'address'];
      const first = order.find((key) => nextErrors[key]);
      if (first) {
        const target = document.getElementById(fieldId(first));
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target?.focus({ preventScroll: true });
      }
      return;
    }

    if (!isPickup && !zone) {
      event.preventDefault();
      const message = L({
        en: 'This delivery zone is no longer available. Choose an active zone.',
        ar: 'منطقة التوصيل هذه لم تعد متاحة. اختر منطقة نشطة.',
      });
      setFieldErrors({ zoneId: message });
      setFormError(message);
      const target = document.getElementById(fieldId('zoneId'));
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target?.focus({ preventScroll: true });
      return;
    }

    event.preventDefault();
    clearErrors();
    await completeHandoff();
  };

  /** Retry the save then open WhatsApp; same draft, same UUID, no duplicate. */
  const retrySync = () => {
    if (!orderRef || handoffLock.current) return;
    void completeHandoff();
  };

  const bagLineCount = cart.length + bundleCart.length;

  const errorText = (key: ErrorKey) =>
    fieldErrors[key] ? (
      <p id={`${fieldId(key)}-error`} role="alert" className="mt-1 text-[10.5px] text-terracotta">
        {fieldErrors[key]}
      </p>
    ) : null;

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
                    setOrderRef(null);
                    setHandoffState('idle');
                    setHandoffNotice('');
                    setHandedOffMessage(null);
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
                    en: 'The Royal Starter Bundle offer in your bag has ended or is no longer available. Please remove it before checking out.',
                    ar: 'انتهى عرض باقة البداية الملكية في حقيبتك أو لم يعد متاحًا. يُرجى إزالتها قبل إتمام الطلب.',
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
                  const key = lineKey(line);
                  const size = line.options?.size;
                  const lineStock = product.inventoryMode === 'variant'
                    ? (product.variants?.find((variant) =>
                        variant.id === line.variantId || variant.optionValues?.size === size,
                      )?.stock ?? 0)
                    : product.stock;
                  return (
                    <li key={key} className="flex gap-3.5 p-4">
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
                            <Link
                              to={`/product/${product.id}`}
                              className="mt-0.5 line-clamp-2 text-[12.5px] font-semibold text-ink transition hover:text-emerald"
                            >
                              {L(product.name)}
                            </Link>
                            {size && (
                              <p className="mt-0.5 text-[10.5px] text-stone">
                                {t('product.sizesTitle')}: <strong className="font-semibold text-ink">{L(sizeLabels[size])}</strong>
                              </p>
                            )}
                            <p className="mt-0.5 text-[10.5px] text-stone" dir="ltr">
                              {product.sku}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              removeCartLine(key);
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
                            max={Math.max(1, Math.min(lineStock, 20))}
                            onChange={(next) => setLineQuantity(key, next)}
                          />
                          <span className="text-[13px] font-bold tabular-nums text-emerald">
                            {formatSAR(priceOfProduct(product, line) * line.quantity)}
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

                {/* Fulfilment switch — delivery or showroom pickup */}
                <div className="mt-4">
                  <p className="field-label">{L({ en: 'How to receive your order', ar: 'طريقة استلام الطلب' })}</p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2" role="group" aria-label={L({ en: 'Fulfilment method', ar: 'طريقة الاستلام' })}>
                    <button
                      type="button"
                      onClick={() => {
                        setFulfilment('delivery');
                        clearErrors();
                      }}
                      aria-pressed={fulfilment === 'delivery'}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-[11.5px] font-semibold transition ${
                        fulfilment === 'delivery'
                          ? 'border-emerald bg-emerald text-ivory'
                          : 'border-hairline bg-white text-ink hover:border-emerald/45'
                      }`}
                    >
                      <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                      {L({ en: 'Delivery', ar: 'توصيل' })}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFulfilment('pickup');
                        clearErrors();
                        setZoneId('');
                      }}
                      aria-pressed={fulfilment === 'pickup'}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-[11.5px] font-semibold transition ${
                        fulfilment === 'pickup'
                          ? 'border-emerald bg-emerald text-ivory'
                          : 'border-hairline bg-white text-ink hover:border-emerald/45'
                      }`}
                    >
                      <Store className="h-3.5 w-3.5" aria-hidden="true" />
                      {L({ en: 'Store pickup', ar: 'استلام من المعرض' })}
                    </button>
                  </div>
                </div>

                {isPickup ? (
                  <div className="mt-3 rounded-xl border border-emerald/20 bg-emerald-mist p-3">
                    <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-emerald">
                      {L({ en: 'Pickup showroom', ar: 'معرض الاستلام' })}
                    </p>
                    <p className="mt-1 text-[11.5px] font-medium leading-relaxed text-ink">
                      {SHOWROOM.address.full}
                    </p>
                    <p className="mt-1 text-[10px] text-stone">
                      {L({
                        en: 'No delivery fee. We arrange the exact time on WhatsApp.',
                        ar: 'بدون رسوم توصيل. نتفق على الوقت المناسب عبر واتساب.',
                      })}
                    </p>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="pickup-date" className="field-label">
                          {L({ en: 'Preferred date', ar: 'التاريخ المفضل' })}{' '}
                          <span className="text-terracotta">*</span>
                        </label>
                        <input
                          id="pickup-date"
                          type="date"
                          value={pickupDate}
                          onChange={(event) => {
                            setPickupDate(event.target.value);
                            setFieldErrors((prev) => ({ ...prev, pickupDate: undefined }));
                            setFormError('');
                          }}
                          aria-invalid={Boolean(fieldErrors.pickupDate)}
                          aria-describedby={fieldErrors.pickupDate ? 'pickup-date-error' : undefined}
                          className={`input-field text-[12px] ${fieldErrors.pickupDate ? 'border-terracotta' : ''}`}
                        />
                        {errorText('pickupDate')}
                      </div>
                      <div>
                        <label htmlFor="pickup-time" className="field-label">
                          {L({ en: 'Preferred time', ar: 'الوقت المفضل' })}
                        </label>
                        <input
                          id="pickup-time"
                          type="text"
                          value={pickupTime}
                          onChange={(event) => setPickupTime(event.target.value)}
                          placeholder={L({ en: 'e.g. evening', ar: 'مثال: مساءً' })}
                          className="input-field text-[12px]"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3">
                    <label htmlFor="delivery-zone" className="field-label">
                      {t('cartPage.zone')}
                    </label>
                    <select
                      id="delivery-zone"
                      value={zoneId}
                      onChange={(event) => {
                        setZoneId(event.target.value);
                        setFieldErrors((prev) => ({ ...prev, zoneId: undefined }));
                        setFormError('');
                      }}
                      aria-invalid={Boolean(fieldErrors.zoneId)}
                      aria-describedby={fieldErrors.zoneId ? 'delivery-zone-error' : undefined}
                      className={`input-field text-[12px] ${fieldErrors.zoneId ? 'border-terracotta' : ''}`}
                    >
                      <option value="">{t('cartPage.zonePlaceholder')}</option>
                      {activeZones.map((item) => (
                        <option key={item.id} value={item.id}>
                          {deliveryZoneText(item.name, lang)} — {deliveryZoneText(item.eta, lang)}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1.5 text-[10px] text-stone">
                      {zone
                        ? `${deliveryZoneText(zone.eta, lang)} · ${t('visit.freeOver')} ${formatSAR(zone.freeOver)}`
                        : activeZones.length === 0
                          ? L({
                              en: 'No active delivery zone is available right now. Message us on WhatsApp for delivery.',
                              ar: 'لا توجد منطقة توصيل نشطة الآن. راسلنا على واتساب لترتيب التوصيل.',
                            })
                          : t('cartPage.selectZone')}
                    </p>
                    {zoneState.source !== 'live' && (
                      <p
                        role="status"
                        className="mt-2 rounded-xl border border-gold/40 bg-sand/70 px-3 py-2 text-[10px] leading-relaxed text-gold-ink"
                      >
                        {zoneState.source === 'cache'
                          ? L({
                              en: 'Showing saved delivery zones. Final delivery fees are confirmed by the shop at checkout.',
                              ar: 'تُعرض مناطق توصيل محفوظة. يؤكد المتجر رسوم التوصيل النهائية عند إتمام الطلب.',
                            })
                          : L({
                              en: 'Showing offline fallback delivery zones. Final delivery fees are confirmed by the shop at checkout.',
                              ar: 'تُعرض مناطق توصيل احتياطية دون اتصال. يؤكد المتجر رسوم التوصيل النهائية عند إتمام الطلب.',
                            })}
                      </p>
                    )}
                    {errorText('zoneId')}

                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="delivery-city" className="field-label">
                          <CalendarClock className="h-3 w-3 text-gold-ink" aria-hidden="true" />{' '}
                          {L({ en: 'City', ar: 'المدينة' })} <span className="text-terracotta">*</span>
                        </label>
                        <input
                          id="delivery-city"
                          type="text"
                          autoComplete="address-level2"
                          value={city}
                          onChange={(event) => {
                            setCity(event.target.value);
                            setFieldErrors((prev) => ({ ...prev, city: undefined }));
                            setFormError('');
                          }}
                          aria-invalid={Boolean(fieldErrors.city)}
                          aria-describedby={fieldErrors.city ? 'delivery-city-error' : undefined}
                          className={`input-field text-[12px] ${fieldErrors.city ? 'border-terracotta' : ''}`}
                        />
                        {errorText('city')}
                      </div>
                      <div>
                        <label htmlFor="delivery-area" className="field-label">
                          {L({ en: 'District / area', ar: 'الحي' })} <span className="text-terracotta">*</span>
                        </label>
                        <input
                          id="delivery-area"
                          type="text"
                          autoComplete="address-level3"
                          value={area}
                          onChange={(event) => {
                            setArea(event.target.value);
                            setFieldErrors((prev) => ({ ...prev, area: undefined }));
                            setFormError('');
                          }}
                          aria-invalid={Boolean(fieldErrors.area)}
                          aria-describedby={fieldErrors.area ? 'delivery-area-error' : undefined}
                          className={`input-field text-[12px] ${fieldErrors.area ? 'border-terracotta' : ''}`}
                        />
                        {errorText('area')}
                      </div>
                    </div>

                    <div className="mt-2.5">
                      <label htmlFor="delivery-address" className="field-label">
                        {L({ en: 'Full delivery address', ar: 'عنوان التوصيل الكامل' })}{' '}
                        <span className="text-terracotta">*</span>
                      </label>
                      <textarea
                        id="delivery-address"
                        rows={2}
                        autoComplete="street-address"
                        value={address}
                        onChange={(event) => {
                          setAddress(event.target.value);
                          setFieldErrors((prev) => ({ ...prev, address: undefined }));
                          setFormError('');
                        }}
                        placeholder={L({ en: 'Street, building, landmark', ar: 'الشارع، المبنى، علامة قريبة' })}
                        aria-invalid={Boolean(fieldErrors.address)}
                        aria-describedby={fieldErrors.address ? 'delivery-address-error' : undefined}
                        className={`input-field resize-none text-[12px] ${fieldErrors.address ? 'border-terracotta' : ''}`}
                      />
                      {errorText('address')}
                    </div>
                  </div>
                )}

                {/* Promo code */}
                <div className="mt-4 border-t border-hairline pt-4">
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
                      onClick={() => void onApplyPromo()}
                      disabled={promoBusy || promoInput.trim().length === 0}
                      className="shrink-0 rounded-full bg-emerald px-4 py-2 text-[11px] font-semibold text-ivory transition hover:bg-emerald-deep disabled:opacity-60"
                    >
                      {promoBusy ? L({ en: 'Checking…', ar: 'جارٍ التحقق…' }) : L({ en: 'Apply', ar: 'تطبيق' })}
                    </button>
                  </div>

                  {promoResult.valid && promoResult.promo ? (
                    <div className="mt-2 flex items-center justify-between rounded-lg bg-emerald-mist px-3 py-1.5 text-[11px] text-emerald">
                      <span>
                        <span className="block">
                          {promoResult.promo.code} · {L(promoResult.promo.label)}
                        </span>
                        <span className="block text-[10px] text-stone">
                          {L({
                            en: `Eligible ${formatSAR(promoEligibleSubtotal)} at ${promoResult.promo.percent}% off`,
                            ar: `المبلغ المؤهل ${formatSAR(promoEligibleSubtotal)} بخصم ${promoResult.promo.percent}%`,
                          })}
                          {promoResult.promo.maxDiscount > 0
                            ? L({
                                en: ` · maximum ${formatSAR(promoResult.promo.maxDiscount)}`,
                                ar: ` · بحد أقصى ${formatSAR(promoResult.promo.maxDiscount)}`,
                              })
                            : ''}
                        </span>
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
                  ) : (
                    <p className="mt-1.5 text-[10.5px] text-stone">
                      {L({
                        en: 'One code per order. Enter a campaign code to see the discount here.',
                        ar: 'رمز واحد لكل طلب. أدخل رمز الحملة ليظهر الخصم هنا.',
                      })}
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
                      aria-describedby={fieldErrors.name ? 'order-name-error' : undefined}
                      className={`input-field text-[12px] ${fieldErrors.name ? 'border-terracotta' : ''}`}
                    />
                    {errorText('name')}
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
                      aria-describedby={fieldErrors.phone ? 'order-phone-error' : undefined}
                      className={`input-field text-[12px] ${fieldErrors.phone ? 'border-terracotta' : ''}`}
                    />
                    {errorText('phone')}
                    {!fieldErrors.phone && customerPhone.length > 0 && !isValidSaudiPhone(customerPhone) && (
                      <p className="mt-1 text-[10.5px] text-stone">
                        {L({ en: 'Use a Saudi mobile: 05X XXX XXXX.', ar: 'استخدم جوالًا سعوديًا: 05X XXX XXXX.' })}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="order-notes" className="field-label">
                      {L({ en: 'Order notes', ar: 'ملاحظات الطلب' })}
                    </label>
                    <textarea
                      id="order-notes"
                      rows={2}
                      value={customerNotes}
                      onChange={(event) => setCustomerNotes(event.target.value)}
                      placeholder={L({
                        en: 'Anything the team should know',
                        ar: 'أي شيء يهم الفريق معرفته',
                      })}
                      className="input-field resize-none text-[12px]"
                    />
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

                  <div className="rounded-xl border border-hairline bg-ivory/60 p-3">
                    <label htmlFor="order-newsletter" className="flex items-start gap-2 text-[10px] leading-relaxed text-stone">
                      <input
                        id="order-newsletter"
                        type="checkbox"
                        checked={newsletterOptIn}
                        onChange={(event) => setNewsletterOptIn(event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                      />
                      <span>
                        {L({
                          en: 'Email me PawNest news and offers — optional, unchecked by default.',
                          ar: 'أرسل لي أخبار PawNest وعروضها — اختياري وغير محدد افتراضيًا.',
                        })}
                      </span>
                    </label>
                    {newsletterOptIn && (
                      <div className="mt-2">
                        <label htmlFor="order-newsletter-email" className="field-label">
                          {L({ en: 'Email address', ar: 'البريد الإلكتروني' })}
                        </label>
                        <input
                          id="order-newsletter-email"
                          type="email"
                          inputMode="email"
                          dir="ltr"
                          autoComplete="email"
                          maxLength={200}
                          value={newsletterEmail}
                          onChange={(event) => setNewsletterEmail(event.target.value)}
                          placeholder="name@example.com"
                          className="input-field text-[12px]"
                        />
                        <p className="mt-1 text-[10px] leading-relaxed text-stone">
                          {L({
                            en: 'Unsubscribe at any time. The order does not depend on this box.',
                            ar: 'يمكنك إلغاء الاشتراك في أي وقت. الطلب لا يعتمد على هذا الخيار.',
                          })}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <dl className="mt-4 space-y-2.5 border-t border-hairline pt-4 text-[12px]">
                  <div className="flex items-center justify-between">
                    <dt className="text-stone">{t('common.subtotal')}</dt>
                    <dd className="font-semibold tabular-nums text-ink">{formatSAR(cartSubtotal)}</dd>
                  </div>
                  {promoResult.valid && promoEligibleSubtotal > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-stone">
                      <dt>{L({ en: 'Eligible for the code', ar: 'المبلغ المؤهل للرمز' })}</dt>
                      <dd className="tabular-nums">{formatSAR(promoEligibleSubtotal)}</dd>
                    </div>
                  )}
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
                      {isPickup
                        ? t('common.free')
                        : deliveryFee === null
                          ? L({ en: 'Calculated at checkout', ar: 'يُحسب عند إتمام الطلب' })
                          : deliveryFee === 0
                            ? t('common.free')
                            : formatSAR(deliveryFee)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-t border-hairline pt-3 text-[15px]">
                    <dt className="font-bold text-ink">{t('common.total')}</dt>
                    <dd className="font-bold tabular-nums text-emerald">
                      {total === null ? '—' : formatSAR(total)}
                    </dd>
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
                  {handedOff
                    ? handoffOpened
                      ? L({ en: 'Open WhatsApp again', ar: 'افتح واتساب مرة أخرى' })
                      : L({ en: 'Open WhatsApp to send', ar: 'افتح واتساب للإرسال' })
                    : t('cartPage.checkoutWhatsapp')}
                </a>

                {orderRef && (
                  <div className="mt-3 rounded-xl border border-emerald/20 bg-emerald-mist p-3">
                    <p className="flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-emerald">
                      {handedOff ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : null}
                      {t('cartPage.reference')}
                    </p>
                    <p className="mt-0.5 font-mono text-[13px] font-bold text-emerald-deep" dir="ltr">
                      {activeReference ?? orderRef}
                    </p>
                    <p className="mt-1 text-[10px] leading-relaxed text-stone">
                      {t('cartPage.referenceNote')}
                    </p>
                    {syncEntry && (
                      <div className="mt-1.5 border-t border-emerald/15 pt-1.5">
                        {syncEntry.renumberedFrom && syncEntry.reference && (
                          <p className="mb-1 text-[10px] leading-relaxed text-ink">
                            {L({
                              en: `The first number was already used by another order, so this order now has ${syncEntry.reference}. Send the WhatsApp message again with this number.`,
                              ar: `الرقم الأول كان مستخدمًا لطلب آخر، لذلك أصبح رقم طلبك ${syncEntry.reference}. أرسل رسالة واتساب مرة أخرى بهذا الرقم.`,
                            })}
                          </p>
                        )}
                        <p
                          role={syncEntry.state === 'failed' ? 'alert' : 'status'}
                          className={
                            syncEntry.state === 'synced'
                              ? 'flex items-center gap-1 text-[10px] leading-relaxed text-emerald'
                              : syncEntry.state === 'failed'
                                ? 'text-[10px] leading-relaxed text-terracotta'
                                : 'text-[10px] leading-relaxed text-stone'
                          }
                        >
                          {syncEntry.state === 'synced' && (
                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          {syncEntry.state === 'synced'
                            ? L({
                                en: 'Saved to the shop system.',
                                ar: 'تم الحفظ في نظام المعرض.',
                              })
                            : syncEntry.state === 'pending'
                              ? L({
                                  en: 'Saving this order to the shop system…',
                                  ar: 'جارٍ حفظ الطلب في نظام المعرض…',
                                })
                              : syncEntry.state === 'uncertain'
                                ? L({
                                    en: 'The shop did not confirm whether this order was saved. Do not send the message yet. Try saving again to check the saved order first.',
                                    ar: 'لم يؤكد المتجر ما إذا كان الطلب قد حُفظ. لا ترسل الرسالة بعد. حاول الحفظ مرة أخرى للتحقق من الطلب المحفوظ أولًا.',
                                  })
                              : syncEntry.error === 'reference_taken'
                                ? L({
                                    en: 'The shop system already uses this number. Try again to save the order with a free one — your WhatsApp message stays ready to send.',
                                    ar: 'رقم الطلب مستخدم في نظام المعرض. حاول مرة أخرى لحفظ الطلب برقم جديد — رسالتك في واتساب جاهزة للإرسال.',
                                  })
                                : L({
                                    en: 'Not saved to the shop system yet. Your order is kept on this device. Try saving again — WhatsApp opens only after the order is saved.',
                                    ar: 'لم يُحفظ الطلب في نظام المعرض بعد. طلبك محفوظ على هذا الجهاز. حاول الحفظ مرة أخرى — لا يُفتح واتساب إلا بعد حفظ الطلب.',
                                  })}
                        </p>
                        {(syncEntry.state === 'failed' || syncEntry.state === 'uncertain') && (
                          <button
                            type="button"
                            onClick={retrySync}
                            className="mt-1 text-[10px] font-semibold text-emerald underline underline-offset-2 hover:text-emerald-deep"
                          >
                            {L({ en: 'Try saving again', ar: 'حاول الحفظ مرة أخرى' })}
                          </button>
                        )}
                      </div>
                    )}
                    {handedOff && handoffOpened && (
                      <p className="mt-1.5 text-[10px] leading-relaxed text-stone">
                        {L({
                          en: 'WhatsApp was opened with this order. It only counts as sent when the chat shows the message, and the shop confirms it there.',
                          ar: 'فُتح واتساب مع هذا الطلب. يُعد مرسلًا فقط عندما تظهر الرسالة في المحادثة ويؤكدها المعرض.',
                        })}
                      </p>
                    )}
                    {handedOff && !handoffOpened && handoffNotice && (
                      <p role="status" className="mt-1.5 text-[10px] leading-relaxed text-gold-ink">
                        {handoffNotice}
                      </p>
                    )}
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
          <div
            data-birdbot-avoid="true"
            className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-lg lg:hidden"
          >
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0">
                <p className="text-[9px] uppercase tracking-[0.14em] text-stone">{t('common.total')}</p>
                <p className="text-[15px] font-bold tabular-nums text-emerald">
                  {total === null ? '—' : formatSAR(total)}
                </p>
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
                {handedOff
                  ? handoffOpened
                    ? L({ en: 'Open WhatsApp again', ar: 'افتح واتساب مرة أخرى' })
                    : L({ en: 'Open WhatsApp to send', ar: 'افتح واتساب للإرسال' })
                  : t('cartPage.checkoutWhatsapp')}
              </a>
            </div>
            {formError && <p className="mt-1.5 text-[10px] leading-relaxed text-terracotta">{formError}</p>}
          </div>
        </>
      )}
    </>
  );
}

/** Opens WhatsApp in a new tab after the order is saved; returns false if blocked. */
function openWhatsAppWindow(url: string): boolean {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return false;
  try {
    const opened = window.open(url, '_blank');
    if (!opened) return false;
    try {
      opened.opener = null;
    } catch {
      /* cross-origin window: the browser already isolates it */
    }
    return true;
  } catch {
    return false;
  }
}

function fieldId(key: ErrorKey): string {
  switch (key) {
    case 'name':
      return 'order-name';
    case 'phone':
      return 'order-phone';
    case 'pickupDate':
      return 'pickup-date';
    case 'zoneId':
      return 'delivery-zone';
    case 'city':
      return 'delivery-city';
    case 'area':
      return 'delivery-area';
    default:
      return 'delivery-address';
  }
}
