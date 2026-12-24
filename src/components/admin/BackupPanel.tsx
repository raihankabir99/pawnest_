/**
 * Backup & export with a safe restore.
 *
 * Export writes one JSON file with a version and per-collection counts.
 * Restore validates first, then previews adds/duplicates/conflicts, and only
 * runs after an explicit checkbox confirmation. The default merge is additive:
 * no current row is deleted or overwritten.
 */
import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, DatabaseBackup, Download, Loader2, Upload } from 'lucide-react';
import { products, productById } from '../../data/products';
import { useOrders, mergeCloudOrders, readOrders } from '../../lib/orders';
import { useInquiries, mergeCloudInquiries } from '../../lib/inquiries';
import { useReviews } from '../../context/ReviewsContext';
import { useLocale } from '../../context/LocaleContext';
import { articles as seedArticles } from '../../data/articles';
import { readCmsArticles, saveCmsArticle, readFaqs, saveFaqs } from '../../lib/contentCms';
import { readStoreSettings } from '../../lib/storeSettings';
import { downloadFile } from '../../lib/export';
import { recordActivity } from '../../lib/activityLog';
import {
  buildBackup,
  customersFromOrders,
  inventoryFromProducts,
  mergeRestore,
  previewRestore,
  validateBackup,
  type BackupDocument,
  type RestorePreview,
  type ValidationResult,
} from '../../lib/backupRules.mjs';
import type { StoredOrder, Inquiry } from '../../types';
import type { FaqItem } from '../../types/system';
import { Panel } from './ui';
import { localizeError } from './adminMessages';

const COLLECTION_LABELS: Record<string, { en: string; ar: string }> = {
  orders: { en: 'orders', ar: 'الطلبات' },
  products: { en: 'products', ar: 'المنتجات' },
  customers: { en: 'customers', ar: 'العملاء' },
  inventory: { en: 'inventory', ar: 'المخزون' },
  reviews: { en: 'reviews', ar: 'التقييمات' },
  inquiries: { en: 'inquiries', ar: 'الاستفسارات' },
  articles: { en: 'articles', ar: 'المقالات' },
  faqs: { en: 'faqs', ar: 'الأسئلة الشائعة' },
};

export default function BackupPanel() {
  const { L } = useLocale();
  const orders = useOrders();
  const inquiries = useInquiries();
  const { reviews } = useReviews();
  const fileInput = useRef<HTMLInputElement>(null);

  const [parsed, setParsed] = useState<BackupDocument | null>(null);
  const [fileName, setFileName] = useState('');
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [status, setStatus] = useState('');

  const cms = readCmsArticles();
  const faqs = readFaqs();
  const settings = readStoreSettings();

  const snapshot = useMemo(
    () => ({
      orders,
      products,
      customers: customersFromOrders(orders),
      inventory: inventoryFromProducts(products),
      reviews,
      inquiries,
      articles: [...seedArticles, ...cms],
      faqs,
    }),
    [orders, reviews, inquiries, cms, faqs],
  );

  const exportBackup = () => {
    const backup = buildBackup(snapshot);
    downloadFile(
      `pawnest-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ ...backup, settings }, null, 2),
      'application/json',
    );
    setStatus(
      L({
        en: 'Backup file downloaded. Verify the counts below before you rely on it.',
        ar: 'تم تنزيل ملف النسخة الاحتياطية. تحقّق من الأعداد أدناه قبل الاعتماد عليه.',
      }),
    );
    void recordActivity({
      action: 'backup.export',
      targetType: 'backup',
      detail: `${orders.length} orders · ${inquiries.length} inquiries`,
    });
  };

  const readFile = async (file: File | undefined) => {
    setStatus('');
    setValidation(null);
    setPreview(null);
    setParsed(null);
    setConfirmed(false);
    if (!file) return;
    setFileName(file.name);
    try {
      const text = await file.text();
      const json = JSON.parse(text) as unknown;
      const result = validateBackup(json);
      setValidation(result);
      if (!result.ok) return;
      setParsed(json as BackupDocument);
      setPreview(previewRestore(json as BackupDocument, snapshot));
    } catch {
      setValidation({ ok: false, errors: ['The file is not valid JSON'], warnings: [], counts: {} });
    }
  };

  const restore = async () => {
    if (!parsed || !validation?.ok || !confirmed) return;
    setRestoring(true);
    setStatus('');
    try {
      const merged = mergeRestore(parsed, snapshot, 'skip');
      const mergedOrders = merged.orders as StoredOrder[];
      const mergedInquiries = merged.inquiries as Inquiry[];
      const mergedArticles = (merged.articles as typeof seedArticles).filter(
        (article) => article.status !== undefined,
      );

      mergeCloudOrders(mergedOrders);
      mergeCloudInquiries(mergedInquiries);
      for (const article of mergedArticles) await saveCmsArticle(article);
      const restoredFaqs = merged.faqs as FaqItem[];
      if (restoredFaqs.length > 0) await saveFaqs(restoredFaqs);

      setStatus(
        L({
          en: `Restore finished: ${preview?.adds ?? 0} new records added, ${preview?.duplicates ?? 0} duplicates kept, no existing record deleted. Orders on this device: ${readOrders().length}.`,
          ar: `اكتملت الاستعادة: أُضيف ${preview?.adds ?? 0} سجلًا جديدًا، وبقيت ${preview?.duplicates ?? 0} نسخة مكررة، ولم يُحذف أي سجل قائم. الطلبات على هذا الجهاز: ${readOrders().length}.`,
        }),
      );
      void recordActivity({
        action: 'backup.restore',
        targetType: 'backup',
        detail: `${preview?.adds ?? 0} added · ${preview?.conflicts ?? 0} conflicts kept local`,
      });
      setParsed(null);
      setPreview(null);
      setConfirmed(false);
      if (fileInput.current) fileInput.current.value = '';
    } catch (error) {
      const detail = error instanceof Error ? error.message : undefined;
      setStatus(
        L({
          en: `Restore stopped: ${detail ?? 'unknown error'}`,
          ar: `توقفت الاستعادة: ${localizeError(detail, { en: 'unknown error', ar: 'خطأ غير معروف' }, L)}`,
        }),
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-5">
      <Panel
        title={L({ en: 'Export a backup', ar: 'تصدير نسخة احتياطية' })}
        description={L({
          en: 'Orders, products, customers, inventory, reviews, inquiries, articles and FAQs in one JSON file.',
          ar: 'الطلبات والمنتجات والعملاء والمخزون والتقييمات والاستفسارات والمقالات والأسئلة الشائعة في ملف JSON واحد.',
        })}
        action={
          <button type="button" onClick={exportBackup} className="btn-primary px-4 py-2 text-[11px]">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {L({ en: 'Download backup', ar: 'تنزيل النسخة الاحتياطية' })}
          </button>
        }
      >
        <div className="grid gap-2 p-4 sm:grid-cols-4">
          {[
            [L({ en: 'Orders', ar: 'الطلبات' }), orders.length],
            [L({ en: 'Products', ar: 'المنتجات' }), products.length],
            [L({ en: 'Customers', ar: 'العملاء' }), customersFromOrders(orders).length],
            [L({ en: 'Reviews', ar: 'التقييمات' }), reviews.length],
            [L({ en: 'Inquiries', ar: 'الاستفسارات' }), inquiries.length],
            [L({ en: 'Articles', ar: 'المقالات' }), snapshot.articles.length],
            [L({ en: 'FAQs', ar: 'الأسئلة الشائعة' }), faqs.length],
          ].map(([label, count]) => (
            <div key={String(label)} className="rounded-xl border border-hairline px-3 py-2">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-stone">{label}</p>
              <p className="mt-0.5 text-[15px] font-bold tabular-nums text-emerald">{count}</p>
            </div>
          ))}
        </div>
        <p className="px-4 pb-4 text-[10px] leading-relaxed text-stone">
          {L({
            en: 'Customers and inventory are derived from orders and catalogue stock. Nothing is copied from a database that this device cannot read.',
            ar: 'يُستخرج العملاء والمخزون من الطلبات ومخزون الكتالوج. ولا يُنسخ شيء من قاعدة بيانات لا يستطيع هذا الجهاز قراءتها.',
          })}
        </p>
      </Panel>

      <Panel
        title={L({ en: 'Restore from a backup', ar: 'الاستعادة من نسخة احتياطية' })}
        description={L({
          en: 'Validation and preview run first. Restore is additive and needs explicit confirmation.',
          ar: 'يعمل التحقق والمعاينة أولًا. الاستعادة إضافية وتحتاج إلى تأكيد صريح.',
        })}
      >
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              onChange={(event) => void readFile(event.target.files?.[0])}
              className="block w-full max-w-sm text-[11px] text-stone file:me-3 file:rounded-full file:border file:border-hairline file:bg-white file:px-3 file:py-1.5 file:text-[10.5px] file:font-semibold file:text-ink"
            />
            {fileName && <span className="text-[10.5px] text-stone">{fileName}</span>}
          </div>

          {validation && !validation.ok && (
            <div role="alert" className="rounded-xl border border-terracotta/30 bg-terracotta/5 p-3 text-[10.5px] text-terracotta">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {L({ en: 'This file is not a safe backup', ar: 'هذا الملف ليس نسخة احتياطية آمنة' })}
              </p>
              <ul className="mt-1 list-disc ps-4">
                {validation.errors.map((error) => (
                  <li key={error}>
                    {localizeError(error, { en: 'This backup cannot be restored.', ar: 'لا يمكن استعادة هذه النسخة الاحتياطية.' }, L)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {validation?.ok && preview && (
            <div className="space-y-3 rounded-xl border border-emerald/25 bg-emerald-mist/50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {L({
                  en: `Valid backup · ${preview.adds} new, ${preview.duplicates} duplicates, ${preview.conflicts} conflicts`,
                  ar: `نسخة صالحة · ${preview.adds} جديد، ${preview.duplicates} مكرر، ${preview.conflicts} تعارض`,
                })}
              </p>
              <ul className="grid gap-1 text-[10.5px] text-ink sm:grid-cols-2">
                {Object.entries(preview.collections)
                  .filter(([, row]) => row.adds + row.duplicates + row.conflicts > 0)
                  .map(([name, row]) => (
                    <li key={name}>
                      <strong>{L(COLLECTION_LABELS[name] ?? { en: name, ar: name })}</strong>: +{row.adds} ·{' '}
                      {L({ en: `${row.duplicates} duplicate`, ar: `${row.duplicates} مكرر` })} ·{' '}
                      {L({ en: `${row.conflicts} conflict`, ar: `${row.conflicts} تعارض` })}
                      {row.conflictKeys.length > 0 ? ` (${row.conflictKeys.slice(0, 3).join(', ')})` : ''}
                    </li>
                  ))}
              </ul>
              <p className="text-[10px] leading-relaxed text-stone">
                {L({
                  en: 'Restore adds only missing records. A conflicting record keeps the current data on this device. Nothing is deleted, and the database is written only for orders, inquiries, articles and FAQs.',
                  ar: 'تضيف الاستعادة السجلات الناقصة فقط. ويحتفظ السجل المتعارض بالبيانات الحالية على هذا الجهاز. لا يُحذف شيء، ولا تُكتب في قاعدة البيانات إلا الطلبات والاستفسارات والمقالات والأسئلة الشائعة.',
                })}
              </p>

              <label className="flex items-start gap-2 text-[10.5px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                />
                {L({
                  en: 'I have read the preview and I want to restore these records.',
                  ar: 'قرأت المعاينة وأريد استعادة هذه السجلات.',
                })}
              </label>

              <button
                type="button"
                disabled={!confirmed || restoring}
                onClick={() => void restore()}
                className="btn-primary px-4 py-2 text-[11px] disabled:opacity-50"
              >
                {restoring ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                {L({ en: 'Restore now', ar: 'استعادة الآن' })}
              </button>
            </div>
          )}

          {status && (
            <p role="status" className="rounded-xl border border-gold/30 bg-sand/60 px-3 py-2 text-[10.5px] leading-relaxed text-ink">
              {status}
            </p>
          )}

          <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-stone">
            <DatabaseBackup className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {L({
              en: 'Products are shipped catalogue data and have no table; their restore is export-only. Review restore is export-only in this build.',
              ar: 'المنتجات بيانات كتالوج مرفقة مع الموقع وليس لها جدول، لذا فإن استعادتها للتصدير فقط. واستعادة التقييمات للتصدير فقط في هذه النسخة.',
            })}
          </p>
        </div>
      </Panel>

      <p className="text-[10px] leading-relaxed text-stone">
        {L({
          en: `Sample catalogue check: ${productById('ahsa-domed-salon-cage')?.name.en ?? 'catalogue unavailable'}.`,
          ar: `فحص عيّنة من الكتالوج: ${productById('ahsa-domed-salon-cage') ? L(productById('ahsa-domed-salon-cage')!.name) : 'الكتالوج غير متاح'}.`,
        })}
      </p>
    </div>
  );
}
