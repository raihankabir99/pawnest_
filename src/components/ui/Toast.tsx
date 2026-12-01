import { Check } from 'lucide-react';
import { useStore } from '../../context/StoreContext';

export default function Toast() {
  const { toast } = useStore();
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4"
    >
      <div className="animate-fade-up flex items-center gap-2.5 rounded-full bg-emerald-deep px-5 py-3 text-[12.5px] font-medium text-ivory shadow-drawer">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gold text-emerald-deep">
          <Check className="h-3 w-3" aria-hidden="true" />
        </span>
        {toast}
      </div>
    </div>
  );
}
