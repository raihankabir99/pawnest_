import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardList,
  Inbox,
  MessageSquareText,
  PackageX,
  ReceiptText,
  Star,
  Wallet,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useBotState } from '../../lib/botStore';
import { useInquiries } from '../../lib/inquiries';
import { useOrders } from '../../lib/orders';
import { useReviews } from '../../context/ReviewsContext';
import { products } from '../../data/products';
import { formatDate, formatSAR } from '../../lib/format';
import { paymentStatusOf, totalsAreConsistent } from '../../lib/orderWorkflow.mjs';
import { EmptyState, Panel, Pill, StatTile } from './ui';

const CLOSED_STATUSES = new Set(['delivered', 'cancelled']);

/**
 * Overview of the real desk data only. Revenue counts a paid order whose lines
 * still match its total; an unpaid or inconsistent order never adds money.
 */
export default function Overview({ canSeeEnquiries }: { canSeeEnquiries: boolean }) {
  const { L } = useLocale();
  const orders = useOrders();
  const inquiries = useInquiries();
  const { reviews } = useReviews();
  const bot = useBotState();

  const paidOrders = orders.filter(
    (order) =>
      paymentStatusOf(order) === 'paid' &&
      totalsAreConsistent(order) &&
      order.status !== 'cancelled',
  );
  const paidTotal = paidOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0);

  const openOrders = orders.filter((order) => !CLOSED_STATUSES.has(order.status));
  const newInquiries = inquiries.filter((inquiry) => inquiry.status === 'new');
  const pendingReviews = reviews.filter((review) => review.status === 'pending');
  const unanswered = bot.misses;

  const lowStock = products.filter((product) => product.stock > 0 && product.stock <= 5);
  const outOfStock = products.filter((product) => product.stock <= 0);

  const recentOrders = [...orders]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 5);

  const tasks: Array<{ id: string; label: string; count: number; to: string }> = [
    ...(canSeeEnquiries
      ? [
          {
            id: 'inquiries',
            label: L({ en: 'New inquiries to answer', ar: 'استفسارات جديدة تحتاج ردًا' }),
            count: newInquiries.length,
            to: '/admin/desk',
          },
        ]
      : []),
    {
      id: 'orders',
      label: L({ en: 'Open orders to fulfil', ar: 'طلبات مفتوحة للتنفيذ' }),
      count: openOrders.length,
      to: '/admin/desk',
    },
    {
      id: 'reviews',
      label: L({ en: 'Reviews waiting for moderation', ar: 'تقييمات تنتظر المراجعة' }),
      count: pendingReviews.length,
      to: '/admin/moderation',
    },
    {
      id: 'misses',
      label: L({ en: 'Questions Aseel could not answer', ar: 'أسئلة لم يجب عنها أصيل' }),
      count: unanswered.length,
      to: '/admin/bots?tab=aseel',
    },
    {
      id: 'stock',
      label: L({ en: 'Products low or out of stock', ar: 'منتجات قاربت على النفاد أو نَفَدت' }),
      count: lowStock.length + outOfStock.length,
      to: '/admin/products',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile
          label={L({ en: 'Verified revenue', ar: 'الإيراد المؤكَّد' })}
          value={formatSAR(paidTotal)}
          hint={L({
            en: `${paidOrders.length} paid orders only`,
            ar: `${paidOrders.length} طلبًا مدفوعًا فقط`,
          })}
          icon={Wallet}
          tone="emerald"
        />
        <StatTile
          label={L({ en: 'Open orders', ar: 'طلبات مفتوحة' })}
          value={openOrders.length}
          hint={L({ en: `${orders.length} in total`, ar: `${orders.length} إجمالًا` })}
          icon={ClipboardList}
          tone="gold"
        />
        {canSeeEnquiries && (
          <StatTile
            label={L({ en: 'New inquiries', ar: 'استفسارات جديدة' })}
            value={newInquiries.length}
            hint={L({ en: `${inquiries.length} in total`, ar: `${inquiries.length} إجمالًا` })}
            icon={Inbox}
            tone="sand"
          />
        )}
        <StatTile
          label={L({ en: 'Pending reviews', ar: 'تقييمات معلّقة' })}
          value={pendingReviews.length}
          hint={L({ en: `${reviews.length} saved`, ar: `${reviews.length} محفوظة` })}
          icon={Star}
          tone="gold"
        />
        <StatTile
          label={L({ en: 'Unanswered questions', ar: 'أسئلة بلا إجابة' })}
          value={unanswered.length}
          hint={L({ en: 'From Aseel chats', ar: 'من محادثات أصيل' })}
          icon={MessageSquareText}
          tone="terracotta"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel
          title={L({ en: 'Recent orders', ar: 'أحدث الطلبات' })}
          description={L({
            en: 'The newest WhatsApp drafts and confirmed orders.',
            ar: 'أحدث مسودات واتساب والطلبات المؤكدة.',
          })}
          action={
            <Link
              to="/admin/desk"
              className="text-[10.5px] font-semibold text-emerald underline underline-offset-4"
            >
              {L({ en: 'Open order desk', ar: 'فتح مكتب الطلبات' })}
            </Link>
          }
        >
          {recentOrders.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={ReceiptText}
                title={L({ en: 'No orders yet', ar: 'لا طلبات بعد' })}
                body={L({
                  en: 'An order appears here when a bag is handed to WhatsApp.',
                  ar: 'يظهر الطلب هنا عندما تُسلَّم الحقيبة إلى واتساب.',
                })}
              />
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {recentOrders.map((order) => {
                const paid = paymentStatusOf(order) === 'paid';
                return (
                  <li
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[11.5px] font-bold text-emerald" dir="ltr">
                        {order.reference}
                      </p>
                      <p className="mt-0.5 truncate text-[10.5px] text-stone">
                        {order.customer.fullName || L({ en: 'Unnamed', ar: 'بلا اسم' })} ·{' '}
                        {formatDate(order.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone={paid ? 'emerald' : 'gold'}>
                        {paid
                          ? L({ en: 'Paid', ar: 'مدفوع' })
                          : L({ en: 'Unpaid', ar: 'غير مدفوع' })}
                      </Pill>
                      <span className="text-[11.5px] font-bold tabular-nums text-ink">
                        {formatSAR(order.total)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title={L({ en: 'Pending tasks', ar: 'مهام معلّقة' })}
          description={L({ en: 'Work that is waiting for the team.', ar: 'عمل ينتظر الفريق.' })}
        >
          <ul className="divide-y divide-hairline">
            {tasks.map((task) => (
              <li key={task.id}>
                <Link
                  to={task.to}
                  className="flex items-center justify-between gap-3 px-5 py-3 text-[11.5px] text-ink transition hover:bg-ivory"
                >
                  <span className="min-w-0">{task.label}</span>
                  <span
                    className={
                      task.count > 0
                        ? 'shrink-0 rounded-full bg-gold/20 px-2 py-0.5 text-[10px] font-bold tabular-nums text-gold-ink'
                        : 'shrink-0 rounded-full bg-emerald-mist px-2 py-0.5 text-[10px] font-bold tabular-nums text-emerald'
                    }
                  >
                    {task.count}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel
        title={L({ en: 'Inventory alerts', ar: 'تنبيهات المخزون' })}
        description={L({
          en: 'Catalogue stock as recorded on this device. Nothing is invented.',
          ar: 'مخزون الكتالوج كما هو مسجّل على هذا الجهاز. لا أرقام مُختلقة.',
        })}
      >
        {lowStock.length === 0 && outOfStock.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={PackageX}
              title={L({ en: 'No stock alerts', ar: 'لا تنبيهات مخزون' })}
              body={L({
                en: 'Every product has more than five pieces recorded.',
                ar: 'كل منتج لديه أكثر من خمس قطع مسجّلة.',
              })}
            />
          </div>
        ) : (
          <ul className="divide-y divide-hairline">
            {outOfStock.map((product) => (
              <li
                key={product.id}
                className="flex items-center justify-between gap-3 px-5 py-3 text-[11.5px]"
              >
                <span className="min-w-0 truncate">{L(product.name)}</span>
                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-terracotta">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  {L({ en: 'Out of stock', ar: 'نَفَد المخزون' })}
                </span>
              </li>
            ))}
            {lowStock.slice(0, 5).map((product) => (
              <li
                key={product.id}
                className="flex items-center justify-between gap-3 px-5 py-3 text-[11.5px]"
              >
                <span className="min-w-0 truncate">{L(product.name)}</span>
                <span className="shrink-0 font-semibold text-gold-ink">
                  {product.stock} {L({ en: 'left', ar: 'متبقية' })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
