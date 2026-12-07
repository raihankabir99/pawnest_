import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Bilingual, Direction, Lang } from '../types';
import { translate } from '../i18n/translations';
import { pickText } from '../i18n/localize';
import { STORAGE_KEYS, driver } from '../lib/persistence';

interface LocaleValue {
  lang: Lang;
  dir: Direction;
  isRTL: boolean;
  setLang: (next: Lang) => void;
  toggleLang: () => void;
  t: (path: string, vars?: Record<string, string | number>) => string;
  L: (value: Bilingual) => string;
}

const LocaleContext = createContext<LocaleValue | null>(null);

const SUPPORTED: Lang[] = ['en', 'ar'];

function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (SUPPORTED as string[]).includes(value);
}

function fromUrl(): Lang | null {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('lang');
  return isLang(value) ? value : null;
}

function storedLang(): Lang | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = driver.read<unknown>(STORAGE_KEYS.lang, null);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * English is the default for a first visit. A `?lang=ar` link or a saved
 * preference (the same `birdlovers.lang` key the kiosk already uses) wins, so
 * an Arabic visitor keeps Arabic across pages and reloads.
 */
function initialLang(): Lang {
  return fromUrl() ?? storedLang() ?? 'en';
}

/** Mirrors the choice into `?lang=` so an Arabic page can be shared or reloaded. */
function syncUrl(lang: Lang): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (lang === 'ar') url.searchParams.set('lang', 'ar');
  else url.searchParams.delete('lang');
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(window.history.state, '', next);
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  // A `?lang=ar` link is a real preference: adopt it into storage so the next
  // visit (and every route after this one) stays Arabic.
  useEffect(() => {
    const fromLink = fromUrl();
    if (fromLink && storedLang() !== fromLink) driver.write(STORAGE_KEYS.lang, fromLink);
  }, []);

  // Document language, direction and a hook class for CSS that cannot be
  // expressed with Tailwind's logical utilities alone.
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    root.classList.toggle('is-rtl', lang === 'ar');
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    driver.write(STORAGE_KEYS.lang, next);
    syncUrl(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((current) => {
      const next: Lang = current === 'ar' ? 'en' : 'ar';
      driver.write(STORAGE_KEYS.lang, next);
      syncUrl(next);
      return next;
    });
  }, []);

  // A second tab or the kiosk's own settings can change the language too.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEYS.lang) return;
      const next = storedLang();
      if (next) setLangState(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo<LocaleValue>(
    () => ({
      lang,
      dir: lang === 'ar' ? 'rtl' : 'ltr',
      isRTL: lang === 'ar',
      setLang,
      toggleLang,
      t: (path, vars) => translate(path, lang, vars),
      L: (bilingual) => pickText(bilingual, lang),
    }),
    [lang, setLang, toggleLang],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used inside LocaleProvider');
  return ctx;
}
