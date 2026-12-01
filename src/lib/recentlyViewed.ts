import { useEffect, useState } from 'react';
import type { WishlistType } from '../types';
import { STORAGE_KEYS, driver } from './persistence';

const MAX_ENTRIES = 8;
const EVENT = 'birdlovers:recent-changed';

export interface RecentEntry {
  type: WishlistType;
  id: string;
  at: number;
}

export function readRecentlyViewed(): RecentEntry[] {
  const stored = driver.read<RecentEntry[]>(STORAGE_KEYS.recentlyViewed, []);
  return Array.isArray(stored) ? stored.filter((entry) => entry && entry.id && entry.type) : [];
}

export function trackView(type: WishlistType, id: string): void {
  const current = readRecentlyViewed().filter((entry) => !(entry.type === type && entry.id === id));
  const next = [{ type, id, at: Date.now() }, ...current].slice(0, MAX_ENTRIES);
  driver.write(STORAGE_KEYS.recentlyViewed, next);
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Records the current page in the recently-viewed trail. */
export function useTrackView(type: WishlistType, id: string): void {
  useEffect(() => {
    if (!id) return;
    trackView(type, id);
  }, [type, id]);
}

export function useRecentlyViewed(type: WishlistType, excludeId?: string): RecentEntry[] {
  const [entries, setEntries] = useState<RecentEntry[]>(() =>
    readRecentlyViewed().filter((entry) => entry.type === type && entry.id !== excludeId),
  );

  useEffect(() => {
    const sync = () =>
      setEntries(readRecentlyViewed().filter((entry) => entry.type === type && entry.id !== excludeId));
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [type, excludeId]);

  return entries;
}
