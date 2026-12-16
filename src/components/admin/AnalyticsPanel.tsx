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
          label="Verified revenue"
          value={formatSAR(summary.revenue)}
          hint={`${summary.paidCount} paid orders only`}
          icon={Wallet}
          tone="emerald"
        />
        <StatTile
          label="Paid orders"
          value={summary.paidCount}
          hint={`${summary.orderCount} orders in total`}
          icon={ReceiptText}
          tone="gold"
        />
        <StatTile
          label="Unpaid / unverified"
          value={summary.unpaidCount}
          hint="Excluded from revenue"
          icon={ClipboardList}
          tone="terracotta"
        />
        <StatTile
          label="Average paid order"
          value={formatSAR(summary.averagePaid)}
          hint="Verified paid orders only"
          icon={BarChart3}
          tone="sand"
        />
      </div>

      <Panel
        title="Sales trend"
        description="Verified paid revenue per day. Zero days are real zeros, not gaps."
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
                {value}d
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
        <Panel title="Popular products" description="Pieces sold on verified paid orders.">
          {popular.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={BarChart3} title="No paid sales yet" body="A verified paid order fills this list." />
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {popular.map((row) => {
                const product = productById(row.productId);
                return (
                  <li key={row.productId} className="flex items-center justify-between gap-3 px-5 py-3">
                    <span className="min-w-0 truncate text-[11.5px] text-ink">
                      {product?.name.en ?? row.productId}
                    </span>
                    <Pill tone="emerald">{row.quantity} sold</Pill>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Operational summary" description="Work waiting for the team. Not revenue.">
          <ul className="divide-y divide-hairline">
            {[
              { id: 'pending', label: 'Pending orders', count: ops.pendingOrders, icon: ClipboardList },
              { id: 'drafts', label: 'Unconfirmed WhatsApp drafts', count: ops.unconfirmedDrafts, icon: ReceiptText },
              { id: 'inquiries', label: 'New inquiries', count: ops.newInquiries, icon: Inbox },
              { id: 'reviews', label: 'Reviews waiting', count: ops.pendingReviews, icon: Star },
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

      <Panel title="Stock alerts" description="Catalogue stock as recorded. Nothing is invented.">
        {lowStock.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={PackageX} title="No stock alerts" body="Every product has more than five pieces recorded." />
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {lowStock.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[11.5px]">
                <span className="min-w-0 truncate">{row.name.en}</span>
                <Pill tone={row.outOfStock ? 'terracotta' : 'gold'}>
                  {row.outOfStock ? 'Out of stock' : `${row.stock} left`}
                </Pill>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
