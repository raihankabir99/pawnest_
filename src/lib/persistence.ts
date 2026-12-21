/**
 * Persistence boundary.
 *
 * Every storefront collection is written through this module instead of
 * touching `localStorage` directly. `localStorage` remains the default driver
 * and the offline/kiosk cache — a kiosk keeps working with the network down.
 *
 * Two optional remote layers sit on top of it without changing a component:
 *
 *   configureRemotePersistence({ endpoint: 'https://api.example.com', token })
 *   configureCloudReader({ read: (key) => supabaseRows(key) })
 *
 * The first mirrors writes (PUT) and can hydrate a collection on boot (GET).
 * The second is the Supabase reader used by the staff desk: it pulls the shared
 * rows (guarded by RLS) and writes them back into the local cache. Reads on the
 * client always come from the local cache first, so the UI never blocks on the
 * network.
 *
 * The `birdlovers.*` key names are intentionally kept: they are storage keys,
 * not customer-facing brand strings, and renaming them would orphan every
 * kiosk's saved bag, inquiries and order references on upgrade.
 */

export const STORAGE_KEYS = {
  lang: 'birdlovers.lang',
  cart: 'birdlovers.cart.v1',
  bundleCart: 'pawnest.bundleCart.v1',
  promoCode: 'pawnest.promoCode.v1',
  promoCodes: 'pawnest.promoCodes.v1',
  promoRedemptions: 'pawnest.promoRedemptions.v1',
  productDiscounts: 'pawnest.productDiscounts.v1',
  wishlist: 'birdlovers.wishlist.v1',
  compare: 'birdlovers.compare.v1',
  inquiries: 'birdlovers.inquiries',
  reviews: 'birdlovers.reviews.v1',
  questions: 'pawnest.questions.v1',
  storefrontConfig: 'pawnest.storefront.v1',
  orders: 'birdlovers.orders.v1',
  recentlyViewed: 'birdlovers.recent.v1',
  followUps: 'pawnest.followups.v1',
  outbox: 'pawnest.submissions.outbox.v1',
  siteContent: 'pawnest.siteContent.v1',
  faqs: 'pawnest.faqs.v1',
  cmsArticles: 'pawnest.cmsArticles.v1',
  storeSettings: 'pawnest.storeSettings.v1',
  deliveryZones: 'pawnest.deliveryZones.v1',
  activityLog: 'pawnest.activityLog.v1',
  legalPolicies: 'pawnest.legalPolicies.v1',
  legalRevisions: 'pawnest.legalRevisions.v1',
  /** Bag signature → order reference, so the same bag is never sent twice. */
  handoff: 'pawnest.handoff.v1',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

export interface PersistenceDriver {
  read<T>(key: string, fallback: T): T;
  write<T>(key: string, value: T): void;
  remove(key: string): void;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function createLocalDriver(): PersistenceDriver {
  return {
    read<T>(key: string, fallback: T): T {
      if (!isBrowser()) return fallback;
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    },
    write<T>(key: string, value: T): void {
      if (!isBrowser()) return;
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* quota exceeded or private mode — the session still works in memory */
      }
      mirrorWrite(key, value);
    },
    remove(key: string): void {
      if (!isBrowser()) return;
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
      mirrorWrite(key, null);
    },
  };
}

interface RemoteConfig {
  endpoint: string;
  token?: string;
  /** Resource path appended to the endpoint, e.g. `store_state`. */
  resource?: string;
}

let remote: RemoteConfig | null = null;

export function configureRemotePersistence(config: RemoteConfig): void {
  remote = config;
}

export function isRemotePersistenceEnabled(): boolean {
  return remote !== null;
}

function remoteUrl(key: string): string {
  if (!remote) return '';
  const base = remote.endpoint.replace(/\/$/, '');
  const resource = remote.resource ?? 'store_state';
  return `${base}/${resource}?key=${encodeURIComponent(key)}`;
}

function mirrorWrite(key: string, value: unknown): void {
  if (!remote) return;
  try {
    void fetch(remoteUrl(key), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(remote.token ? { Authorization: `Bearer ${remote.token}` } : {}),
      },
      body: JSON.stringify({ key, value, updatedAt: new Date().toISOString() }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* the mirror is best-effort; local data is already saved */
  }
}

/** Pulls a collection from the remote mirror into the local cache. */
export async function hydrateCollection<T>(key: string, fallback: T): Promise<T> {
  if (!remote || !isBrowser()) return driver.read(key, fallback);
  try {
    const response = await fetch(remoteUrl(key), {
      headers: remote.token ? { Authorization: `Bearer ${remote.token}` } : undefined,
    });
    if (!response.ok) return driver.read(key, fallback);
    const payload = (await response.json()) as { value?: T } | T;
    const value = (payload as { value?: T }).value ?? (payload as T);
    if (value !== undefined && value !== null) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* ignore */
      }
      return value;
    }
    return driver.read(key, fallback);
  } catch {
    return driver.read(key, fallback);
  }
}

/**
 * Read-through cloud layer for collections the staff desk shares. The reader is
 * registered by `lib/cloud.ts`; when Supabase is unconfigured or the visitor is
 * signed out, `hydrateFromCloud` simply returns the local cache.
 */
export interface CloudCollectionReader {
  read<T>(key: string): Promise<T | null>;
}

let cloudReader: CloudCollectionReader | null = null;

export function configureCloudReader(reader: CloudCollectionReader | null): void {
  cloudReader = reader;
}

/**
 * Reads a collection from the shared database. Any failure — offline, signed
 * out, RLS denial — resolves with the cached value, so a kiosk never shows an
 * empty desk because the network blinked.
 *
 * The remote rows are deliberately *not* written over the cache here: the
 * caller merges them with the local records (some of which may be unsynced), and
 * that merge writes the combined result through the driver.
 */
export async function hydrateFromCloud<T>(key: string, fallback: T): Promise<T> {
  const cached = driver.read(key, fallback);
  if (!cloudReader) return cached;
  try {
    const value = await cloudReader.read<T>(key);
    if (value === null || value === undefined) return cached;
    return value;
  } catch {
    return cached;
  }
}

export const driver: PersistenceDriver = createLocalDriver();
