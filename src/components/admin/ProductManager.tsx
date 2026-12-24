/**
 * Owner Product Manager.
 *
 * Products, categories, images, variants and stock. All writes use the signed-in
 * Admin session and the existing RLS/Storage/inventory functions. The storefront
 * is refreshed after each successful change.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Boxes,
  Eye,
  EyeOff,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { refreshCatalog, useCatalog } from '../../lib/catalog';
import {
  addSizeVariant,
  adjustStock,
  deleteCategory,
  deleteProduct,
  deleteProductImage,
  deleteVariant,
  fetchAdminCatalog,
  itemTypeForAdmin,
  replaceProductImage,
  reorderProductImages,
  saveCategory,
  saveProduct,
  setCategoryArchived,
  setGalleryVisibility,
  setPrimaryImage,
  setProductStatus,
  setVariantActive,
  suggestedProductId,
  updateProductImageMeta,
  uploadProductImage,
  type AdminCatalogSnapshot,
  type AdminCategoryRow,
  type AdminImageRow,
  type AdminProductRow,
  type LivePetInput,
  type ProductInput,
} from '../../lib/productAdmin';
import { sortImageRows } from '../../lib/catalogRules.mjs';
import {
  BIRD_FAMILIES,
  BIRD_SIZES,
  BIRD_TEMPERAMENTS,
  BIRD_TIERS,
  BIRD_VOCALS,
  ITEM_TYPES,
  LIVE_AVAILABILITY,
  itemTypeFromRow,
  normaliseItemType,
  normaliseLiveProfile,
} from '../../lib/liveCatalogue.mjs';
import { familyLabels, temperamentLabels, vocalLabels, birdSizeLabels } from '../../data/birds';
import type { BirdSize, CatalogueItemType } from '../../types';
import { localizeCause, localizeError } from './adminMessages';

const field = 'input-field !py-1.5 text-[11.5px]';
const area = 'input-field min-h-[64px] !py-1.5 text-[11.5px]';
const smallBtn = 'inline-flex min-h-[30px] items-center justify-center gap-1 rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold';

const MOVEMENT_LABELS: Record<string, string> = {
  adjustment: 'تسوية',
  sale: 'بيع',
  order: 'طلب',
  return: 'مرتجع',
  restock: 'إعادة تعبئة',
};

const ITEM_TYPE_LABELS: Record<CatalogueItemType, { en: string; ar: string }> = {
  product: { en: 'Product / Accessory / Food', ar: 'منتج / إكسسوار / غذاء' },
  bird: { en: 'Bird', ar: 'طائر' },
  tortoise: { en: 'Tortoise', ar: 'سلحفاة' },
  'aquarium-fish': { en: 'Aquarium Fish', ar: 'أسماك الزينة' },
  'other-live-pet': { en: 'Other Live Pet', ar: 'حيوان أليف آخر' },
};

const AVAILABILITY_LABELS: Record<string, { en: string; ar: string }> = {
  available: { en: 'Available', ar: 'متاح' },
  inquiry: { en: 'Available for inquiry', ar: 'متاح للاستفسار' },
  'on-hold': { en: 'On hold', ar: 'محجوز مؤقتًا' },
  'sold-out': { en: 'Sold out', ar: 'غير متوفر' },
};

function emptyLive(): LivePetInput {
  return {
    species: '',
    family: '',
    latinName: '',
    ageLabel: '',
    size: 'medium',
    sizeText: '',
    availability: 'inquiry',
    vocal: 'moderate',
    temperament: 'gentle',
    lifespan: '',
    origin: '',
    temperamentNote: '',
    diet: '',
    care: '',
    health: '',
    minHabitat: '',
    tier: 'mid',
    noiseLevel: '3',
    talkLevel: '3',
    traits: '',
  };
}

function liveFormFromRow(row: AdminProductRow): LivePetInput {
  const metadata = row.metadata && typeof row.metadata === 'object' ? (row.metadata as Record<string, unknown>) : {};
  const profile = normaliseLiveProfile(metadata.live);
  return {
    species: profile.species ?? '',
    family: profile.family ?? '',
    latinName: profile.latinName ?? '',
    ageLabel: profile.ageLabel ?? '',
    size: profile.size ?? 'medium',
    sizeText: profile.sizeText ?? '',
    availability: profile.availability || 'inquiry',
    vocal: profile.vocal ?? 'moderate',
    temperament: profile.temperament ?? 'gentle',
    lifespan: profile.lifespan ?? '',
    origin: profile.origin ?? '',
    temperamentNote: profile.temperamentNote ?? '',
    diet: profile.diet ?? '',
    care: profile.care ?? '',
    health: profile.health ?? '',
    minHabitat: profile.minHabitat ?? '',
    tier: profile.tier ?? 'mid',
    noiseLevel: profile.noiseLevel == null ? '3' : String(profile.noiseLevel),
    talkLevel: profile.talkLevel == null ? '3' : String(profile.talkLevel),
    traits: Array.isArray(profile.traits) ? profile.traits.join(', ') : '',
  };
}

type EditorTab = 'basic' | 'images' | 'inventory' | 'visibility';

const EDITOR_TABS: Array<{ id: EditorTab; label: { en: string; ar: string }; icon: typeof FileText }> = [
  { id: 'basic', label: { en: 'Basic Details', ar: 'التفاصيل الأساسية' }, icon: FileText },
  { id: 'images', label: { en: 'Images', ar: 'الصور' }, icon: ImageIcon },
  { id: 'inventory', label: { en: 'Variants & Inventory', ar: 'المتغيرات والمخزون' }, icon: Boxes },
  { id: 'visibility', label: { en: 'SEO & Visibility', ar: 'محركات البحث والظهور' }, icon: Eye },
];

const DISCARD_MESSAGE = { en: 'Discard unsaved changes?', ar: 'تجاهل التغييرات غير المحفوظة؟' };

function emptyForm(categoryId: string): ProductInput {
  return {
    itemType: 'product',
    live: emptyLive(),
    id: '',
    sku: '',
    nameEn: '',
    nameAr: '',
    shortEn: '',
    shortAr: '',
    descEn: '',
    descAr: '',
    brand: '',
    categoryId,
    price: 0,
    compareAt: null,
    status: 'draft',
    featured: false,
    curated: false,
    inventoryMode: 'product',
    speciesGroup: '',
    accessoryGroup: '',
  };
}

function primaryCategory(productId: string, snap: AdminCatalogSnapshot): string {
  const links = snap.productCategories.filter((link) => link.product_id === productId);
  const primary = links.find((link) => link.is_primary) ?? links[0];
  return primary?.category_id ?? snap.categories[0]?.id ?? 'accessories';
}

function formFromProduct(product: AdminProductRow, snap: AdminCatalogSnapshot): ProductInput {
  return {
    itemType: itemTypeForAdmin(product),
    live: liveFormFromRow(product),
    id: product.id,
    sku: product.sku,
    nameEn: product.name_en ?? '',
    nameAr: product.name_ar ?? '',
    shortEn: product.short_description_en ?? '',
    shortAr: product.short_description_ar ?? '',
    descEn: product.description_en ?? '',
    descAr: product.description_ar ?? '',
    brand: product.brand ?? '',
    categoryId: primaryCategory(product.id, snap),
    price: Number(product.regular_price) || 0,
    compareAt: product.compare_at_price == null ? null : Number(product.compare_at_price),
    status: product.status,
    featured: Boolean(product.featured),
    curated: Boolean(product.curated),
    inventoryMode: product.inventory_tracking_mode === 'variant' ? 'variant' : 'product',
    speciesGroup: product.species_group ?? '',
    accessoryGroup: product.accessory_group ?? '',
  };
}

function StockEditor({
  productId,
  variantId,
  label,
  stock,
  onDone,
}: {
  productId: string;
  variantId: string | null;
  label: string;
  stock: number;
  onDone: (message: string) => void;
}) {
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { L } = useLocale();

  const apply = async () => {
    setError('');
    const value = Number(delta);
    if (!Number.isInteger(value) || value === 0) {
      setError(L({ en: 'Enter a non-zero whole number.', ar: 'أدخل عددًا صحيحًا غير صفر.' }));
      return;
    }
    if (reason.trim().length < 2) {
      setError(L({ en: 'Reason is required.', ar: 'السبب مطلوب.' }));
      return;
    }
    setBusy(true);
    try {
      const result = await adjustStock(productId, variantId, value, reason);
      setDelta('');
      setReason('');
      const movement = result.movementType
        ? L({ en: result.movementType, ar: MOVEMENT_LABELS[result.movementType] ?? result.movementType })
        : '';
      onDone(
        L({
          en: `${label}: stock ${result.previousQuantity} → ${result.newQuantity}${movement ? ` (${movement})` : ''}.`,
          ar: `${label}: المخزون ${result.previousQuantity} → ${result.newQuantity}${movement ? ` (${movement})` : ''}.`,
        }),
      );
    } catch (cause) {
      setError(localizeCause(cause, { en: 'Stock change failed.', ar: 'فشل تعديل المخزون.' }, L));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-hairline bg-ivory/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11.5px] font-semibold text-ink">{label}</p>
        <span className="rounded-full bg-sand px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-emerald">
          {L({ en: `On hand: ${stock}`, ar: `المتوفر حاليًا: ${stock}` })}
        </span>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-[90px_1fr_auto]">
        <input
          type="number"
          step={1}
          value={delta}
          onChange={(event) => setDelta(event.target.value)}
          placeholder={L({ en: '+/- qty', ar: '+/- الكمية' })}
          aria-label={L({ en: `${label} stock change`, ar: `${label} تغيير المخزون` })}
          className={field}
        />
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={L({ en: 'Reason, e.g. stock count', ar: 'السبب، مثل جرد المخزون' })}
          aria-label={L({ en: `${label} reason`, ar: `${label} السبب` })}
          className={field}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void apply()}
          className="rounded-full bg-emerald px-3 py-1.5 text-[10.5px] font-semibold text-ivory disabled:opacity-60"
        >
          {busy ? <Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden="true" /> : null}
          {L({ en: 'Adjust stock', ar: 'تعديل المخزون' })}
        </button>
      </div>
      {error && <p className="mt-1.5 text-[10px] text-terracotta">{error}</p>}
    </div>
  );
}

export default function ProductManager() {
  const { L } = useLocale();
  const statusLabel = (value: string): string =>
    value === 'active'
      ? L({ en: 'active', ar: 'نشط' })
      : value === 'archived'
        ? L({ en: 'archived', ar: 'مؤرشف' })
        : L({ en: 'draft', ar: 'مسودة' });
  const tierLabel = (value: string): string =>
    value === 'entry'
      ? L({ en: 'entry', ar: 'اقتصادية' })
      : value === 'mid'
        ? L({ en: 'mid', ar: 'متوسطة' })
        : L({ en: 'premium', ar: 'ممتازة' });
  const catalog = useCatalog();
  const [snap, setSnap] = useState<AdminCatalogSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'products' | 'categories'>('products');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<CatalogueItemType | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [form, setForm] = useState<ProductInput | null>(null);
  const [initialSnapshot, setInitialSnapshot] = useState('');
  const [editorTab, setEditorTab] = useState<EditorTab>('basic');
  const [isNew, setIsNew] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [newVariantSize, setNewVariantSize] = useState<BirdSize>('small');
  const [newVariantSku, setNewVariantSku] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);
  const [catForm, setCatForm] = useState<{ id?: string; nameEn: string; nameAr: string; visible: boolean; sortOrder: number } | null>(null);

  const hasUnsavedChanges = Boolean(form) && initialSnapshot !== JSON.stringify(form);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchAdminCatalog();
      setSnap(next);
      setError('');
      return next;
    } catch (cause) {
      setError(localizeCause(cause, { en: 'Could not load the catalogue.', ar: 'تعذّر تحميل الكتالوج.' }, L));
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /* Warn before closing the tab or reloading when the editor has unsaved edits. */
  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  const syncPublic = useCallback(async () => {
    await refreshCatalog();
  }, []);

  const run = useCallback(async (action: () => Promise<void>, message: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      await reload();
      await syncPublic();
      setNotice(message);
    } catch (cause) {
      setError(localizeCause(cause, { en: 'Action failed.', ar: 'فشل الإجراء.' }, L));
    } finally {
      setBusy(false);
    }
  }, [reload, syncPublic, L]);

  const products = snap?.products ?? [];
  const imagesFor = useCallback(
    (productId: string) => sortImageRows((snap?.images ?? []).filter((image) => image.product_id === productId)) as AdminImageRow[],
    [snap],
  );
  const variantsFor = useCallback(
    (productId: string) => (snap?.variants ?? []).filter((variant) => variant.product_id === productId),
    [snap],
  );
  const savedProduct = savedId ? snap?.products.find((product) => product.id === savedId) ?? null : null;
  const savedImages = savedId ? imagesFor(savedId) : [];
  const savedVariants = savedId ? variantsFor(savedId) : [];
  const savedMode = savedProduct?.inventory_tracking_mode ?? 'product';
  const savedIsLive = Boolean(form && form.itemType !== 'product');

  const visibleProducts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return products.filter((product) => {
      const productType = itemTypeFromRow({ product_type: product.product_type, species_group: product.species_group });
      if (typeFilter !== 'all' && productType !== typeFilter) return false;
      if (categoryFilter !== 'all' && snap && primaryCategory(product.id, snap) !== categoryFilter) return false;
      if (!needle) return true;
      return `${product.name_en} ${product.name_ar ?? ''} ${product.sku} ${product.id}`.toLowerCase().includes(needle);
    });
  }, [products, query, typeFilter, categoryFilter, snap]);

  const confirmDiscard = () => !hasUnsavedChanges || window.confirm(L(DISCARD_MESSAGE));

  const openEditor = (nextForm: ProductInput, newFlag: boolean, id: string | null) => {
    setTab('products');
    setForm(nextForm);
    setInitialSnapshot(JSON.stringify(nextForm));
    setEditorTab('basic');
    setIsNew(newFlag);
    setSavedId(id);
    setNotice('');
    setError('');
  };

  const startNew = () => {
    if (!confirmDiscard()) return;
    const categoryId = snap?.categories.find((category) => !category.archived_at)?.id ?? 'accessories';
    openEditor(emptyForm(categoryId), true, null);
  };

  const startEdit = (product: AdminProductRow) => {
    if (!snap) return;
    if (!confirmDiscard()) return;
    openEditor(formFromProduct(product, snap), false, product.id);
  };

  const closeEditor = (force = false) => {
    if (!force && !confirmDiscard()) return;
    setForm(null);
    setInitialSnapshot('');
    setEditorTab('basic');
    setIsNew(false);
    setSavedId(null);
  };

  const submitProduct = async () => {
    if (!form || busy || submittingRef.current) return;
    if (!form.nameEn.trim()) {
      setEditorTab('basic');
      setError(L({ en: 'English product name is required.', ar: 'اسم المنتج بالإنجليزية مطلوب.' }));
      return;
    }
    if (!form.categoryId) {
      setEditorTab('basic');
      setError(L({ en: 'Choose a category.', ar: 'اختر تصنيفًا.' }));
      return;
    }
    if (!form.sku.trim()) {
      setEditorTab('basic');
      setError(L({ en: 'SKU is required.', ar: 'رمز SKU مطلوب.' }));
      return;
    }
    if (form.status === 'active') {
      const imageCount = savedId ? imagesFor(savedId).length : 0;
      if (imageCount === 0) {
        setEditorTab('images');
        setError(L({ en: 'Add at least one image before publishing this product.', ar: 'أضف صورة واحدة على الأقل قبل نشر هذا المنتج.' }));
        return;
      }
    }
    submittingRef.current = true;
    const wasNew = isNew;
    try {
      await run(async () => {
        const saved = await saveProduct(form, wasNew);
        const nextForm = { ...form, id: saved.id };
        setSavedId(saved.id);
        setIsNew(false);
        setForm(nextForm);
        setInitialSnapshot(JSON.stringify(nextForm));
      }, wasNew ? L({ en: 'Product created.', ar: 'تم إنشاء المنتج.' }) : L({ en: 'Product saved.', ar: 'تم حفظ المنتج.' }));
      if (wasNew) setEditorTab('images');
    } finally {
      submittingRef.current = false;
    }
  };

  const updateStatus = async (status: ProductInput['status'], message: string) => {
    if (!savedProduct || !form || busy) return;
    const nextForm = { ...form, status };
    await run(async () => {
      await setProductStatus(savedProduct.id, status);
      setForm(nextForm);
      setInitialSnapshot(JSON.stringify(nextForm));
    }, message);
  };

  const imageUpload = async (file: File | null) => {
    if (!file || !savedId || !snap || imageBusy) return;
    setImageBusy(true);
    setError('');
    setNotice('');
    try {
      const existing = imagesFor(savedId);
      await uploadProductImage(savedId, file, {
        altEn: form?.nameEn ?? '',
        altAr: form?.nameAr ?? '',
        sortOrder: existing.length,
        isPrimary: existing.length === 0,
        galleryFieldSupported: snap.galleryFieldSupported,
      });
      await reload();
      await syncPublic();
      setNotice(L({ en: 'Image uploaded.', ar: 'تم رفع الصورة.' }));
    } catch (cause) {
      setError(localizeCause(cause, { en: 'Image upload failed.', ar: 'فشل رفع الصورة.' }, L));
    } finally {
      setImageBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const replaceImage = async (image: AdminImageRow, file: File | null) => {
    if (!file || imageBusy) return;
    setImageBusy(true);
    setError('');
    try {
      await replaceProductImage(image, file);
      await reload();
      await syncPublic();
      setNotice(L({ en: 'Image replaced.', ar: 'تم استبدال الصورة.' }));
    } catch (cause) {
      setError(localizeCause(cause, { en: 'Image replacement failed.', ar: 'فشل استبدال الصورة.' }, L));
    } finally {
      setImageBusy(false);
    }
  };

  const moveImage = async (productId: string, imageId: string, direction: -1 | 1) => {
    const list = imagesFor(productId);
    const index = list.findIndex((image) => image.id === imageId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= list.length) return;
    const next = list.slice();
    [next[index], next[target]] = [next[target], next[index]];
    await run(() => reorderProductImages(productId, next.map((image) => image.id)), L({ en: 'Image order saved.', ar: 'تم حفظ ترتيب الصور.' }));
  };

  const removeImage = async (image: AdminImageRow) => {
    if (imageBusy) return;
    if (
      !window.confirm(
        L({ en: 'Remove this image from the product? If another product uses the same file, the file is kept.', ar: 'إزالة هذه الصورة من المنتج؟ إذا كان منتج آخر يستخدم الملف نفسه، فسيُحتفظ بالملف.' }),
      )
    )
      return;
    setImageBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await deleteProductImage(image);
      await reload();
      await syncPublic();
      setNotice(localizeError(result.warning, { en: 'Image deleted.', ar: 'تم حذف الصورة.' }, L));
    } catch (cause) {
      setError(localizeCause(cause, { en: 'Image delete failed.', ar: 'فشل حذف الصورة.' }, L));
    } finally {
      setImageBusy(false);
    }
  };

  if (!snap && loading) {
    return (
      <p className="flex items-center gap-2 rounded-2xl border border-hairline bg-white p-4 text-[11.5px] text-stone">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        {L({ en: 'Loading catalogue…', ar: 'جارٍ تحميل الكتالوج…' })}
      </p>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{L({ en: 'Catalogue', ar: 'الكتالوج' })}</p>
          <h2 className="mt-1 text-[20px] font-bold text-emerald">{L({ en: 'Catalogue manager', ar: 'إدارة الكتالوج' })}</h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">
            {L({ en: 'Add and edit every catalogue item in one place: Birds, Tortoises, Aquarium Fish, Other Live Pets and ordinary Products. Published items appear automatically in Shop; Birds also appear on the Birds page, featured items on Home, and the newest items in Latest Arrivals. Stock changes use the approved inventory functions only.', ar: 'أضف وعدّل كل عنصر في الكتالوج من مكان واحد: الطيور والسلاحف وأسماك الزينة والحيوانات الأليفة الأخرى والمنتجات العادية. تظهر العناصر المنشورة تلقائيًا في المتجر، وتظهر الطيور أيضًا في صفحة الطيور، والعناصر المميزة في الرئيسية، وأحدث العناصر في قسم أحدث الإضافات. وتستخدم تغييرات المخزون دوال المخزون المعتمدة فقط.' })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void reload()} disabled={loading || busy} className="btn-outline px-3 py-2 text-[11px]">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {L({ en: 'Refresh', ar: 'تحديث' })}
          </button>
          <button type="button" onClick={startNew} disabled={busy} className="btn-primary px-4 py-2 text-[11px]">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {L({ en: 'Add new item', ar: 'إضافة عنصر جديد' })}
          </button>
        </div>
      </div>

      {(error || catalog.error) && (
        <div role="alert" className="rounded-xl border border-terracotta/35 bg-terracotta/5 px-4 py-2.5 text-[11.5px] text-terracotta">
          <p>{error || catalog.error}</p>
          {catalog.error && (
            <p className="mt-1 text-[10px] text-stone">
              {L({ en: `Catalogue source: ${catalog.source === 'static' ? 'local fallback' : 'live database'}.`, ar: `مصدر الكتالوج: ${catalog.source === 'static' ? 'النسخة المحلية' : 'قاعدة البيانات المباشرة'}.` })}
              {catalog.fallbackReason ? ` ${L({ en: 'Fallback: ', ar: 'الرجوع إلى البديل: ' })}${catalog.fallbackReason}.` : ''}
            </p>
          )}
          {catalog.error && (
            <button type="button" onClick={() => void refreshCatalog()} disabled={catalog.loading} className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-terracotta/35 px-3 py-1.5 font-semibold disabled:opacity-50">
              <RefreshCw className={`h-3 w-3 ${catalog.loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              {L({ en: 'Retry public catalogue', ar: 'إعادة محاولة تحميل الكتالوج العام' })}
            </button>
          )}
        </div>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-emerald/25 bg-emerald-mist px-4 py-2.5 text-[11.5px] text-emerald">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('products')}
          className={`rounded-full px-4 py-2 text-[11px] font-semibold ${tab === 'products' ? 'bg-emerald text-ivory' : 'border border-hairline bg-white text-stone'}`}
        >
          <Package className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
          {L({ en: 'Products', ar: 'المنتجات' })} ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`rounded-full px-4 py-2 text-[11px] font-semibold ${tab === 'categories' ? 'bg-emerald text-ivory' : 'border border-hairline bg-white text-stone'}`}
        >
          <FolderPlus className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
          {L({ en: 'Categories', ar: 'التصنيفات' })} ({snap?.categories.length ?? 0})
        </button>
      </div>

      {tab === 'categories' && snap && (
        <div className="rounded-2xl border border-hairline bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-ink">{L({ en: 'Categories', ar: 'التصنيفات' })}</h3>
            <button
              type="button"
              onClick={() => setCatForm({ nameEn: '', nameAr: '', visible: true, sortOrder: snap.categories.length + 1 })}
              className="btn-outline px-3 py-1.5 text-[10.5px]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              {L({ en: 'New category', ar: 'تصنيف جديد' })}
            </button>
          </div>

          {catForm && (
            <div className="mt-3 grid items-end gap-2 rounded-xl border border-hairline bg-ivory/50 p-3 sm:grid-cols-[1fr_1fr_90px_auto_auto]">
              <label className="block">
                <span className="field-label">{L({ en: 'English name', ar: 'الاسم بالإنجليزية' })}</span>
                <input dir="ltr" value={catForm.nameEn} onChange={(event) => setCatForm({ ...catForm, nameEn: event.target.value })} className={field} />
              </label>
              <label className="block">
                <span className="field-label">{L({ en: 'Arabic name', ar: 'الاسم بالعربية' })}</span>
                <input dir="rtl" value={catForm.nameAr} onChange={(event) => setCatForm({ ...catForm, nameAr: event.target.value })} className={field} />
              </label>
              <label className="block">
                <span className="field-label">{L({ en: 'Order', ar: 'الترتيب' })}</span>
                <input type="number" dir="ltr" value={catForm.sortOrder} onChange={(event) => setCatForm({ ...catForm, sortOrder: Number(event.target.value) || 0 })} className={field} />
              </label>
              <label className="flex items-center gap-2 pb-2 text-[11px] text-ink">
                <input type="checkbox" checked={catForm.visible} onChange={(event) => setCatForm({ ...catForm, visible: event.target.checked })} className="h-4 w-4 accent-emerald" />
                {L({ en: 'Visible', ar: 'ظاهر' })}
              </label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(async () => {
                    await saveCategory(catForm);
                    setCatForm(null);
                  }, L({ en: 'Category saved.', ar: 'تم حفظ التصنيف.' }))}
                  className="btn-primary px-3 py-1.5 text-[10.5px]"
                >
                  {L({ en: 'Save', ar: 'حفظ' })}
                </button>
                <button type="button" onClick={() => setCatForm(null)} className="btn-outline px-3 py-1.5 text-[10.5px]">
                  {L({ en: 'Cancel', ar: 'إلغاء' })}
                </button>
              </div>
            </div>
          )}

          <ul className="mt-3 divide-y divide-hairline">
            {snap.categories.map((category) => (
              <li key={category.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink">
                    {category.name_en} {category.name_ar ? <span className="text-stone">· {category.name_ar}</span> : null}
                  </p>
                  <p className="mt-0.5 text-[10px] text-stone" dir="ltr">
                    {category.id} · {L({ en: 'order', ar: 'الترتيب' })} {category.sort_order} · {category.archived_at ? L({ en: 'Archived', ar: 'مؤرشف' }) : category.visible ? L({ en: 'Visible', ar: 'ظاهر' }) : L({ en: 'Hidden', ar: 'مخفي' })}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCatForm({ id: category.id, nameEn: category.name_en, nameAr: category.name_ar ?? '', visible: category.visible, sortOrder: category.sort_order })}
                    className={smallBtn}
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Edit', ar: 'تعديل' })}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => setCategoryArchived(category.id, !category.archived_at), category.archived_at ? L({ en: 'Category restored.', ar: 'تمت استعادة التصنيف.' }) : L({ en: 'Category archived.', ar: 'تمت أرشفة التصنيف.' }))}
                    className={smallBtn}
                  >
                    <Archive className="h-3 w-3" aria-hidden="true" /> {category.archived_at ? L({ en: 'Restore', ar: 'استعادة' }) : L({ en: 'Archive', ar: 'أرشفة' })}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm(L({ en: 'Delete this category? Categories used by products cannot be deleted.', ar: 'حذف هذا التصنيف؟ لا يمكن حذف التصنيفات المستخدمة في المنتجات.' }))) return;
                      void run(() => deleteCategory(category.id), L({ en: 'Category deleted.', ar: 'تم حذف التصنيف.' }));
                    }}
                    className={`${smallBtn} text-terracotta`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Delete', ar: 'حذف' })}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'products' && (
        <>
          {form && (
            <div className="overflow-hidden rounded-2xl border border-gold/40 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <h3 className="truncate text-[14px] font-bold text-emerald">
                    {isNew ? L({ en: 'New catalogue item', ar: 'عنصر كتالوج جديد' }) : `${L({ en: 'Edit', ar: 'تعديل' })}: ${form.nameEn || form.id}`}
                  </h3>
                  <p className="mt-0.5 text-[10px] text-stone">
                    {savedProduct ? `${L({ en: 'Status', ar: 'الحالة' })}: ${statusLabel(savedProduct.status)}` : L({ en: 'Not saved yet', ar: 'لم يُحفظ بعد' })}
                    {hasUnsavedChanges ? ` · ${L({ en: 'Unsaved changes', ar: 'تغييرات غير محفوظة' })}` : ''}
                  </p>
                </div>
                <button type="button" onClick={() => closeEditor()} disabled={busy} className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-50">
                  {L({ en: 'Cancel', ar: 'إلغاء' })}
                </button>
              </div>

              {error && (
                <p role="alert" className="mx-4 mt-3 rounded-xl border border-terracotta/35 bg-terracotta/5 px-3 py-2 text-[11px] leading-relaxed text-terracotta sm:mx-5">
                  {error}
                </p>
              )}

              <div
                role="tablist"
                aria-label={L({ en: 'Product editor sections', ar: 'أقسام محرّر المنتج' })}
                className="hide-scrollbar mt-3 flex gap-1.5 overflow-x-auto border-b border-hairline px-4 sm:px-5"
              >
                {EDITOR_TABS.map((entry) => {
                  const Icon = entry.icon;
                  const active = editorTab === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="tab"
                      id={`editor-tab-${entry.id}`}
                      aria-selected={active}
                      aria-controls={`editor-panel-${entry.id}`}
                      onClick={() => setEditorTab(entry.id)}
                      className={`mb-[-1px] inline-flex shrink-0 items-center gap-1.5 rounded-t-xl border-b-2 px-3 py-2 text-[11px] font-semibold transition ${
                        active
                          ? 'border-emerald bg-ivory/50 text-emerald'
                          : 'border-transparent text-stone hover:text-emerald'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {L(entry.label)}
                    </button>
                  );
                })}
              </div>

              <div
                role="tabpanel"
                id={`editor-panel-${editorTab}`}
                aria-labelledby={`editor-tab-${editorTab}`}
                className="p-4 sm:p-5"
              >
                {editorTab === 'basic' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block sm:col-span-2">
                      <span className="field-label">{L({ en: 'Item type *', ar: 'نوع العنصر *' })}</span>
                      <select
                        value={form.itemType}
                        onChange={(event) => {
                          const itemType = normaliseItemType(event.target.value);
                          setForm({
                            ...form,
                            itemType,
                            inventoryMode: itemType === 'product' ? form.inventoryMode : 'product',
                            speciesGroup: itemType === 'bird' ? 'birds'
                              : itemType === 'tortoise' ? 'tortoises'
                                : itemType === 'aquarium-fish' ? 'aquarium-fish'
                                  : itemType === 'other-live-pet' ? 'other-live-pet'
                                    : form.speciesGroup,
                            accessoryGroup: itemType === 'product' ? form.accessoryGroup : '',
                          });
                        }}
                        className={field}
                      >
                        {ITEM_TYPES.map((type) => (
                          <option key={type} value={type}>{L(ITEM_TYPE_LABELS[type])}</option>
                        ))}
                      </select>
                      <span className="mt-1 block text-[10px] text-stone">
                        {L({ en: 'Birds, tortoises, aquarium fish and other live pets are live-pet types. Accessories, food and habitats stay under Product. Live pets use product-level availability, never size variants.', ar: 'الطيور والسلاحف وأسماك الزينة والحيوانات الأليفة الأخرى هي أنواع الحيوانات الحية. أما الإكسسوارات والغذاء والبيئات فتبقى ضمن المنتجات. وتستخدم الحيوانات الحية توفر المنتج نفسه، ولا تستخدم متغيرات المقاس أبدًا.' })}
                      </span>
                    </label>
                    <label className="block">
                      <span className="field-label">{L({ en: 'Product ID / URL slug', ar: 'معرّف المنتج / رابط الصفحة المختصر' })}</span>
                      <input
                        dir="ltr"
                        value={form.id}
                        disabled={!isNew}
                        onChange={(event) => setForm({ ...form, id: suggestedProductId(event.target.value) })}
                        placeholder={L({ en: 'e.g. olive-wood-ladder', ar: 'مثال: olive-wood-ladder' })}
                        className={field}
                      />
                      <span className="mt-1 block text-[10px] text-stone">{L({ en: 'Lowercase letters, numbers and hyphens. This cannot change after creation.', ar: 'أحرف إنجليزية صغيرة وأرقام وشرطات فقط. ولا يمكن تغييره بعد الإنشاء.' })}</span>
                    </label>
                    <label className="block">
                      <span className="field-label">{L({ en: 'SKU *', ar: 'رمز SKU *' })}</span>
                      <input dir="ltr" value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} className={field} />
                    </label>

                    <label className="block">
                      <span className="field-label">{L({ en: 'English name *', ar: 'الاسم بالإنجليزية *' })}</span>
                      <input value={form.nameEn} onChange={(event) => setForm({ ...form, nameEn: event.target.value })} className={field} />
                    </label>
                    <label className="block">
                      <span className="field-label">{L({ en: 'Arabic name', ar: 'الاسم بالعربية' })}</span>
                      <input dir="rtl" value={form.nameAr} onChange={(event) => setForm({ ...form, nameAr: event.target.value })} className={field} />
                    </label>

                    <label className="block">
                      <span className="field-label">{L({ en: 'Category *', ar: 'التصنيف *' })}</span>
                      <select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} className={field}>
                        {(snap?.categories ?? []).filter((category) => !category.archived_at).map((category) => (
                          <option key={category.id} value={category.id}>{category.name_en}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="field-label">{L({ en: 'Brand Name (Optional)', ar: 'العلامة التجارية (اختياري)' })}</span>
                      <input
                        dir="auto"
                        maxLength={120}
                        value={form.brand}
                        onChange={(event) => setForm({ ...form, brand: event.target.value })}
                        className={field}
                      />
                    </label>

                    <label className="block">
                      <span className="field-label">{L({ en: 'Regular price (SAR)', ar: 'السعر العادي (ريال)' })}</span>
                      <input type="number" min={0} step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: Number(event.target.value) || 0 })} className={field} />
                    </label>
                    <label className="block">
                      <span className="field-label">{L({ en: 'Compare-at price (optional)', ar: 'السعر قبل الخصم (اختياري)' })}</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={form.compareAt ?? ''}
                        onChange={(event) => setForm({ ...form, compareAt: event.target.value === '' ? null : Number(event.target.value) })}
                        className={field}
                      />
                    </label>

                    {form.itemType === 'product' ? (
                      <>
                        <label className="block">
                          <span className="field-label">{L({ en: 'Species group (optional)', ar: 'مجموعة الفصيلة (اختياري)' })}</span>
                          <select value={form.speciesGroup} onChange={(event) => setForm({ ...form, speciesGroup: event.target.value })} className={field}>
                            <option value="">{L({ en: 'None', ar: 'بدون' })}</option>
                            <option value="aquarium-fish">{L({ en: 'Aquarium fish', ar: 'أسماك الزينة' })}</option>
                            <option value="tortoises">{L({ en: 'Tortoises', ar: 'السلاحف' })}</option>
                            <option value="accessories">{L({ en: 'Accessories', ar: 'الإكسسوارات' })}</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="field-label">{L({ en: 'Accessory group (optional)', ar: 'مجموعة الإكسسوارات (اختياري)' })}</span>
                          <select value={form.accessoryGroup} onChange={(event) => setForm({ ...form, accessoryGroup: event.target.value })} className={field}>
                            <option value="">{L({ en: 'None', ar: 'بدون' })}</option>
                            <option value="birds">{L({ en: 'Birds', ar: 'الطيور' })}</option>
                            <option value="aquarium">{L({ en: 'Aquarium', ar: 'الأحواض المائية' })}</option>
                            <option value="tortoises">{L({ en: 'Tortoises', ar: 'السلاحف' })}</option>
                          </select>
                        </label>
                      </>
                    ) : (
                      <div className="rounded-xl border border-hairline bg-ivory/50 px-3 py-2.5 text-[10.5px] leading-relaxed text-stone sm:col-span-2">
                        {L({ en: 'Live pet saved under', ar: 'يُحفظ الحيوان الحي تحت' })} <strong className="font-semibold text-ink">{L(ITEM_TYPE_LABELS[form.itemType])}</strong>.{' '}
                        {L({ en: 'Availability uses product-level stock so each animal is one countable item, never a size variant.', ar: 'يستخدم التوفر مخزون المنتج نفسه، فيكون كل حيوان عنصرًا واحدًا قابلًا للعد، وليس متغير مقاس.' })}
                      </div>
                    )}

                    <label className="block sm:col-span-2">
                      <span className="field-label">{L({ en: 'Short description — English', ar: 'الوصف المختصر — الإنجليزية' })}</span>
                      <textarea dir="ltr" value={form.shortEn} onChange={(event) => setForm({ ...form, shortEn: event.target.value })} className={area} />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="field-label">{L({ en: 'Short description — Arabic', ar: 'الوصف المختصر — العربية' })}</span>
                      <textarea dir="rtl" value={form.shortAr} onChange={(event) => setForm({ ...form, shortAr: event.target.value })} className={area} />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="field-label">{L({ en: 'Full description — English', ar: 'الوصف الكامل — الإنجليزية' })}</span>
                      <textarea dir="ltr" value={form.descEn} onChange={(event) => setForm({ ...form, descEn: event.target.value })} className={area} />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="field-label">{L({ en: 'Full description — Arabic', ar: 'الوصف الكامل — العربية' })}</span>
                      <textarea dir="rtl" value={form.descAr} onChange={(event) => setForm({ ...form, descAr: event.target.value })} className={area} />
                    </label>

                    {form.itemType !== 'product' && (
                      <div className="rounded-2xl border border-hairline bg-ivory/40 p-3 sm:col-span-2 sm:p-4">
                        <h4 className="text-[12.5px] font-bold text-ink">
                          {L({ en: 'Live pet profile', ar: 'ملف الحيوان الحي' })} — {L(ITEM_TYPE_LABELS[form.itemType])}
                        </h4>
                        <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">
                          {L({ en: 'Only fill details you can confirm. Empty fields are not shown as claims.', ar: 'املأ فقط التفاصيل التي يمكنك تأكيدها. ولا تُعرض الحقول الفارغة كادعاءات.' })}
                        </p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          {(form.itemType === 'bird' || form.itemType === 'tortoise' || form.itemType === 'aquarium-fish' || form.itemType === 'other-live-pet') && (
                            <label className="block">
                              <span className="field-label">{form.itemType === 'bird' ? L({ en: 'Species / family *', ar: 'الفصيلة *' }) : L({ en: 'Species / type', ar: 'النوع' })}</span>
                              {form.itemType === 'bird' ? (
                                <select value={form.live.family} onChange={(event) => setForm({ ...form, live: { ...form.live, family: event.target.value } })} className={field}>
                                  <option value="">{L({ en: 'Choose a family', ar: 'اختر الفصيلة' })}</option>
                                  {BIRD_FAMILIES.map((family) => (
                                    <option key={family} value={family}>{familyLabels[family as keyof typeof familyLabels] ? L(familyLabels[family as keyof typeof familyLabels]) : family}</option>
                                  ))}
                                </select>
                              ) : (
                                <input value={form.live.species} onChange={(event) => setForm({ ...form, live: { ...form.live, species: event.target.value } })} className={field} placeholder={form.itemType === 'tortoise' ? L({ en: 'e.g. Greek tortoise', ar: 'مثال: سلحفاة يونانية' }) : form.itemType === 'aquarium-fish' ? L({ en: 'e.g. Guppy', ar: 'مثال: جوبي' }) : L({ en: 'e.g. Rabbit', ar: 'مثال: أرنب' })} />
                              )}
                            </label>
                          )}

                          {form.itemType === 'bird' && (
                            <>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Scientific / Latin name (optional)', ar: 'الاسم العلمي / اللاتيني (اختياري)' })}</span>
                                <input dir="ltr" value={form.live.latinName} onChange={(event) => setForm({ ...form, live: { ...form.live, latinName: event.target.value } })} className={field} />
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Size', ar: 'الحجم' })}</span>
                                <select value={form.live.size} onChange={(event) => setForm({ ...form, live: { ...form.live, size: event.target.value } })} className={field}>
                                  {BIRD_SIZES.map((size) => (
                                    <option key={size} value={size}>{birdSizeLabels[size as keyof typeof birdSizeLabels] ? L(birdSizeLabels[size as keyof typeof birdSizeLabels]) : size}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Age or age range (if supplied)', ar: 'العمر أو الفئة العمرية (إن توفرت)' })}</span>
                                <input value={form.live.ageLabel} onChange={(event) => setForm({ ...form, live: { ...form.live, ageLabel: event.target.value } })} className={field} placeholder={L({ en: 'e.g. 2 years', ar: 'مثال: سنتان' })} />
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Temperament', ar: 'الطبع' })}</span>
                                <select value={form.live.temperament} onChange={(event) => setForm({ ...form, live: { ...form.live, temperament: event.target.value } })} className={field}>
                                  {BIRD_TEMPERAMENTS.map((value) => (
                                    <option key={value} value={value}>{temperamentLabels[value as keyof typeof temperamentLabels] ? L(temperamentLabels[value as keyof typeof temperamentLabels]) : value}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Vocal ability', ar: 'القدرة الصوتية' })}</span>
                                <select value={form.live.vocal} onChange={(event) => setForm({ ...form, live: { ...form.live, vocal: event.target.value } })} className={field}>
                                  {BIRD_VOCALS.map((value) => (
                                    <option key={value} value={value}>{vocalLabels[value as keyof typeof vocalLabels] ? L(vocalLabels[value as keyof typeof vocalLabels]) : value}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Lifespan (optional)', ar: 'العمر المتوقع (اختياري)' })}</span>
                                <input value={form.live.lifespan} onChange={(event) => setForm({ ...form, live: { ...form.live, lifespan: event.target.value } })} className={field} placeholder={L({ en: 'e.g. 50–60 years', ar: 'مثال: 50–60 سنة' })} />
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Origin / native range (optional)', ar: 'الموطن الأصلي (اختياري)' })}</span>
                                <input value={form.live.origin} onChange={(event) => setForm({ ...form, live: { ...form.live, origin: event.target.value } })} className={field} />
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Minimum habitat (for matching)', ar: 'أصغر بيئة مناسبة (للمطابقة)' })}</span>
                                <input value={form.live.minHabitat} onChange={(event) => setForm({ ...form, live: { ...form.live, minHabitat: event.target.value } })} className={field} placeholder={L({ en: 'e.g. An 80 cm habitat with daily out-of-cage time', ar: 'مثال: قفص بطول 80 سم مع وقت يومي خارج القفص' })} />
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Budget tier (for matching)', ar: 'فئة الميزانية (للمطابقة)' })}</span>
                                <select value={form.live.tier} onChange={(event) => setForm({ ...form, live: { ...form.live, tier: event.target.value } })} className={field}>
                                  {BIRD_TIERS.map((tier) => (
                                    <option key={tier} value={tier}>{tierLabel(tier)}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Noise level (1–5, for matching)', ar: 'مستوى الضوضاء (1–5، للمطابقة)' })}</span>
                                <select value={form.live.noiseLevel} onChange={(event) => setForm({ ...form, live: { ...form.live, noiseLevel: event.target.value } })} className={field}>
                                  {['1', '2', '3', '4', '5'].map((level) => <option key={level} value={level}>{level}</option>)}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Talking level (1–5, for matching)', ar: 'مستوى الكلام (1–5، للمطابقة)' })}</span>
                                <select value={form.live.talkLevel} onChange={(event) => setForm({ ...form, live: { ...form.live, talkLevel: event.target.value } })} className={field}>
                                  {['1', '2', '3', '4', '5'].map((level) => <option key={level} value={level}>{level}</option>)}
                                </select>
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">{L({ en: 'Temperament note (optional)', ar: 'ملاحظة عن الطبع (اختياري)' })}</span>
                                <textarea value={form.live.temperamentNote} onChange={(event) => setForm({ ...form, live: { ...form.live, temperamentNote: event.target.value } })} className={area} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">{L({ en: 'Diet (optional)', ar: 'الغذاء (اختياري)' })}</span>
                                <textarea value={form.live.diet} onChange={(event) => setForm({ ...form, live: { ...form.live, diet: event.target.value } })} className={area} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">{L({ en: 'Care (optional)', ar: 'العناية (اختياري)' })}</span>
                                <textarea value={form.live.care} onChange={(event) => setForm({ ...form, live: { ...form.live, care: event.target.value } })} className={area} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">{L({ en: 'Health notes (optional — only verified facts)', ar: 'ملاحظات صحية (اختياري — حقائق موثقة فقط)' })}</span>
                                <textarea value={form.live.health} onChange={(event) => setForm({ ...form, live: { ...form.live, health: event.target.value } })} className={area} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">{L({ en: 'Traits (optional, comma separated)', ar: 'السمات (اختياري، مفصولة بفواصل)' })}</span>
                                <input value={form.live.traits} onChange={(event) => setForm({ ...form, live: { ...form.live, traits: event.target.value } })} className={field} />
                              </label>
                            </>
                          )}

                          {form.itemType === 'tortoise' && (
                            <>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Age or size (if supplied)', ar: 'العمر أو الحجم (إن توفر)' })}</span>
                                <input value={form.live.ageLabel} onChange={(event) => setForm({ ...form, live: { ...form.live, ageLabel: event.target.value } })} className={field} placeholder={L({ en: 'e.g. Juvenile · 10 cm', ar: 'مثال: صغير · 10 سم' })} />
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Availability', ar: 'التوفر' })}</span>
                                <select value={form.live.availability} onChange={(event) => setForm({ ...form, live: { ...form.live, availability: event.target.value } })} className={field}>
                                  {LIVE_AVAILABILITY.map((value) => (
                                    <option key={value} value={value}>{L(AVAILABILITY_LABELS[value])}</option>
                                  ))}
                                </select>
                              </label>
                            </>
                          )}

                          {form.itemType === 'aquarium-fish' && (
                            <>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Size', ar: 'الحجم' })}</span>
                                <input value={form.live.sizeText} onChange={(event) => setForm({ ...form, live: { ...form.live, sizeText: event.target.value } })} className={field} placeholder={L({ en: 'e.g. 4–5 cm', ar: 'مثال: 4–5 سم' })} />
                              </label>
                              <label className="block">
                                <span className="field-label">{L({ en: 'Quantity / batch availability', ar: 'توفر الكمية / الدفعة' })}</span>
                                <select value={form.live.availability} onChange={(event) => setForm({ ...form, live: { ...form.live, availability: event.target.value } })} className={field}>
                                  {LIVE_AVAILABILITY.map((value) => (
                                    <option key={value} value={value}>{L(AVAILABILITY_LABELS[value])}</option>
                                  ))}
                                </select>
                              </label>
                            </>
                          )}

                          {form.itemType === 'other-live-pet' && (
                            <label className="block">
                              <span className="field-label">{L({ en: 'Availability', ar: 'التوفر' })}</span>
                              <select value={form.live.availability} onChange={(event) => setForm({ ...form, live: { ...form.live, availability: event.target.value } })} className={field}>
                                {LIVE_AVAILABILITY.map((value) => (
                                  <option key={value} value={value}>{L(AVAILABILITY_LABELS[value])}</option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                        {form.itemType === 'bird' && (
                          <p className="mt-2 text-[10px] text-stone">
                            {L({ en: 'Birds are inquiry-only. Every Bird appears on the Birds page and in the Shop Birds tab when Published.', ar: 'الطيور للاستفسار فقط. ويظهر كل طائر منشور في صفحة الطيور وفي تبويب الطيور في المتجر.' })}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {editorTab === 'images' && (
                  <div>
                    {isNew || !savedId ? (
                      <p className="rounded-xl border border-dashed border-hairline bg-ivory/40 px-4 py-6 text-center text-[11.5px] leading-relaxed text-stone">
                        {L({ en: 'Save the product first. Then upload images, choose the primary image and reorder the gallery here.', ar: 'احفظ المنتج أولًا. ثم ارفع الصور واختر الصورة الرئيسية وأعد ترتيب المعرض هنا.' })}
                      </p>
                    ) : (
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
                              <ImageIcon className="h-3.5 w-3.5 text-emerald" aria-hidden="true" />
                              {L({ en: 'Images', ar: 'الصور' })} ({savedImages.length})
                            </h4>
                            <p className="mt-0.5 text-[10.5px] text-stone">
                              {L({ en: 'JPEG, PNG, WebP or AVIF up to 5 MB. The primary image is shown first. Gallery images are hidden until you approve them.', ar: 'JPEG أو PNG أو WebP أو AVIF بحد أقصى 5 ميجابايت. وتظهر الصورة الرئيسية أولًا. وتبقى صور المعرض مخفية حتى توافق عليها.' })}
                            </p>
                          </div>
                          <label className={`${smallBtn} cursor-pointer bg-emerald text-ivory ${imageBusy ? 'opacity-60' : ''}`}>
                            {imageBusy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Upload className="h-3 w-3" aria-hidden="true" />}
                            {L({ en: 'Upload image', ar: 'رفع صورة' })}
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/avif"
                              disabled={imageBusy}
                              onChange={(event) => void imageUpload(event.target.files?.[0] ?? null)}
                              className="sr-only"
                            />
                          </label>
                        </div>

                        {!snap?.galleryFieldSupported && (
                          <p className="mt-2 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-[10.5px] text-ink">
                            {L({ en: 'Gallery approval is unavailable until the additive migration 20261217090000_catalog_gallery_and_admin.sql is approved and applied. New images stay out of the Gallery.', ar: 'الموافقة على صور المعرض غير متاحة حتى يُعتمد ويُطبّق الترحيل الإضافي 20261217090000_catalog_gallery_and_admin.sql. وتبقى الصور الجديدة خارج المعرض.' })}
                          </p>
                        )}

                        {savedImages.length === 0 ? (
                          <p className="mt-3 rounded-xl border border-dashed border-hairline bg-ivory/40 px-4 py-5 text-center text-[11px] text-stone">
                            {L({ en: 'No images yet. Upload the first image to make it the primary image.', ar: 'لا توجد صور بعد. ارفع أول صورة لتكون الصورة الرئيسية.' })}
                          </p>
                        ) : (
                          <ul className="mt-3 space-y-2.5">
                            {savedImages.map((image, index) => (
                              <li key={image.id} className="grid gap-3 rounded-xl border border-hairline bg-ivory/40 p-3 sm:grid-cols-[92px_1fr]">
                                <img
                                  src={image.url}
                                  alt={image.alt_en ?? ''}
                                  className="h-[112px] w-full rounded-lg border border-hairline object-cover sm:h-[92px]"
                                />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {image.is_primary && (
                                      <span className="rounded-full bg-emerald px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-ivory">{L({ en: 'Primary', ar: 'رئيسية' })}</span>
                                    )}
                                    <span className="text-[10px] tabular-nums text-stone">{L({ en: 'Order', ar: 'الترتيب' })} {image.sort_order}</span>
                                    {typeof image.visible_in_gallery === 'boolean' && (
                                      <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[10.5px] text-ink">
                                        <input
                                          type="checkbox"
                                          checked={image.visible_in_gallery}
                                          disabled={!snap?.galleryFieldSupported || imageBusy}
                                          onChange={(event) => {
                                            const next = event.target.checked;
                                            void run(() => setGalleryVisibility(image.id, next), next ? L({ en: 'Image approved for the Gallery.', ar: 'تمت الموافقة على الصورة للمعرض.' }) : L({ en: 'Image removed from the Gallery.', ar: 'تمت إزالة الصورة من المعرض.' }));
                                          }}
                                          className="h-3.5 w-3.5 accent-emerald"
                                        />
                                        {L({ en: 'Show in Gallery', ar: 'إظهار في المعرض' })}
                                      </label>
                                    )}
                                    {typeof image.visible_in_gallery !== 'boolean' && (
                                      <span className="ml-auto text-[10px] text-stone">{L({ en: 'Gallery approval field not installed', ar: 'حقل الموافقة على المعرض غير مثبّت' })}</span>
                                    )}
                                  </div>
                                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                    <input
                                      defaultValue={image.alt_en ?? ''}
                                      placeholder={L({ en: 'Alt text — English', ar: 'النص البديل — الإنجليزية' })}
                                      aria-label={L({ en: 'Image alt text English', ar: 'النص البديل للصورة بالإنجليزية' })}
                                      onBlur={(event) => {
                                        if (event.target.value !== (image.alt_en ?? '')) {
                                          void run(() => updateProductImageMeta(image.id, { altEn: event.target.value }), L({ en: 'Image text saved.', ar: 'تم حفظ نص الصورة.' }));
                                        }
                                      }}
                                      className={field}
                                    />
                                    <input
                                      dir="rtl"
                                      defaultValue={image.alt_ar ?? ''}
                                      placeholder="النص البديل — العربية"
                                      aria-label={L({ en: 'Image alt text Arabic', ar: 'النص البديل للصورة بالعربية' })}
                                      onBlur={(event) => {
                                        if (event.target.value !== (image.alt_ar ?? '')) {
                                          void run(() => updateProductImageMeta(image.id, { altAr: event.target.value }), L({ en: 'Image text saved.', ar: 'تم حفظ نص الصورة.' }));
                                        }
                                      }}
                                      className={field}
                                    />
                                  </div>
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                    <button type="button" disabled={busy || index === 0} onClick={() => void moveImage(savedId, image.id, -1)} className={`${smallBtn} disabled:opacity-40`}>
                                      <ArrowUp className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Up', ar: 'أعلى' })}
                                    </button>
                                    <button type="button" disabled={busy || index === savedImages.length - 1} onClick={() => void moveImage(savedId, image.id, 1)} className={`${smallBtn} disabled:opacity-40`}>
                                      <ArrowDown className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Down', ar: 'أسفل' })}
                                    </button>
                                    {!image.is_primary && (
                                      <button type="button" disabled={busy} onClick={() => void run(() => setPrimaryImage(savedId, image.id), L({ en: 'Primary image set.', ar: 'تم تعيين الصورة الرئيسية.' }))} className={smallBtn}>
                                        <Star className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Set primary', ar: 'تعيين كرئيسية' })}
                                      </button>
                                    )}
                                    <label className={`${smallBtn} cursor-pointer`}>
                                      {L({ en: 'Replace', ar: 'استبدال' })}
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/avif"
                                        disabled={imageBusy}
                                        onChange={(event) => void replaceImage(image, event.target.files?.[0] ?? null)}
                                        className="sr-only"
                                      />
                                    </label>
                                    <button type="button" disabled={imageBusy} onClick={() => void removeImage(image)} className={`${smallBtn} text-terracotta`}>
                                      <Trash2 className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Delete', ar: 'حذف' })}
                                    </button>
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {editorTab === 'inventory' && (
                  <div className="space-y-4">
                    <label className="block max-w-sm">
                      <span className="field-label">{L({ en: 'Inventory mode', ar: 'وضع المخزون' })}</span>
                      <select value={form.inventoryMode} onChange={(event) => setForm({ ...form, inventoryMode: event.target.value as ProductInput['inventoryMode'] })} className={field}>
                        <option value="product">{L({ en: 'Product-level stock', ar: 'مخزون على مستوى المنتج' })}</option>
                        <option value="variant">{L({ en: 'Variant-level stock (Size)', ar: 'مخزون على مستوى المتغير (المقاس)' })}</option>
                      </select>
                      {!isNew && form.inventoryMode !== savedMode && (
                        <span className="mt-1 block text-[10px] text-terracotta">
                          {L({ en: 'Unpublish the product and set stock to zero before switching mode.', ar: 'ألغِ نشر المنتج واجعل المخزون صفرًا قبل تغيير الوضع.' })}
                        </span>
                      )}
                    </label>

                    {isNew || !savedId ? (
                      <p className="rounded-xl border border-dashed border-hairline bg-ivory/40 px-4 py-6 text-center text-[11.5px] leading-relaxed text-stone">
                        {L({ en: 'Save the product first. Then manage size variants and adjust stock through the approved inventory functions.', ar: 'احفظ المنتج أولًا. ثم أدر متغيرات المقاس وعدّل المخزون عبر دوال المخزون المعتمدة.' })}
                      </p>
                    ) : (
                      <>
                        {savedMode === 'variant' && (
                          <div className="rounded-xl border border-hairline p-3">
                            <h4 className="text-[12.5px] font-bold text-ink">{L({ en: 'Size variants', ar: 'متغيرات المقاس' })}</h4>
                            <p className="mt-0.5 text-[10.5px] text-stone">
                              {L({ en: 'Each active Size variant has its own stock count. Add small, medium or large; the SKU must be unique.', ar: 'لكل متغير مقاس مفعّل عدد مخزون خاص به. أضف صغيرًا أو متوسطًا أو كبيرًا؛ ويجب أن يكون رمز SKU فريدًا.' })}
                            </p>
                            <ul className="mt-2 space-y-1.5">
                              {savedVariants.map((variant) => (
                                <li key={variant.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ivory/60 px-3 py-2">
                                  <div>
                                    <p className="text-[11.5px] font-semibold text-ink">
                                      {variant.option_values?.size ?? '—'} · <span dir="ltr">{variant.sku}</span>
                                    </p>
                                    <p className="text-[10px] text-stone">{variant.active ? L({ en: 'Active', ar: 'نشط' }) : L({ en: 'Inactive', ar: 'غير نشط' })}</p>
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void run(() => setVariantActive(variant.id, !variant.active), variant.active ? L({ en: 'Variant deactivated.', ar: 'تم تعطيل المتغير.' }) : L({ en: 'Variant activated.', ar: 'تم تفعيل المتغير.' }))}
                                      className={smallBtn}
                                    >
                                      {variant.active ? L({ en: 'Deactivate', ar: 'تعطيل' }) : L({ en: 'Activate', ar: 'تفعيل' })}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        if (!window.confirm(L({ en: 'Delete this variant? Variants used by orders cannot be deleted.', ar: 'حذف هذا المتغير؟ لا يمكن حذف المتغيرات المستخدمة في الطلبات.' }))) return;
                                        void run(() => deleteVariant(variant.id), L({ en: 'Variant deleted.', ar: 'تم حذف المتغير.' }));
                                      }}
                                      className={`${smallBtn} text-terracotta`}
                                    >
                                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                            <div className="mt-2 grid gap-2 sm:grid-cols-[120px_1fr_auto]">
                              <select value={newVariantSize} onChange={(event) => setNewVariantSize(event.target.value as BirdSize)} className={field}>
                                <option value="small">{L({ en: 'Small', ar: 'صغير' })}</option>
                                <option value="medium">{L({ en: 'Medium', ar: 'متوسط' })}</option>
                                <option value="large">{L({ en: 'Large', ar: 'كبير' })}</option>
                              </select>
                              <input value={newVariantSku} onChange={(event) => setNewVariantSku(event.target.value)} placeholder={L({ en: 'Variant SKU', ar: 'رمز SKU للمتغير' })} className={field} />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void run(async () => {
                                  await addSizeVariant(savedId, newVariantSize, newVariantSku);
                                  setNewVariantSku('');
                                }, L({ en: 'Variant added.', ar: 'تمت إضافة المتغير.' }))}
                                className="rounded-full bg-emerald px-3 py-1.5 text-[10.5px] font-semibold text-ivory disabled:opacity-60"
                              >
                                {L({ en: 'Add variant', ar: 'إضافة متغير' })}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="rounded-xl border border-hairline p-3">
                          <h4 className="text-[12.5px] font-bold text-ink">
                            {savedIsLive ? L({ en: 'Availability stock', ar: 'مخزون التوفر' }) : L({ en: 'Stock', ar: 'المخزون' })} — {savedMode === 'variant' ? L({ en: 'variant level', ar: 'مستوى المتغير' }) : L({ en: 'product level', ar: 'مستوى المنتج' })}
                          </h4>
                          <p className="mt-0.5 text-[10.5px] text-stone">
                            {savedIsLive
                              ? L({ en: 'Live pets use product-level availability. Every change uses the approved database stock function and records an immutable movement.', ar: 'تستخدم الحيوانات الحية توفر المنتج نفسه. وكل تغيير يستخدم دالة المخزون المعتمدة في قاعدة البيانات ويسجّل حركة غير قابلة للتعديل.' })
                              : L({ en: 'Every change uses the approved database stock function and records an immutable movement.', ar: 'كل تغيير يستخدم دالة المخزون المعتمدة في قاعدة البيانات ويسجّل حركة غير قابلة للتعديل.' })}
                          </p>
                          <div className="mt-2 space-y-2">
                            {savedMode === 'variant' ? (
                              savedVariants.map((variant) => {
                                const inventory = snap?.inventory.find((item) => item.product_id === savedId && item.variant_id === variant.id);
                                return (
                                  <StockEditor
                                    key={variant.id}
                                    productId={savedId}
                                    variantId={variant.id}
                                    label={L({ en: `Size: ${variant.option_values?.size ?? variant.sku}`, ar: `المقاس: ${variant.option_values?.size ?? variant.sku}` })}
                                    stock={inventory?.quantity ?? 0}
                                    onDone={(message) => {
                                      void reload();
                                      void syncPublic();
                                      setNotice(message);
                                    }}
                                  />
                                );
                              })
                            ) : (
                              <StockEditor
                                productId={savedId}
                                variantId={null}
                                label={L({ en: 'Product stock', ar: 'مخزون المنتج' })}
                                stock={snap?.inventory.find((item) => item.product_id === savedId && item.variant_id == null)?.quantity ?? 0}
                                onDone={(message) => {
                                  void reload();
                                  void syncPublic();
                                  setNotice(message);
                                }}
                              />
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {editorTab === 'visibility' && (
                  <div className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="field-label">{L({ en: 'Publish status', ar: 'حالة النشر' })}</span>
                        <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as ProductInput['status'] })} className={field}>
                          <option value="draft">{L({ en: 'Draft', ar: 'مسودة' })}</option>
                          <option value="active">{L({ en: 'Published / active', ar: 'منشور / نشط' })}</option>
                          <option value="archived">{L({ en: 'Archived', ar: 'مؤرشف' })}</option>
                        </select>
                        <span className="mt-1 block text-[10px] text-stone">
                          {L({ en: 'Draft and archived items stay hidden from the storefront. Gallery images are approved separately in the Images tab.', ar: 'تبقى العناصر المسودة والمؤرشفة مخفية عن المتجر. وتُعتمد صور المعرض على حدة في تبويب الصور.' })}
                        </span>
                      </label>
                      <div className="rounded-xl border border-hairline bg-ivory/50 p-3">
                        <p className="field-label">{L({ en: 'Homepage & storefront', ar: 'الصفحة الرئيسية والمتجر' })}</p>
                        <div className="flex flex-wrap items-center gap-5">
                          <label className="flex items-center gap-2 text-[11.5px] text-ink">
                            <input type="checkbox" checked={form.featured} onChange={(event) => setForm({ ...form, featured: event.target.checked })} className="h-4 w-4 accent-emerald" />
                            {L({ en: 'Featured', ar: 'مميز' })}
                          </label>
                          <label className="flex items-center gap-2 text-[11.5px] text-ink">
                            <input type="checkbox" checked={form.curated} onChange={(event) => setForm({ ...form, curated: event.target.checked })} className="h-4 w-4 accent-emerald" />
                            {L({ en: 'Curated', ar: 'مختار بعناية' })}
                          </label>
                        </div>
                        <p className="mt-1.5 text-[10px] leading-relaxed text-stone">
                          {L({ en: 'Featured items can appear in the Home Featured section while Published.', ar: 'يمكن أن تظهر العناصر المميزة في قسم «المميزة» بالصفحة الرئيسية عندما تكون منشورة.' })}
                        </p>
                      </div>
                    </div>

                    <p className="rounded-xl border border-hairline bg-ivory/40 px-3 py-2 text-[10.5px] leading-relaxed text-stone">
                      {L({ en: 'Product SEO title and description are not part of the existing product form or save function, so they are left unchanged.', ar: 'عنوان ووصف محركات البحث للمنتج ليسا جزءًا من نموذج المنتج أو دالة الحفظ الحالية، لذلك تُركا دون تغيير.' })}
                    </p>

                    {!isNew && savedProduct && (
                      <div className="border-t border-hairline pt-4">
                        <p className="field-label">{L({ en: 'Existing product actions', ar: 'إجراءات المنتج الحالي' })}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {savedProduct.status !== 'active' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                if (savedImages.length === 0) {
                                  setEditorTab('images');
                                  setError(L({ en: 'Add at least one image before publishing this product.', ar: 'أضف صورة واحدة على الأقل قبل نشر هذا المنتج.' }));
                                  return;
                                }
                                void updateStatus('active', L({ en: 'Product published.', ar: 'تم نشر المنتج.' }));
                              }}
                              className="btn-outline px-3 py-2 text-[11px] disabled:opacity-50"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> {L({ en: 'Publish', ar: 'نشر' })}
                            </button>
                          )}
                          {savedProduct.status === 'active' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void updateStatus('draft', L({ en: 'Product unpublished.', ar: 'تم إلغاء نشر المنتج.' }))}
                              className="btn-outline px-3 py-2 text-[11px] disabled:opacity-50"
                            >
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> {L({ en: 'Unpublish', ar: 'إلغاء النشر' })}
                            </button>
                          )}
                          {savedProduct.status !== 'archived' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void updateStatus('archived', L({ en: 'Product archived.', ar: 'تمت أرشفة المنتج.' }))}
                              className="btn-outline px-3 py-2 text-[11px] disabled:opacity-50"
                            >
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" /> {L({ en: 'Archive', ar: 'أرشفة' })}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (!window.confirm(L({ en: 'Permanently delete this product, its image rows and Storage files? Products used by orders cannot be deleted.', ar: 'حذف هذا المنتج نهائيًا مع سجلات صوره وملفاته في التخزين؟ لا يمكن حذف المنتجات المستخدمة في الطلبات.' }))) return;
                              void run(async () => {
                                const result = await deleteProduct(savedProduct.id);
                                closeEditor(true);
                                if (result.warning) setNotice(localizeError(result.warning, { en: 'Product deleted.', ar: 'تم حذف المنتج.' }, L));
                              }, L({ en: 'Product deleted.', ar: 'تم حذف المنتج.' }));
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/35 px-3 py-2 text-[11px] font-semibold text-terracotta disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> {L({ en: 'Delete', ar: 'حذف' })}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-ivory/40 px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy} onClick={() => void submitProduct()} className="btn-primary px-4 py-2 text-[11px]">
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                    {busy ? L({ en: 'Saving…', ar: 'جارٍ الحفظ…' }) : isNew ? L({ en: 'Create product', ar: 'إنشاء المنتج' }) : L({ en: 'Save product', ar: 'حفظ المنتج' })}
                  </button>
                  <button type="button" disabled={busy} onClick={() => closeEditor()} className="btn-outline px-4 py-2 text-[11px] disabled:opacity-50">
                    {L({ en: 'Cancel', ar: 'إلغاء' })}
                  </button>
                </div>
                <span className="text-[10px] text-stone" role="status">
                  {hasUnsavedChanges ? L({ en: 'Unsaved changes', ar: 'تغييرات غير محفوظة' }) : L({ en: 'No unsaved changes', ar: 'لا توجد تغييرات غير محفوظة' })}
                </span>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-hairline bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={L({ en: 'Search items by name, SKU or ID', ar: 'ابحث في العناصر بالاسم أو SKU أو المعرّف' })}
                aria-label={L({ en: 'Search catalogue items', ar: 'البحث في عناصر الكتالوج' })}
                className="input-field max-w-xs !py-1.5 text-[11px]"
              />
              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value as CatalogueItemType | 'all')}
                aria-label={L({ en: 'Filter by item type', ar: 'التصفية حسب نوع العنصر' })}
                className="input-field w-auto !py-1.5 text-[11px]"
              >
                <option value="all">{L({ en: 'All item types', ar: 'جميع الأنواع' })}</option>
                {ITEM_TYPES.map((type) => (
                  <option key={type} value={type}>{L(ITEM_TYPE_LABELS[type])}</option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                aria-label={L({ en: 'Filter by category', ar: 'التصفية حسب التصنيف' })}
                className="input-field w-auto !py-1.5 text-[11px]"
              >
                <option value="all">{L({ en: 'All categories', ar: 'جميع التصنيفات' })}</option>
                {(snap?.categories ?? []).map((category) => (
                  <option key={category.id} value={category.id}>{category.name_en}</option>
                ))}
              </select>
              <span className="text-[10.5px] text-stone">{visibleProducts.length}/{products.length}</span>
            </div>

            {loading && products.length === 0 ? (
              <p className="mt-3 text-[11.5px] text-stone">{L({ en: 'Loading…', ar: 'جارٍ التحميل…' })}</p>
            ) : visibleProducts.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-hairline px-4 py-6 text-center text-[11.5px] leading-relaxed text-stone">
                {L({ en: 'No catalogue items match these filters. The storefront keeps using the shipped catalogue until the first item is published.', ar: 'لا توجد عناصر في الكتالوج تطابق هذه المرشحات. ويستمر المتجر في استخدام الكتالوج الأصلي حتى يُنشر أول عنصر.' })}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-hairline">
                {visibleProducts.map((product) => {
                  const image = imagesFor(product.id)[0];
                  const productType = normaliseItemType(
                    itemTypeFromRow({ product_type: product.product_type, species_group: product.species_group }),
                  );
                  const statusTone = product.status === 'active'
                    ? 'bg-emerald-mist text-emerald'
                    : product.status === 'archived'
                      ? 'bg-stone/10 text-stone'
                      : 'bg-gold/20 text-gold-ink';
                  return (
                    <li key={product.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg border border-hairline bg-sand">
                        {image ? <img src={image.url} alt="" className="h-full w-full object-cover" /> : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-semibold text-ink">{product.name_en}</p>
                        <p className="mt-0.5 text-[10px] text-stone" dir="ltr">
                          {product.id} · {product.sku} · {L({ en: `SAR ${Number(product.regular_price).toFixed(2)} · ${product.inventory_tracking_mode === 'variant' ? 'variant stock' : 'product stock'}`, ar: `${Number(product.regular_price).toFixed(2)} ر.س · ${product.inventory_tracking_mode === 'variant' ? 'مخزون المتغيرات' : 'مخزون المنتج'}` })}
                        </p>
                        <p className="mt-0.5 text-[10px] font-medium text-emerald">{L(ITEM_TYPE_LABELS[productType])}</p>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] ${statusTone}`}>
                        {statusLabel(product.status)}
                      </span>
                      <button type="button" onClick={() => startEdit(product)} className={smallBtn}>
                        <Pencil className="h-3 w-3" aria-hidden="true" /> {L({ en: 'Edit', ar: 'تعديل' })}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
      {catalog.loading && (
        <p className="text-[10px] text-stone">{L({ en: 'Refreshing the public catalogue…', ar: 'جارٍ تحديث الكتالوج العام…' })}</p>
      )}
    </section>
  );
}
