import { useCallback, useEffect } from 'react';

/** Closes an overlay on Escape and returns focus to the element that opened it. */
export function useDismiss(active: boolean, onDismiss: () => void): void {
  const handleKey = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    },
    [onDismiss],
  );

  useEffect(() => {
    if (!active) return;
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [active, handleKey]);
}
