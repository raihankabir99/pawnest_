import { Link } from 'react-router-dom';
import { ArrowUpRight, ShoppingBag, Trash2, X } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useStore } from '../../context/StoreContext';
import { formatSAR } from '../../lib/format';
import { useDismiss } from '../../lib/useDismiss';
import { productById } from '../../data/products';
import QuantityStepper from '../ui/QuantityStepper';

const FREE_DELIVERY_AL_AHSA = 500;

export default function CartDrawer() {
  const { cartOpen, closeCart, cart, cartSubtotal, setQuantity, removeFromCart, notify } = useStore();
  const { t, L, lang } = useLocale();
  useDismiss(cartOpen, closeCart);

  if (!cartOpen) return null;

  const remaining = Math.max(0, FREE_DELIVERY_AL_AHSA - cartSubtotal);
  const progress = Math.min(100, Math.round((cartSubtotal / FREE_DELIVERY_AL_AHSA) * 100));

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={closeCart}
        className="absolute inset-0 h-full w-full cursor-default bg-ink/45 backdrop-blur-sm"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t('common.cart')}
        className="drawer-panel absolute inset-y-0 end-0 flex w-full max-w-[430px] flex-col bg-ivory shadow-drawer"
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-[18px] w-[18px] text-emerald" aria-hidden="true" />
            <h2 className="text-[15px] font-bold text-ink">{t('common.cart')}</h2>
            <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold text-stone">
              {t('cartPage.itemsInBag').replace('{count}', String(cart.length))}
            </span>
          </div>
          <button type="button" onClick={closeCart} className="btn-icon" aria-label={t('common.close')}>
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>

        {cart.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-hairline bg-white">
              <ShoppingBag className="h-6 w-6 text-gold" aria-hidden="true" />
            </div>
            <h3 className="text-[15px] font-bold text-ink">{t('cartPage.empty')}</h3>
            <p className="text-[12.5px] leading-relaxed text-stone">{t('cartPage.emptyDesc')}</p>
            <Link to="/shop" onClick={closeCart} className="btn-primary mt-2">
              {t('common.continueShopping')}
            </Link>
          </div>
        ) : (
          <>
            <div className="border-b border-hairline bg-white px-5 py-3">
              <p className="text-[11px] text-stone">
                {remaining > 0
                  ? t('cartPage.freeDeliveryRemaining', { amount: formatSAR(remaining) })
                  : t('cartPage.freeDelivery')}
              </p>
              <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-sand">
                <div
                  className="h-full rounded-full bg-gold transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <ul className="flex-1 divide-y divide-hairline overflow-y-auto px-5">
              {cart.map((line) => {
                const product = productById(line.productId);
                if (!product) return null;
                return (
                  <li key={line.productId} className="flex gap-3.5 py-4">
                    <Link to={`/product/${product.id}`} onClick={closeCart} className="shrink-0">
                      <img
                        src={product.images[0]}
                        alt={L(product.name)}
                        loading="lazy"
                        className="h-[86px] w-[70px] rounded-xl border border-hairline object-cover"
                      />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/product/${product.id}`}
                          onClick={closeCart}
                          className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-ink hover:text-emerald"
                        >
                          {L(product.name)}
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            removeFromCart(product.id);
                            notify(t('toast.removedFromCart'));
                          }}
                          className="shrink-0 text-stone transition hover:text-terracotta"
                          aria-label={`${t('common.remove')} ${L(product.name)}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-[10.5px] uppercase tracking-wider text-stone">{product.brand}</p>
                      <div className="mt-auto flex items-center justify-between pt-2">
                        <QuantityStepper
                          size="sm"
                          value={line.quantity}
                          onChange={(next) => setQuantity(product.id, next)}
                        />
                        <span className="text-[12.5px] font-bold tabular-nums text-emerald">
                          {formatSAR(product.price * line.quantity)}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="border-t border-hairline bg-white px-5 py-4">
              <div className="flex items-center justify-between text-[13px]">
                <span className="text-stone">{t('common.subtotal')}</span>
                <span className="text-[15px] font-bold tabular-nums text-ink">
                  {formatSAR(cartSubtotal)}
                </span>
              </div>
              <p className="mt-1 text-[10.5px] text-stone">{t('cartPage.deliveryNote')}</p>
              <div className="mt-3 grid gap-2">
                <Link to="/cart" onClick={closeCart} className="btn-primary w-full">
                  {t('common.checkout')}
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <button type="button" onClick={closeCart} className="btn-outline w-full">
                  {t('common.continueShopping')}
                </button>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
