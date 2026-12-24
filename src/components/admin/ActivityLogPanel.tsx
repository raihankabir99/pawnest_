/**
 * Owner-only audit trail. Entries are append-only; the panel only reads them.
 */
import { useEffect, useState } from 'react';
import { Activity, Loader2, RefreshCw } from 'lucide-react';
import { formatDate } from '../../lib/format';
import { pullActivity, useActivity } from '../../lib/activityLog';
import { useLocale } from '../../context/LocaleContext';
import { EmptyState, Panel } from './ui';

export default function ActivityLogPanel() {
  const { L } = useLocale();
  const entries = useActivity();
  const [query, setQuery] = useState('');
  const [pulling, setPulling] = useState(false);
  const [status, setStatus] = useState('');

  const refresh = async () => {
    setPulling(true);
    const remote = await pullActivity();
    setPulling(false);
    setStatus(
      remote === null
        ? L({
            en: 'Shared audit rows were not read (signed out or the table is not applied). Showing this device.',
            ar: 'لم تُقرأ سجلات التدقيق المشتركة (الحساب غير مسجّل أو الجدول غير مطبَّق). تُعرض بيانات هذا الجهاز.',
          })
        : L({
            en: `${remote.length} shared entries read.`,
            ar: `تمت قراءة ${remote.length} سجلًا مشتركًا.`,
          }),
    );
  };

  useEffect(() => {
    void refresh();
  }, []);

  const needle = query.trim().toLowerCase();
  const visible = entries.filter((entry) =>
    !needle
      ? true
      : [entry.action, entry.actorLabel, entry.targetType, entry.targetId, entry.detail]
          .join(' ')
          .toLowerCase()
          .includes(needle),
  );

  return (
    <Panel
      title={L({ en: 'Activity log', ar: 'سجل النشاط' })}
      description={L({
        en: 'Who changed what, and when. Entries cannot be edited or deleted here.',
        ar: 'من غيّر ماذا ومتى. لا يمكن تعديل السجلات أو حذفها من هنا.',
      })}
      action={
        <button type="button" onClick={() => void refresh()} disabled={pulling} className="btn-outline px-3 py-1.5 text-[10.5px]">
          {pulling ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3 w-3" aria-hidden="true" />}
          {L({ en: 'Refresh', ar: 'تحديث' })}
        </button>
      }
    >
      <div className="space-y-3 p-4">
        {status && (
          <p role="status" className="rounded-lg bg-sand/60 px-3 py-2 text-[10.5px] text-stone">
            {status}
          </p>
        )}
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={L({ en: 'Filter by action, actor or target', ar: 'تصفية حسب الإجراء أو المنفّذ أو العنصر' })}
          aria-label={L({ en: 'Filter activity', ar: 'تصفية سجل النشاط' })}
          className="input-field h-9 max-w-sm py-1.5 text-[11.5px]"
        />

        {visible.length === 0 ? (
          <EmptyState
            icon={Activity}
            title={L({ en: 'No activity recorded', ar: 'لا يوجد نشاط مسجّل' })}
            body={L({
              en: 'Order, payment, content and settings changes appear here as they happen.',
              ar: 'تظهر هنا تغييرات الطلبات والمدفوعات والمحتوى والإعدادات فور حدوثها.',
            })}
          />
        ) : (
          <ul className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline">
            {visible.slice(0, 200).map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-semibold text-ink">
                    {entry.action}
                    {entry.targetId ? ` · ${entry.targetId}` : ''}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-stone">
                    {entry.actorLabel || L({ en: 'desk', ar: 'المكتب' })}
                    {entry.detail ? ` · ${entry.detail}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-[10px] tabular-nums text-stone">{formatDate(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
