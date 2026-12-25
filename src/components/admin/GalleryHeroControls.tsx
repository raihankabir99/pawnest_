import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import type { GalleryHeroConfig, GalleryHeroImage } from '../../types';
import AdminImageUpload from './AdminImageUpload';
import { Panel } from './ui';

function newId() {
  return `gallery-hero-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function GalleryHeroControls({
  value,
  onChange,
  disabled,
  onBusyChange,
}: {
  value: GalleryHeroConfig;
  onChange: (next: GalleryHeroConfig) => void;
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const { L } = useLocale();
  const update = (index: number, patch: Partial<GalleryHeroImage>) =>
    onChange({ ...value, images: value.images.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item) });
  const move = (index: number, direction: -1 | 1) => {
    const next = [...value.images];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange({ ...value, images: next.map((item, itemIndex) => ({ ...item, order: itemIndex + 1 })) });
  };
  const add = () => onChange({
    ...value,
    images: [...value.images, {
      id: newId(), image: '', title: { en: '', ar: '' }, alt: { en: '', ar: '' }, visible: true, order: value.images.length + 1,
    }],
  });
  const remove = (index: number) => onChange({
    ...value,
    images: value.images.filter((_, itemIndex) => itemIndex !== index).map((item, itemIndex) => ({ ...item, order: itemIndex + 1 })),
  });

  return (
    <Panel
      title={L({ en: 'Gallery Page-Flip Hero', ar: 'واجهة معرض الصور بقلب الصفحات' })}
      description={L({ en: 'Upload bird images, arrange the order, hide a page, and publish the animated hero on /gallery.', ar: 'ارفع صور الطيور ورتبها وأخفِ أي صفحة وانشر الواجهة المتحركة في /gallery.' })}
      action={
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <label className="flex cursor-pointer items-center gap-1.5 font-medium text-ink">
            <input type="checkbox" checked={value.enabled} onChange={(event) => onChange({ ...value, enabled: event.target.checked })} className="h-3.5 w-3.5 accent-emerald" />
            {L({ en: 'Show hero', ar: 'إظهار الواجهة' })}
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 font-medium text-ink">
            <input type="checkbox" checked={value.autoplay} onChange={(event) => onChange({ ...value, autoplay: event.target.checked })} className="h-3.5 w-3.5 accent-emerald" />
            {L({ en: 'Auto turn', ar: 'قلب تلقائي' })}
          </label>
          <label className="flex items-center gap-1.5 text-stone">
            {L({ en: 'Seconds', ar: 'الثواني' })}
            <input type="number" min={3} max={15} step={1} value={Math.round(value.intervalMs / 1000)} onChange={(event) => onChange({ ...value, intervalMs: Math.max(2800, Math.min(15000, Number(event.target.value || 5) * 1000)) })} className="input-field !w-16 !py-1 text-center text-[11px]" />
          </label>
          <button type="button" onClick={add} disabled={disabled} className="btn-outline px-3 py-1.5 text-[10.5px]"><Plus className="h-3.5 w-3.5" aria-hidden="true" />{L({ en: 'Add page', ar: 'إضافة صفحة' })}</button>
        </div>
      }
    >
      <div className="divide-y divide-hairline">
        {value.images.length === 0 && <p className="p-4 text-[11px] text-stone">{L({ en: 'Add at least one bird image to show the hero.', ar: 'أضف صورة طائر واحدة على الأقل لإظهار الواجهة.' })}</p>}
        {value.images.map((item, index) => (
          <div key={item.id} className="grid gap-3 p-4 lg:grid-cols-[120px_1fr]">
            <div className="space-y-2">
              {item.image ? <img src={item.image} alt="" className="h-32 w-full rounded-xl border border-hairline object-cover" /> : <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-hairline bg-sand text-[10px] text-stone">{L({ en: 'No image', ar: 'لا توجد صورة' })}</div>}
              <div className="flex items-center justify-between gap-1">
                <button type="button" disabled={disabled || index === 0} onClick={() => move(index, -1)} className="btn-icon h-7 w-7" aria-label={L({ en: 'Move page up', ar: 'تحريك الصفحة لأعلى' })}><ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /></button>
                <span className="text-[10px] tabular-nums text-stone">{index + 1}</span>
                <button type="button" disabled={disabled || index === value.images.length - 1} onClick={() => move(index, 1)} className="btn-icon h-7 w-7" aria-label={L({ en: 'Move page down', ar: 'تحريك الصفحة لأسفل' })}><ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /></button>
                <button type="button" disabled={disabled} onClick={() => remove(index)} className="btn-icon h-7 w-7 text-terracotta" aria-label={L({ en: 'Remove page', ar: 'إزالة الصفحة' })}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
              </div>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <AdminImageUpload label={L({ en: 'Bird image', ar: 'صورة الطائر' })} value={item.image} onChange={(url) => update(index, { image: url })} folder="gallery/hero" alt={item.alt.en || item.title.en} disabled={disabled} onBusyChange={onBusyChange} previewClassName="h-24 w-full max-w-[220px]" />
              </div>
              <label className="block"><span className="field-label">{L({ en: 'Bird name (EN)', ar: 'اسم الطائر (بالإنجليزية)' })}</span><input dir="ltr" value={item.title.en} onChange={(event) => update(index, { title: { ...item.title, en: event.target.value } })} className="input-field !py-1.5 text-[11.5px]" /></label>
              <label className="block"><span className="field-label">{L({ en: 'Bird name (AR)', ar: 'اسم الطائر (بالعربية)' })}</span><input dir="rtl" value={item.title.ar ?? ''} onChange={(event) => update(index, { title: { ...item.title, ar: event.target.value } })} className="input-field !py-1.5 text-[11.5px]" /></label>
              <label className="block sm:col-span-2"><span className="field-label">{L({ en: 'Alt text', ar: 'النص البديل' })}</span><input value={item.alt.en} onChange={(event) => update(index, { alt: { ...item.alt, en: event.target.value } })} placeholder={L({ en: 'Describe the bird image', ar: 'صف صورة الطائر' })} className="input-field !py-1.5 text-[11.5px]" /></label>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-ink"><input type="checkbox" checked={item.visible} onChange={(event) => update(index, { visible: event.target.checked })} className="h-3.5 w-3.5 accent-emerald" />{item.visible ? <Eye className="h-3.5 w-3.5 text-emerald" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5 text-stone" aria-hidden="true" />}{L({ en: 'Visible in hero', ar: 'ظاهر في الواجهة' })}</label>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
