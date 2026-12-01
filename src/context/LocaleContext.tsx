import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { Bilingual, Direction, Lang } from '../types';
import { translate } from '../i18n/translations';

interface LocaleValue {
  lang: Lang;
  dir: Direction;
  isRTL: boolean;
  t: (path: string, vars?: Record<string, string | number>) => string;
  L: (value: Bilingual) => string;
}

const LocaleContext = createContext<LocaleValue | null>(null);

/**
 * The boutique speaks one language: English. The provider still pins the
 * document attributes and owns the copy lookup, so every component reads text
 * through the same API. Page titles stay with `useDocumentMeta`.
 */
export function LocaleProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.lang = 'en';
    root.dir = 'ltr';
    document.documentElement.classList.remove('is-rtl');
  }, []);

  const value = useMemo<LocaleValue>(
    () => ({
      lang: 'en',
      dir: 'ltr',
      isRTL: false,
      t: (path, vars) => translate(path, vars),
      L: (bilingual) => bilingual.en,
    }),
    [],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used inside LocaleProvider');
  return ctx;
}
