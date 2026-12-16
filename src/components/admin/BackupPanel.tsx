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

export default function BackupPanel() {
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
    setStatus('Backup file downloaded. Verify the counts below before you rely on it.');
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
        `Restore finished: ${preview?.adds ?? 0} new records added, ${preview?.duplicates ?? 0} duplicates kept, no existing record deleted. Orders on this device: ${readOrders().length}.`,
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
      setStatus(`Restore stopped: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-5">
      <Panel
        title="Export a backup"
        description="Orders, products, customers, inventory, reviews, inquiries, articles and FAQs in one JSON file."
        action={
          <button type="button" onClick={exportBackup} className="btn-primary px-4 py-2 text-[11px]">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download backup
          </button>
        }
      >
        <div className="grid gap-2 p-4 sm:grid-cols-4">
          {[
            ['Orders', orders.length],
            ['Products', products.length],
            ['Customers', customersFromOrders(orders).length],
            ['Reviews', reviews.length],
            ['Inquiries', inquiries.length],
            ['Articles', snapshot.articles.length],
            ['FAQs', faqs.length],
          ].map(([label, count]) => (
            <div key={String(label)} className="rounded-xl border border-hairline px-3 py-2">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-stone">{label}</p>
              <p className="mt-0.5 text-[15px] font-bold tabular-nums text-emerald">{count}</p>
            </div>
          ))}
        </div>
        <p className="px-4 pb-4 text-[10px] leading-relaxed text-stone">
          Customers and inventory are derived from orders and catalogue stock. Nothing is copied from a database that
          this device cannot read.
        </p>
      </Panel>

      <Panel
        title="Restore from a backup"
        description="Validation and preview run first. Restore is additive and needs explicit confirmation."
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
                This file is not a safe backup
              </p>
              <ul className="mt-1 list-disc ps-4">
                {validation.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}

          {validation?.ok && preview && (
            <div className="space-y-3 rounded-xl border border-emerald/25 bg-emerald-mist/50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Valid backup · {preview.adds} new, {preview.duplicates} duplicates, {preview.conflicts} conflicts
              </p>
              <ul className="grid gap-1 text-[10.5px] text-ink sm:grid-cols-2">
                {Object.entries(preview.collections)
                  .filter(([, row]) => row.adds + row.duplicates + row.conflicts > 0)
                  .map(([name, row]) => (
                    <li key={name}>
                      <strong className="capitalize">{name}</strong>: +{row.adds} · {row.duplicates} duplicate ·{' '}
                      {row.conflicts} conflict
                      {row.conflictKeys.length > 0 ? ` (${row.conflictKeys.slice(0, 3).join(', ')})` : ''}
                    </li>
                  ))}
              </ul>
              <p className="text-[10px] leading-relaxed text-stone">
                Restore adds only missing records. A conflicting record keeps the current data on this device. Nothing is
                deleted, and the database is written only for orders, inquiries, articles and FAQs.
              </p>

              <label className="flex items-start gap-2 text-[10.5px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald"
                />
                I have read the preview and I want to restore these records.
              </label>

              <button
                type="button"
                disabled={!confirmed || restoring}
                onClick={() => void restore()}
                className="btn-primary px-4 py-2 text-[11px] disabled:opacity-50"
              >
                {restoring ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                Restore now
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
            Products are shipped catalogue data and have no table; their restore is export-only. Review restore is
            export-only in this build.
          </p>
        </div>
      </Panel>

      <p className="text-[10px] leading-relaxed text-stone">
        Sample catalogue check: {productById('ahsa-domed-salon-cage')?.name.en ?? 'catalogue unavailable'}.
      </p>
    </div>
  );
}
