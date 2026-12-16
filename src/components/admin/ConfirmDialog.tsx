import { useEffect, useRef } from 'react';
import type { Bilingual } from '../../types';
import { useLocale } from '../../context/LocaleContext';

export interface DialogRequest {
  title: Bilingual;
  body?: Bilingual;
  confirm: Bilingual;
  cancel?: Bilingual;
  danger?: boolean;
  onConfirm: () => void;
}

/**
 * A small bilingual dialog for actions that need a clear yes or no.
 *
 * The browser's own `confirm` cannot be translated or styled, so the desk uses
 * this instead. Escape and the backdrop cancel.
 */
export default function ConfirmDialog({
  request,
  onClose,
}: {
  request: DialogRequest | null;
  onClose: () => void;
}) {
  const { L } = useLocale();
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!request) return;
    confirmRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request, onClose]);

  if (!request) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-ink/45 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-sm rounded-2xl border border-hairline bg-white p-5 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="confirm-title" className="text-[14px] font-bold text-ink">
          {L(request.title)}
        </h2>
        {request.body && (
          <p className="mt-2 text-[11.5px] leading-relaxed text-stone">{L(request.body)}</p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-hairline px-4 py-1.5 text-[11px] font-semibold text-ink"
          >
            {L(request.cancel ?? { en: 'Cancel', ar: 'إلغاء' })}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => {
              request.onConfirm();
              onClose();
            }}
            className={`rounded-full px-4 py-1.5 text-[11px] font-semibold text-ivory ${
              request.danger ? 'bg-terracotta hover:bg-terracotta/90' : 'bg-emerald hover:bg-emerald-deep'
            }`}
          >
            {L(request.confirm)}
          </button>
        </div>
      </div>
    </div>
  );
}
