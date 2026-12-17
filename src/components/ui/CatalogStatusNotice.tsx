import { AlertCircle } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useCatalog, type CatalogFallbackReason } from '../../lib/catalog';

const MESSAGES: Record<Exclude<CatalogFallbackReason, null>, { en: string; ar: string }> = {
  not_configured: {
    en: 'The live catalogue is not configured. The storefront is showing the local fallback catalogue.',
    ar: 'الكتالوج المباشر غير مهيأ. يعرض المتجر الكتالوج المحلي الاحتياطي.',
  },
  empty: {
    en: 'No products are published in the live catalogue yet. The storefront is showing the local fallback catalogue.',
    ar: 'لا توجد منتجات منشورة في الكتالوج المباشر بعد. يعرض المتجر الكتالوج المحلي الاحتياطي.',
  },
  mapping: {
    en: 'Published products need an active category and at least one image before they can appear. The storefront is showing the local fallback catalogue.',
    ar: 'تحتاج المنتجات المنشورة إلى فئة نشطة وصورة واحدة على الأقل لتظهر. يعرض المتجر الكتالوج المحلي الاحتياطي.',
  },
  error: {
    en: 'The live catalogue could not be loaded. The storefront is showing the local fallback catalogue.',
    ar: 'تعذر تحميل الكتالوج المباشر. يعرض المتجر الكتالوج المحلي الاحتياطي.',
  },
};

/**
 * Makes a static catalogue fallback visible instead of silently presenting
 * shipped products as live data when Supabase is empty, unconfigured or down.
 */
export default function CatalogStatusNotice() {
  const { L, lang } = useLocale();
  const { error, fallbackReason } = useCatalog();
  if (!fallbackReason || !error) return null;

  const localizedError =
    lang === 'ar'
      ? error === 'No active products are published in Supabase.'
        ? 'لا توجد منتجات نشطة منشورة في Supabase.'
        : error
      : error;

  return (
    <div role="status" className="border-b border-gold/35 bg-gold/15 text-emerald-deep">
      <div className="container-page flex items-start gap-2 py-2 text-[10.5px] leading-relaxed">
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
        <p>
          <span className="font-semibold">{L(MESSAGES[fallbackReason])}</span>{' '}
          <span className="text-emerald-deep/75">{localizedError}</span>
        </p>
      </div>
    </div>
  );
}
