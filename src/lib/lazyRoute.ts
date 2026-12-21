import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_STORAGE_PREFIX = 'pawnest.route_reload.';
const RELOAD_COOLDOWN_MS = 10_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\d]+ failed|Outdated Optimize Dep/i.test(
    message,
  );
}

export interface RetryOptions {
  retryDelayMs?: number;
  now?: () => number;
  getStorage?: () => Pick<Storage, 'getItem' | 'setItem'> | null;
  reload?: () => void;
}

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export async function loadModuleWithRetry<T>(
  loader: () => Promise<T>,
  routeKey: string,
  options: RetryOptions = {},
): Promise<T> {
  const retryDelayMs = options.retryDelayMs ?? 350;
  const now = options.now ?? (() => Date.now());
  const storage = options.getStorage ? options.getStorage() : defaultStorage();
  const reload =
    options.reload ??
    (() => {
      if (typeof window !== 'undefined') window.location.reload();
    });

  try {
    return await loader();
  } catch (firstError) {
    if (!isChunkLoadError(firstError)) {
      throw firstError;
    }

    if (retryDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }

    try {
      return await loader();
    } catch (secondError) {
      if (!isChunkLoadError(secondError)) {
        throw secondError;
      }

      const storageKey = `${RELOAD_STORAGE_PREFIX}${routeKey}`;
      const currentMs = now();
      const lastReloadRaw = storage?.getItem(storageKey);
      const lastReloadMs = lastReloadRaw ? Number(lastReloadRaw) : Number.NaN;

      if (!lastReloadRaw || !Number.isFinite(lastReloadMs) || currentMs - lastReloadMs > RELOAD_COOLDOWN_MS) {
        try {
          storage?.setItem(storageKey, String(currentMs));
        } catch {
          // Ignore storage quota / privacy mode issues before triggering one reload.
        }
        reload();
        return new Promise<T>(() => {
          // Keep Suspense fallback active while the browser reloads fresh assets.
        });
      }

      throw secondError;
    }
  }
}

export function lazyWithRetry<P extends object = Record<string, never>>(
  loader: () => Promise<{ default: ComponentType<P> }>,
  routeKey: string,
): LazyExoticComponent<ComponentType<P>> {
  return lazy(() => loadModuleWithRetry(loader, routeKey));
}
