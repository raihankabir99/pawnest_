/**
 * Verified business analytics.
 *
 * Revenue uses `isVerifiedPaid` only: recorded paid, not cancelled, and a total
 * that still matches the lines. Unpaid or inconsistent orders are counted as
 * work, never as money.
 */
import { useMemo, useState } from 'react';
import { BarChart3, ClipboardList, Inbox, PackageX, ReceiptText, Star, Wallet } from 'lucide-react';
import { products, productById } from '../../data/products';
import { useInquiries } from '../../lib/inquiries';
import { useOrders } from '../../lib/orders';
import { useReviews } from '../../context/ReviewsContext';
import { useLocale } from '../../context/LocaleContext';
import { formatSAR } from '../../lib/format';
import {
  lowStockProducts,
  operationalSummary,
  popularProducts,
  revenueSummary,
  salesTrend,
} from '../../lib/analyticsRules.mjs';
import { EmptyState, Panel, Pill, StatTile } from './ui';

export default function AnalyticsPanel() {
  const { L } = useLocale();
  const orders = useOrders();
  const inquiries = useInquiries();
  const { reviews } = useReviews();
  const [days, setDays] = useState(14);

  const summary = useMemo(() => revenueSummary(orders), [orders]);
  const trend = useMemo(() => salesTrend(orders, days), [orders, days]);
  const popular = useMemo(() => popularProducts(orders, 5), [orders]);
  const ops = useMemo(() => operationalSummary(orders, inquiries, reviews), [orders, inquiries, reviews]);
  const lowStock = useMemo(() => lowStockProducts(products, 5), []);
  const peak = Math.max(1, ...trend.map((row) => row.revenue));

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label={L({ en: 'Verified revenue', ar: 'الإيرادات المؤكدة' })}
          value={formatSAR(summary.revenue)}
          hint={L({ en: `${summary.paidCount} paid orders only`, ar: `${summary.paidCount} طلب مدفوع فقط` })}
          icon={Wallet}
          tone="emerald"
        />
        <StatTile
          label={L({ en: 'Paid orders', ar: 'الطلبات المدفوعة' })}
          value={summary.paidCount}
          hint={L({ en: `${summary.orderCount} orders in total`, ar: `${summary.orderCount} طلبًا إجمالًا` })}
          icon={ReceiptText}
          tone="gold"
        />
        <StatTile
          label={L({ en: 'Unpaid / unverified', ar: 'غير مدفوع / غير مؤكد' })}
          value={summary.unpaidCount}
          hint={L({ en: 'Excluded from revenue', ar: 'غير محتسبة في الإيرادات' })}
          icon={ClipboardList}
          tone="terracotta"
        />
        <StatTile
          label={L({ en: 'Average paid order', ar: 'متوسط الطلب المدفوع' })}
          value={formatSAR(summary.averagePaid)}
          hint={L({ en: 'Verified paid orders only', ar: 'الطلبات المدفوعة المؤكدة فقط' })}
          icon={BarChart3}
          tone="sand"
        />
      </div>

      <Panel
        title={L({ en: 'Sales trend', ar: 'اتجاه المبيعات' })}
        description={L({
          en: 'Verified paid revenue per day. Zero days are real zeros, not gaps.',
          ar: 'الإيرادات المدفوعة المؤكدة لكل يوم. الأيام الصفرية أصفار حقيقية وليست فجوات.',
        })}
        action={
          <div className="flex items-center gap-1">
            {[7, 14, 30].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setDays(value)}
                className={
                  value === days
                    ? 'rounded-full bg-emerald px-2.5 py-1 text-[10px] font-semibold text-ivory'
                    : 'rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold text-stone'
                }
              >
                {L({ en: `${value}d`, ar: `${value} يوم` })}
              </button>
            ))}
          </div>
        }
      >
        <div className="space-y-1.5 p-4">
          {trend.map((row) => (
            <div key={row.date} className="flex items-center gap-3">
              <span className="w-20 shrink-0 text-[10px] tabular-nums text-stone">{row.date.slice(5)}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-sand">
                <div
                  className="h-full rounded-full bg-emerald"
                  style={{ width: `${Math.round((row.revenue / peak) * 100)}%` }}
                />
              </div>
              <span className="w-24 shrink-0 text-end text-[10.5px] font-semibold tabular-nums text-ink">
                {row.revenue > 0 ? formatSAR(row.revenue) : '—'}
              </span>
              <span className="w-10 shrink-0 text-end text-[10px] tabular-nums text-stone">
                {row.paidOrders}
              </span>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title={L({ en: 'Popular products', ar: 'المنتجات الأكثر طلبًا' })}
          description={L({ en: 'Pieces sold on verified paid orders.', ar: 'القطع المبيعة عبر طلبات مدفوعة مؤكدة.' })}
        >
          {popular.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={BarChart3}
                title={L({ en: 'No paid sales yet', ar: 'لا توجد مبيعات مدفوعة بعد' })}
                body={L({ en: 'A verified paid order fills this list.', ar: 'يمتلئ هذا الجدول عند أول طلب مدفوع مؤكد.' })}
              />
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {popular.map((row) => {
                const product = productById(row.productId);
                return (
                  <li key={row.productId} className="flex items-center justify-between gap-3 px-5 py-3">
                    <span className="min-w-0 truncate text-[11.5px] text-ink">
                      {product ? L(product.name) : row.productId}
                    </span>
                    <Pill tone="emerald">
                      {L({ en: `${row.quantity} sold`, ar: `${row.quantity} مبيع` })}
                    </Pill>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title={L({ en: 'Operational summary', ar: 'ملخص سير العمل' })}
          description={L({ en: 'Work waiting for the team. Not revenue.', ar: 'أعمال تنتظر الفريق، وليست إيرادات.' })}
        >
          <ul className="divide-y divide-hairline">
            {[
              { id: 'pending', label: L({ en: 'Pending orders', ar: 'طلبات قيد الانتظار' }), count: ops.pendingOrders, icon: ClipboardList },
              { id: 'drafts', label: L({ en: 'Unconfirmed WhatsApp drafts', ar: 'مسودات واتساب غير المؤكدة' }), count: ops.unconfirmedDrafts, icon: ReceiptText },
              { id: 'inquiries', label: L({ en: 'New inquiries', ar: 'استفسارات جديدة' }), count: ops.newInquiries, icon: Inbox },
              { id: 'reviews', label: L({ en: 'Reviews waiting', ar: 'تقييمات بانتظار المراجعة' }), count: ops.pendingReviews, icon: Star },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <li key={row.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="flex items-center gap-2 text-[11.5px] text-ink">
                    <Icon className="h-3.5 w-3.5 text-stone" aria-hidden="true" />
                    {row.label}
                  </span>
                  <span className={row.count > 0 ? 'font-bold tabular-nums text-gold-ink' : 'font-bold tabular-nums text-emerald'}>
                    {row.count}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <Panel
        title={L({ en: 'Stock alerts', ar: 'تنبيهات المخزون' })}
        description={L({ en: 'Catalogue stock as recorded. Nothing is invented.', ar: 'مخزون الكتالوج كما هو مسجّل، دون أي تقديرات.' })}
      >
        {lowStock.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={PackageX}
              title={L({ en: 'No stock alerts', ar: 'لا توجد تنبيهات مخزون' })}
              body={L({ en: 'Every product has more than five pieces recorded.', ar: 'كل منتج لديه أكثر من خمس قطع مسجّلة.' })}
            />
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {lowStock.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[11.5px]">
                <span className="min-w-0 truncate">{L(row.name)}</span>
                <Pill tone={row.outOfStock ? 'terracotta' : 'gold'}>
                  {row.outOfStock
                    ? L({ en: 'Out of stock', ar: 'غير متوفر في المخزون' })
                    : L({ en: `${row.stock} left`, ar: `متبقٍ ${row.stock}` })}
                </Pill>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
