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

const field = 'input-field !py-1.5 text-[11.5px]';
const area = 'input-field min-h-[64px] !py-1.5 text-[11.5px]';
const smallBtn = 'inline-flex min-h-[30px] items-center justify-center gap-1 rounded-full border border-hairline px-2.5 py-1 text-[10px] font-semibold';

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

const EDITOR_TABS: Array<{ id: EditorTab; label: string; icon: typeof FileText }> = [
  { id: 'basic', label: 'Basic Details', icon: FileText },
  { id: 'images', label: 'Images', icon: ImageIcon },
  { id: 'inventory', label: 'Variants & Inventory', icon: Boxes },
  { id: 'visibility', label: 'SEO & Visibility', icon: Eye },
];

const DISCARD_MESSAGE = 'Discard unsaved changes?';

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

  const apply = async () => {
    setError('');
    const value = Number(delta);
    if (!Number.isInteger(value) || value === 0) {
      setError('Enter a non-zero whole number.');
      return;
    }
    if (reason.trim().length < 2) {
      setError('Reason is required.');
      return;
    }
    setBusy(true);
    try {
      const result = await adjustStock(productId, variantId, value, reason);
      setDelta('');
      setReason('');
      onDone(`${label}: stock ${result.previousQuantity} → ${result.newQuantity} (${result.movementType}).`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Stock change failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-hairline bg-ivory/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11.5px] font-semibold text-ink">{label}</p>
        <span className="rounded-full bg-sand px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-emerald">
          On hand: {stock}
        </span>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-[90px_1fr_auto]">
        <input
          type="number"
          step={1}
          value={delta}
          onChange={(event) => setDelta(event.target.value)}
          placeholder="+/- qty"
          aria-label={`${label} stock change`}
          className={field}
        />
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Reason, e.g. stock count"
          aria-label={`${label} reason`}
          className={field}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void apply()}
          className="rounded-full bg-emerald px-3 py-1.5 text-[10.5px] font-semibold text-ivory disabled:opacity-60"
        >
          {busy ? <Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden="true" /> : null}
          Adjust stock
        </button>
      </div>
      {error && <p className="mt-1.5 text-[10px] text-terracotta">{error}</p>}
    </div>
  );
}

export default function ProductManager() {
  const { L } = useLocale();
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
      setError(cause instanceof Error ? cause.message : 'Could not load the catalogue.');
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
      setError(cause instanceof Error ? cause.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }, [reload, syncPublic]);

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

  const confirmDiscard = () => !hasUnsavedChanges || window.confirm(DISCARD_MESSAGE);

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
      setError('English product name is required.');
      return;
    }
    if (!form.categoryId) {
      setEditorTab('basic');
      setError('Choose a category.');
      return;
    }
    if (!form.sku.trim()) {
      setEditorTab('basic');
      setError('SKU is required.');
      return;
    }
    if (form.status === 'active') {
      const imageCount = savedId ? imagesFor(savedId).length : 0;
      if (imageCount === 0) {
        setEditorTab('images');
        setError('Add at least one image before publishing this product.');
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
      }, wasNew ? 'Product created.' : 'Product saved.');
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
      setNotice('Image uploaded.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Image upload failed.');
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
      setNotice('Image replaced.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Image replacement failed.');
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
    await run(() => reorderProductImages(productId, next.map((image) => image.id)), 'Image order saved.');
  };

  const removeImage = async (image: AdminImageRow) => {
    if (imageBusy) return;
    if (
      !window.confirm(
        'Remove this image from the product? If another product uses the same file, the file is kept.',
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
      setNotice(result.warning ?? 'Image deleted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Image delete failed.');
    } finally {
      setImageBusy(false);
    }
  };

  if (!snap && loading) {
    return (
      <p className="flex items-center gap-2 rounded-2xl border border-hairline bg-white p-4 text-[11.5px] text-stone">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Loading catalogue…
      </p>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Catalogue</p>
          <h2 className="mt-1 text-[20px] font-bold text-emerald">Catalogue manager</h2>
          <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">
            Add and edit every catalogue item in one place: Birds, Tortoises, Aquarium Fish, Other Live Pets and
            ordinary Products. Published items appear automatically in Shop; Birds also appear on the Birds page,
            featured items on Home, and the newest items in Latest Arrivals. Stock changes use the approved
            inventory functions only.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void reload()} disabled={loading || busy} className="btn-outline px-3 py-2 text-[11px]">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button type="button" onClick={startNew} disabled={busy} className="btn-primary px-4 py-2 text-[11px]">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add new item
          </button>
        </div>
      </div>

      {(error || catalog.error) && (
        <div role="alert" className="rounded-xl border border-terracotta/35 bg-terracotta/5 px-4 py-2.5 text-[11.5px] text-terracotta">
          <p>{error || catalog.error}</p>
          {catalog.error && (
            <p className="mt-1 text-[10px] text-stone">
              Catalogue source: {catalog.source === 'static' ? 'local fallback' : 'live database'}.
              {catalog.fallbackReason ? ` Fallback: ${catalog.fallbackReason}.` : ''}
            </p>
          )}
          {catalog.error && (
            <button type="button" onClick={() => void refreshCatalog()} disabled={catalog.loading} className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-terracotta/35 px-3 py-1.5 font-semibold disabled:opacity-50">
              <RefreshCw className={`h-3 w-3 ${catalog.loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Retry public catalogue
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
          Products ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`rounded-full px-4 py-2 text-[11px] font-semibold ${tab === 'categories' ? 'bg-emerald text-ivory' : 'border border-hairline bg-white text-stone'}`}
        >
          <FolderPlus className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
          Categories ({snap?.categories.length ?? 0})
        </button>
      </div>

      {tab === 'categories' && snap && (
        <div className="rounded-2xl border border-hairline bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-ink">Categories</h3>
            <button
              type="button"
              onClick={() => setCatForm({ nameEn: '', nameAr: '', visible: true, sortOrder: snap.categories.length + 1 })}
              className="btn-outline px-3 py-1.5 text-[10.5px]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              New category
            </button>
          </div>

          {catForm && (
            <div className="mt-3 grid items-end gap-2 rounded-xl border border-hairline bg-ivory/50 p-3 sm:grid-cols-[1fr_1fr_90px_auto_auto]">
              <label className="block">
                <span className="field-label">English name</span>
                <input value={catForm.nameEn} onChange={(event) => setCatForm({ ...catForm, nameEn: event.target.value })} className={field} />
              </label>
              <label className="block">
                <span className="field-label">Arabic name</span>
                <input dir="rtl" value={catForm.nameAr} onChange={(event) => setCatForm({ ...catForm, nameAr: event.target.value })} className={field} />
              </label>
              <label className="block">
                <span className="field-label">Order</span>
                <input type="number" value={catForm.sortOrder} onChange={(event) => setCatForm({ ...catForm, sortOrder: Number(event.target.value) || 0 })} className={field} />
              </label>
              <label className="flex items-center gap-2 pb-2 text-[11px] text-ink">
                <input type="checkbox" checked={catForm.visible} onChange={(event) => setCatForm({ ...catForm, visible: event.target.checked })} className="h-4 w-4 accent-emerald" />
                Visible
              </label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(async () => {
                    await saveCategory(catForm);
                    setCatForm(null);
                  }, 'Category saved.')}
                  className="btn-primary px-3 py-1.5 text-[10.5px]"
                >
                  Save
                </button>
                <button type="button" onClick={() => setCatForm(null)} className="btn-outline px-3 py-1.5 text-[10.5px]">
                  Cancel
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
                    {category.id} · order {category.sort_order} · {category.archived_at ? 'Archived' : category.visible ? 'Visible' : 'Hidden'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCatForm({ id: category.id, nameEn: category.name_en, nameAr: category.name_ar ?? '', visible: category.visible, sortOrder: category.sort_order })}
                    className={smallBtn}
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => setCategoryArchived(category.id, !category.archived_at), category.archived_at ? 'Category restored.' : 'Category archived.')}
                    className={smallBtn}
                  >
                    <Archive className="h-3 w-3" aria-hidden="true" /> {category.archived_at ? 'Restore' : 'Archive'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm('Delete this category? Categories used by products cannot be deleted.')) return;
                      void run(() => deleteCategory(category.id), 'Category deleted.');
                    }}
                    className={`${smallBtn} text-terracotta`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" /> Delete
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
                    {isNew ? 'New catalogue item' : `Edit: ${form.nameEn || form.id}`}
                  </h3>
                  <p className="mt-0.5 text-[10px] text-stone">
                    {savedProduct ? `Status: ${savedProduct.status}` : 'Not saved yet'}
                    {hasUnsavedChanges ? ' · Unsaved changes' : ''}
                  </p>
                </div>
                <button type="button" onClick={() => closeEditor()} disabled={busy} className="btn-outline px-3 py-1.5 text-[10.5px] disabled:opacity-50">
                  Cancel
                </button>
              </div>

              {error && (
                <p role="alert" className="mx-4 mt-3 rounded-xl border border-terracotta/35 bg-terracotta/5 px-3 py-2 text-[11px] leading-relaxed text-terracotta sm:mx-5">
                  {error}
                </p>
              )}

              <div
                role="tablist"
                aria-label="Product editor sections"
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
                      {entry.label}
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
                      <span className="field-label">Item type *</span>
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
                        Birds, tortoises, aquarium fish and other live pets are live-pet types. Accessories, food and
                        habitats stay under Product. Live pets use product-level availability, never size variants.
                      </span>
                    </label>
                    <label className="block">
                      <span className="field-label">Product ID / URL slug</span>
                      <input
                        dir="ltr"
                        value={form.id}
                        disabled={!isNew}
                        onChange={(event) => setForm({ ...form, id: suggestedProductId(event.target.value) })}
                        placeholder="e.g. olive-wood-ladder"
                        className={field}
                      />
                      <span className="mt-1 block text-[10px] text-stone">Lowercase letters, numbers and hyphens. This cannot change after creation.</span>
                    </label>
                    <label className="block">
                      <span className="field-label">SKU *</span>
                      <input dir="ltr" value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} className={field} />
                    </label>

                    <label className="block">
                      <span className="field-label">English name *</span>
                      <input value={form.nameEn} onChange={(event) => setForm({ ...form, nameEn: event.target.value })} className={field} />
                    </label>
                    <label className="block">
                      <span className="field-label">Arabic name</span>
                      <input dir="rtl" value={form.nameAr} onChange={(event) => setForm({ ...form, nameAr: event.target.value })} className={field} />
                    </label>

                    <label className="block">
                      <span className="field-label">Category *</span>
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
                      <span className="field-label">Regular price (SAR)</span>
                      <input type="number" min={0} step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: Number(event.target.value) || 0 })} className={field} />
                    </label>
                    <label className="block">
                      <span className="field-label">Compare-at price (optional)</span>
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
                          <span className="field-label">Species group (optional)</span>
                          <select value={form.speciesGroup} onChange={(event) => setForm({ ...form, speciesGroup: event.target.value })} className={field}>
                            <option value="">None</option>
                            <option value="aquarium-fish">Aquarium fish</option>
                            <option value="tortoises">Tortoises</option>
                            <option value="accessories">Accessories</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="field-label">Accessory group (optional)</span>
                          <select value={form.accessoryGroup} onChange={(event) => setForm({ ...form, accessoryGroup: event.target.value })} className={field}>
                            <option value="">None</option>
                            <option value="birds">Birds</option>
                            <option value="aquarium">Aquarium</option>
                            <option value="tortoises">Tortoises</option>
                          </select>
                        </label>
                      </>
                    ) : (
                      <div className="rounded-xl border border-hairline bg-ivory/50 px-3 py-2.5 text-[10.5px] leading-relaxed text-stone sm:col-span-2">
                        Live pet saved under <strong className="font-semibold text-ink">{L(ITEM_TYPE_LABELS[form.itemType])}</strong>.
                        Availability uses product-level stock so each animal is one countable item, never a size variant.
                      </div>
                    )}

                    <label className="block sm:col-span-2">
                      <span className="field-label">Short description — English</span>
                      <textarea value={form.shortEn} onChange={(event) => setForm({ ...form, shortEn: event.target.value })} className={area} />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="field-label">Short description — Arabic</span>
                      <textarea dir="rtl" value={form.shortAr} onChange={(event) => setForm({ ...form, shortAr: event.target.value })} className={area} />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="field-label">Full description — English</span>
                      <textarea value={form.descEn} onChange={(event) => setForm({ ...form, descEn: event.target.value })} className={area} />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="field-label">Full description — Arabic</span>
                      <textarea dir="rtl" value={form.descAr} onChange={(event) => setForm({ ...form, descAr: event.target.value })} className={area} />
                    </label>

                    {form.itemType !== 'product' && (
                      <div className="rounded-2xl border border-hairline bg-ivory/40 p-3 sm:col-span-2 sm:p-4">
                        <h4 className="text-[12.5px] font-bold text-ink">
                          Live pet profile — {L(ITEM_TYPE_LABELS[form.itemType])}
                        </h4>
                        <p className="mt-0.5 text-[10.5px] leading-relaxed text-stone">
                          Only fill details you can confirm. Empty fields are not shown as claims.
                        </p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          {(form.itemType === 'bird' || form.itemType === 'tortoise' || form.itemType === 'aquarium-fish' || form.itemType === 'other-live-pet') && (
                            <label className="block">
                              <span className="field-label">{form.itemType === 'bird' ? 'Species / family *' : 'Species / type'}</span>
                              {form.itemType === 'bird' ? (
                                <select value={form.live.family} onChange={(event) => setForm({ ...form, live: { ...form.live, family: event.target.value } })} className={field}>
                                  <option value="">Choose a family</option>
                                  {BIRD_FAMILIES.map((family) => (
                                    <option key={family} value={family}>{familyLabels[family as keyof typeof familyLabels]?.en ?? family}</option>
                                  ))}
                                </select>
                              ) : (
                                <input value={form.live.species} onChange={(event) => setForm({ ...form, live: { ...form.live, species: event.target.value } })} className={field} placeholder={form.itemType === 'tortoise' ? 'e.g. Greek tortoise' : form.itemType === 'aquarium-fish' ? 'e.g. Guppy' : 'e.g. Rabbit'} />
                              )}
                            </label>
                          )}

                          {form.itemType === 'bird' && (
                            <>
                              <label className="block">
                                <span className="field-label">Scientific / Latin name (optional)</span>
                                <input dir="ltr" value={form.live.latinName} onChange={(event) => setForm({ ...form, live: { ...form.live, latinName: event.target.value } })} className={field} />
                              </label>
                              <label className="block">
                                <span className="field-label">Size</span>
                                <select value={form.live.size} onChange={(event) => setForm({ ...form, live: { ...form.live, size: event.target.value } })} className={field}>
                                  {BIRD_SIZES.map((size) => (
                                    <option key={size} value={size}>{birdSizeLabels[size as keyof typeof birdSizeLabels]?.en ?? size}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">Age or age range (if supplied)</span>
                                <input value={form.live.ageLabel} onChange={(event) => setForm({ ...form, live: { ...form.live, ageLabel: event.target.value } })} className={field} placeholder="e.g. 2 years" />
                              </label>
                              <label className="block">
                                <span className="field-label">Temperament</span>
                                <select value={form.live.temperament} onChange={(event) => setForm({ ...form, live: { ...form.live, temperament: event.target.value } })} className={field}>
                                  {BIRD_TEMPERAMENTS.map((value) => (
                                    <option key={value} value={value}>{temperamentLabels[value as keyof typeof temperamentLabels]?.en ?? value}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">Vocal ability</span>
                                <select value={form.live.vocal} onChange={(event) => setForm({ ...form, live: { ...form.live, vocal: event.target.value } })} className={field}>
                                  {BIRD_VOCALS.map((value) => (
                                    <option key={value} value={value}>{vocalLabels[value as keyof typeof vocalLabels]?.en ?? value}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">Lifespan (optional)</span>
                                <input value={form.live.lifespan} onChange={(event) => setForm({ ...form, live: { ...form.live, lifespan: event.target.value } })} className={field} placeholder="e.g. 50–60 years" />
                              </label>
                              <label className="block">
                                <span className="field-label">Origin / native range (optional)</span>
                                <input value={form.live.origin} onChange={(event) => setForm({ ...form, live: { ...form.live, origin: event.target.value } })} className={field} />
                              </label>
                              <label className="block">
                                <span className="field-label">Minimum habitat (for matching)</span>
                                <input value={form.live.minHabitat} onChange={(event) => setForm({ ...form, live: { ...form.live, minHabitat: event.target.value } })} className={field} placeholder="e.g. An 80 cm habitat with daily out-of-cage time" />
                              </label>
                              <label className="block">
                                <span className="field-label">Budget tier (for matching)</span>
                                <select value={form.live.tier} onChange={(event) => setForm({ ...form, live: { ...form.live, tier: event.target.value } })} className={field}>
                                  {BIRD_TIERS.map((tier) => (
                                    <option key={tier} value={tier}>{tier}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">Noise level (1–5, for matching)</span>
                                <select value={form.live.noiseLevel} onChange={(event) => setForm({ ...form, live: { ...form.live, noiseLevel: event.target.value } })} className={field}>
                                  {['1', '2', '3', '4', '5'].map((level) => <option key={level} value={level}>{level}</option>)}
                                </select>
                              </label>
                              <label className="block">
                                <span className="field-label">Talking level (1–5, for matching)</span>
                                <select value={form.live.talkLevel} onChange={(event) => setForm({ ...form, live: { ...form.live, talkLevel: event.target.value } })} className={field}>
                                  {['1', '2', '3', '4', '5'].map((level) => <option key={level} value={level}>{level}</option>)}
                                </select>
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">Temperament note (optional)</span>
                                <textarea value={form.live.temperamentNote} onChange={(event) => setForm({ ...form, live: { ...form.live, temperamentNote: event.target.value } })} className={area} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">Diet (optional)</span>
                                <textarea value={form.live.diet} onChange={(event) => setForm({ ...form, live: { ...form.live, diet: event.target.value } })} className={area} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">Care (optional)</span>
                                <textarea value={form.live.care} onChange={(event) => setForm({ ...form, live: { ...form.live, care: event.target.value } })} className={area} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">Health notes (optional — only verified facts)</span>
                                <textarea value={form.live.health} onChange={(event) => setForm({ ...form, live: { ...form.live, health: event.target.value } })} className={area} />
                              </label>
                              <label className="block sm:col-span-2">
                                <span className="field-label">Traits (optional, comma separated)</span>
                                <input value={form.live.traits} onChange={(event) => setForm({ ...form, live: { ...form.live, traits: event.target.value } })} className={field} />
                              </label>
                            </>
                          )}

                          {form.itemType === 'tortoise' && (
                            <>
                              <label className="block">
                                <span className="field-label">Age or size (if supplied)</span>
                                <input value={form.live.ageLabel} onChange={(event) => setForm({ ...form, live: { ...form.live, ageLabel: event.target.value } })} className={field} placeholder="e.g. Juvenile · 10 cm" />
                              </label>
                              <label className="block">
                                <span className="field-label">Availability</span>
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
                                <span className="field-label">Size</span>
                                <input value={form.live.sizeText} onChange={(event) => setForm({ ...form, live: { ...form.live, sizeText: event.target.value } })} className={field} placeholder="e.g. 4–5 cm" />
                              </label>
                              <label className="block">
                                <span className="field-label">Quantity / batch availability</span>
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
                              <span className="field-label">Availability</span>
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
                            Birds are inquiry-only. Every Bird appears on the Birds page and in the Shop Birds tab when Published.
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
                        Save the product first. Then upload images, choose the primary image and reorder the gallery here.
                      </p>
                    ) : (
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="flex items-center gap-1.5 text-[12.5px] font-bold text-ink">
                              <ImageIcon className="h-3.5 w-3.5 text-emerald" aria-hidden="true" />
                              Images ({savedImages.length})
                            </h4>
                            <p className="mt-0.5 text-[10.5px] text-stone">
                              JPEG, PNG, WebP or AVIF up to 5 MB. The primary image is shown first. Gallery images are
                              hidden until you approve them.
                            </p>
                          </div>
                          <label className={`${smallBtn} cursor-pointer bg-emerald text-ivory ${imageBusy ? 'opacity-60' : ''}`}>
                            {imageBusy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Upload className="h-3 w-3" aria-hidden="true" />}
                            Upload image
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
                            Gallery approval is unavailable until the additive migration 20261217090000_catalog_gallery_and_admin.sql
                            is approved and applied. New images stay out of the Gallery.
                          </p>
                        )}

                        {savedImages.length === 0 ? (
                          <p className="mt-3 rounded-xl border border-dashed border-hairline bg-ivory/40 px-4 py-5 text-center text-[11px] text-stone">
                            No images yet. Upload the first image to make it the primary image.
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
                                      <span className="rounded-full bg-emerald px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-ivory">Primary</span>
                                    )}
                                    <span className="text-[10px] tabular-nums text-stone">Order {image.sort_order}</span>
                                    {typeof image.visible_in_gallery === 'boolean' && (
                                      <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[10.5px] text-ink">
                                        <input
                                          type="checkbox"
                                          checked={image.visible_in_gallery}
                                          disabled={!snap?.galleryFieldSupported || imageBusy}
                                          onChange={(event) => {
                                            const next = event.target.checked;
                                            void run(() => setGalleryVisibility(image.id, next), next ? 'Image approved for the Gallery.' : 'Image removed from the Gallery.');
                                          }}
                                          className="h-3.5 w-3.5 accent-emerald"
                                        />
                                        Show in Gallery
                                      </label>
                                    )}
                                    {typeof image.visible_in_gallery !== 'boolean' && (
                                      <span className="ml-auto text-[10px] text-stone">Gallery approval field not installed</span>
                                    )}
                                  </div>
                                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                    <input
                                      defaultValue={image.alt_en ?? ''}
                                      placeholder="Alt text — English"
                                      aria-label="Image alt text English"
                                      onBlur={(event) => {
                                        if (event.target.value !== (image.alt_en ?? '')) {
                                          void run(() => updateProductImageMeta(image.id, { altEn: event.target.value }), 'Image text saved.');
                                        }
                                      }}
                                      className={field}
                                    />
                                    <input
                                      dir="rtl"
                                      defaultValue={image.alt_ar ?? ''}
                                      placeholder="النص البديل — العربية"
                                      aria-label="Image alt text Arabic"
                                      onBlur={(event) => {
                                        if (event.target.value !== (image.alt_ar ?? '')) {
                                          void run(() => updateProductImageMeta(image.id, { altAr: event.target.value }), 'Image text saved.');
                                        }
                                      }}
                                      className={field}
                                    />
                                  </div>
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                    <button type="button" disabled={busy || index === 0} onClick={() => void moveImage(savedId, image.id, -1)} className={`${smallBtn} disabled:opacity-40`}>
                                      <ArrowUp className="h-3 w-3" aria-hidden="true" /> Up
                                    </button>
                                    <button type="button" disabled={busy || index === savedImages.length - 1} onClick={() => void moveImage(savedId, image.id, 1)} className={`${smallBtn} disabled:opacity-40`}>
                                      <ArrowDown className="h-3 w-3" aria-hidden="true" /> Down
                                    </button>
                                    {!image.is_primary && (
                                      <button type="button" disabled={busy} onClick={() => void run(() => setPrimaryImage(savedId, image.id), 'Primary image set.')} className={smallBtn}>
                                        <Star className="h-3 w-3" aria-hidden="true" /> Set primary
                                      </button>
                                    )}
                                    <label className={`${smallBtn} cursor-pointer`}>
                                      Replace
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp,image/avif"
                                        disabled={imageBusy}
                                        onChange={(event) => void replaceImage(image, event.target.files?.[0] ?? null)}
                                        className="sr-only"
                                      />
                                    </label>
                                    <button type="button" disabled={imageBusy} onClick={() => void removeImage(image)} className={`${smallBtn} text-terracotta`}>
                                      <Trash2 className="h-3 w-3" aria-hidden="true" /> Delete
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
                      <span className="field-label">Inventory mode</span>
                      <select value={form.inventoryMode} onChange={(event) => setForm({ ...form, inventoryMode: event.target.value as ProductInput['inventoryMode'] })} className={field}>
                        <option value="product">Product-level stock</option>
                        <option value="variant">Variant-level stock (Size)</option>
                      </select>
                      {!isNew && form.inventoryMode !== savedMode && (
                        <span className="mt-1 block text-[10px] text-terracotta">
                          Unpublish the product and set stock to zero before switching mode.
                        </span>
                      )}
                    </label>

                    {isNew || !savedId ? (
                      <p className="rounded-xl border border-dashed border-hairline bg-ivory/40 px-4 py-6 text-center text-[11.5px] leading-relaxed text-stone">
                        Save the product first. Then manage size variants and adjust stock through the approved inventory functions.
                      </p>
                    ) : (
                      <>
                        {savedMode === 'variant' && (
                          <div className="rounded-xl border border-hairline p-3">
                            <h4 className="text-[12.5px] font-bold text-ink">Size variants</h4>
                            <p className="mt-0.5 text-[10.5px] text-stone">
                              Each active Size variant has its own stock count. Add small, medium or large; the SKU must be unique.
                            </p>
                            <ul className="mt-2 space-y-1.5">
                              {savedVariants.map((variant) => (
                                <li key={variant.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ivory/60 px-3 py-2">
                                  <div>
                                    <p className="text-[11.5px] font-semibold text-ink">
                                      {variant.option_values?.size ?? '—'} · <span dir="ltr">{variant.sku}</span>
                                    </p>
                                    <p className="text-[10px] text-stone">{variant.active ? 'Active' : 'Inactive'}</p>
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void run(() => setVariantActive(variant.id, !variant.active), variant.active ? 'Variant deactivated.' : 'Variant activated.')}
                                      className={smallBtn}
                                    >
                                      {variant.active ? 'Deactivate' : 'Activate'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        if (!window.confirm('Delete this variant? Variants used by orders cannot be deleted.')) return;
                                        void run(() => deleteVariant(variant.id), 'Variant deleted.');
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
                                <option value="small">Small</option>
                                <option value="medium">Medium</option>
                                <option value="large">Large</option>
                              </select>
                              <input value={newVariantSku} onChange={(event) => setNewVariantSku(event.target.value)} placeholder="Variant SKU" className={field} />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void run(async () => {
                                  await addSizeVariant(savedId, newVariantSize, newVariantSku);
                                  setNewVariantSku('');
                                }, 'Variant added.')}
                                className="rounded-full bg-emerald px-3 py-1.5 text-[10.5px] font-semibold text-ivory disabled:opacity-60"
                              >
                                Add variant
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="rounded-xl border border-hairline p-3">
                          <h4 className="text-[12.5px] font-bold text-ink">
                            {savedIsLive ? 'Availability stock' : 'Stock'} — {savedMode === 'variant' ? 'variant level' : 'product level'}
                          </h4>
                          <p className="mt-0.5 text-[10.5px] text-stone">
                            {savedIsLive
                              ? 'Live pets use product-level availability. Every change uses the approved database stock function and records an immutable movement.'
                              : 'Every change uses the approved database stock function and records an immutable movement.'}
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
                                    label={`Size: ${variant.option_values?.size ?? variant.sku}`}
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
                                label="Product stock"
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
                        <span className="field-label">Publish status</span>
                        <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as ProductInput['status'] })} className={field}>
                          <option value="draft">Draft</option>
                          <option value="active">Published / active</option>
                          <option value="archived">Archived</option>
                        </select>
                        <span className="mt-1 block text-[10px] text-stone">
                          Draft and archived items stay hidden from the storefront. Gallery images are approved separately in the Images tab.
                        </span>
                      </label>
                      <div className="rounded-xl border border-hairline bg-ivory/50 p-3">
                        <p className="field-label">Homepage &amp; storefront</p>
                        <div className="flex flex-wrap items-center gap-5">
                          <label className="flex items-center gap-2 text-[11.5px] text-ink">
                            <input type="checkbox" checked={form.featured} onChange={(event) => setForm({ ...form, featured: event.target.checked })} className="h-4 w-4 accent-emerald" />
                            Featured
                          </label>
                          <label className="flex items-center gap-2 text-[11.5px] text-ink">
                            <input type="checkbox" checked={form.curated} onChange={(event) => setForm({ ...form, curated: event.target.checked })} className="h-4 w-4 accent-emerald" />
                            Curated
                          </label>
                        </div>
                        <p className="mt-1.5 text-[10px] leading-relaxed text-stone">
                          Featured items can appear in the Home Featured section while Published.
                        </p>
                      </div>
                    </div>

                    <p className="rounded-xl border border-hairline bg-ivory/40 px-3 py-2 text-[10.5px] leading-relaxed text-stone">
                      Product SEO title and description are not part of the existing product form or save function, so they are left unchanged.
                    </p>

                    {!isNew && savedProduct && (
                      <div className="border-t border-hairline pt-4">
                        <p className="field-label">Existing product actions</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {savedProduct.status !== 'active' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                if (savedImages.length === 0) {
                                  setEditorTab('images');
                                  setError('Add at least one image before publishing this product.');
                                  return;
                                }
                                void updateStatus('active', 'Product published.');
                              }}
                              className="btn-outline px-3 py-2 text-[11px] disabled:opacity-50"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Publish
                            </button>
                          )}
                          {savedProduct.status === 'active' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void updateStatus('draft', 'Product unpublished.')}
                              className="btn-outline px-3 py-2 text-[11px] disabled:opacity-50"
                            >
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Unpublish
                            </button>
                          )}
                          {savedProduct.status !== 'archived' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void updateStatus('archived', 'Product archived.')}
                              className="btn-outline px-3 py-2 text-[11px] disabled:opacity-50"
                            >
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" /> Archive
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (!window.confirm('Permanently delete this product, its image rows and Storage files? Products used by orders cannot be deleted.')) return;
                              void run(async () => {
                                const result = await deleteProduct(savedProduct.id);
                                closeEditor(true);
                                if (result.warning) setNotice(result.warning);
                              }, 'Product deleted.');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/35 px-3 py-2 text-[11px] font-semibold text-terracotta disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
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
                    {busy ? 'Saving…' : isNew ? 'Create product' : 'Save product'}
                  </button>
                  <button type="button" disabled={busy} onClick={() => closeEditor()} className="btn-outline px-4 py-2 text-[11px] disabled:opacity-50">
                    Cancel
                  </button>
                </div>
                <span className="text-[10px] text-stone" role="status">
                  {hasUnsavedChanges ? 'Unsaved changes' : 'No unsaved changes'}
                </span>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-hairline bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search items by name, SKU or ID"
                aria-label="Search catalogue items"
                className="input-field max-w-xs !py-1.5 text-[11px]"
              />
              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value as CatalogueItemType | 'all')}
                aria-label="Filter by item type"
                className="input-field w-auto !py-1.5 text-[11px]"
              >
                <option value="all">All item types</option>
                {ITEM_TYPES.map((type) => (
                  <option key={type} value={type}>{L(ITEM_TYPE_LABELS[type])}</option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                aria-label="Filter by category"
                className="input-field w-auto !py-1.5 text-[11px]"
              >
                <option value="all">All categories</option>
                {(snap?.categories ?? []).map((category) => (
                  <option key={category.id} value={category.id}>{category.name_en}</option>
                ))}
              </select>
              <span className="text-[10.5px] text-stone">{visibleProducts.length}/{products.length}</span>
            </div>

            {loading && products.length === 0 ? (
              <p className="mt-3 text-[11.5px] text-stone">Loading…</p>
            ) : visibleProducts.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-hairline px-4 py-6 text-center text-[11.5px] leading-relaxed text-stone">
                No catalogue items match these filters. The storefront keeps using the shipped catalogue until the first
                item is published.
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
                          {product.id} · {product.sku} · SAR {Number(product.regular_price).toFixed(2)} · {product.inventory_tracking_mode === 'variant' ? 'variant stock' : 'product stock'}
                        </p>
                        <p className="mt-0.5 text-[10px] font-medium text-emerald">{L(ITEM_TYPE_LABELS[productType])}</p>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.1em] ${statusTone}`}>
                        {product.status}
                      </span>
                      <button type="button" onClick={() => startEdit(product)} className={smallBtn}>
                        <Pencil className="h-3 w-3" aria-hidden="true" /> Edit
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
        <p className="text-[10px] text-stone">Refreshing the public catalogue…</p>
      )}
    </section>
  );
}
