import { getCache } from "@vercel/functions";

export type CacheTag =
  | "catalog"
  | "categories"
  | "settings"
  | "home"
  | "shop"
  | "product"
  | "promos"
  | "assistant"
  | "meta"
  | "google"
  | "feeds"
  | "blog"
  | "cms"
  | "reviews"
  | "seo"
  | "redirects"
  | `product:${string}`
  | `reviews:${string}`;

type MemoryEntry<T> = {
  value: T;
  expiresAt: number;
  staleUntil: number;
  tags: readonly string[];
};

export type ServerCacheOptions = {
  /** Freshness window in seconds. */
  ttlSeconds: number;
  /** Extra stale-while-revalidate window in seconds (defaults to 2x ttlSeconds, min 60s). */
  swrSeconds?: number;
  /** Logical tags for targeted cache invalidation. */
  tags?: readonly CacheTag[];
  /** Skip L2 Vercel Runtime Cache (useful in unit tests or tiny ephemeral keys). */
  skipRuntimeCache?: boolean;
};

const MAX_MEMORY_ENTRIES = 500;
const CACHE_NAMESPACE = "greenshop:v1:";

const memoryCache = new Map<string, MemoryEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

const stats = {
  l1Hits: 0,
  l1StaleHits: 0,
  l2Hits: 0,
  misses: 0,
};

function getRuntimeCache() {
  try {
    return getCache();
  } catch {
    return null;
  }
}

function setMemoryEntry<T>(
  key: string,
  value: T,
  ttlSeconds: number,
  swrSeconds: number,
  tags: readonly string[],
) {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    // Evict oldest entry (Map preserves insertion order — simple O(1) LRU)
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) memoryCache.delete(oldestKey);
  }
  const now = Date.now();
  memoryCache.set(key, {
    value,
    expiresAt: now + ttlSeconds * 1000,
    staleUntil: now + (ttlSeconds + swrSeconds) * 1000,
    tags,
  });
}

async function fetchAndStore<T>(
  namespacedKey: string,
  options: ServerCacheOptions,
  fetcher: () => Promise<T>,
): Promise<T> {
  const existing = inflight.get(namespacedKey) as Promise<T> | undefined;
  if (existing) return existing;

  const ttlSeconds = Math.max(1, options.ttlSeconds);
  const swrSeconds = options.swrSeconds ?? Math.max(60, ttlSeconds * 2);
  const tags = options.tags ?? [];

  const run = (async () => {
    const value = await fetcher();
    setMemoryEntry(namespacedKey, value, ttlSeconds, swrSeconds, tags);

    if (!options.skipRuntimeCache) {
      const runtimeCache = getRuntimeCache();
      if (runtimeCache) {
        void runtimeCache
          .set(namespacedKey, value, {
            ttl: ttlSeconds + swrSeconds,
            tags: [...tags],
          })
          .catch(() => {
            // Runtime cache is best-effort; never fail a request on cache write issues.
          });
      }
    }
    return value;
  })();

  inflight.set(namespacedKey, run);
  try {
    return await run;
  } finally {
    inflight.delete(namespacedKey);
  }
}

/**
 * Multi-tier server cache:
 * - L1: In-memory LRU with Stale-While-Revalidate + in-flight deduplication (<1ms)
 * - L2: Vercel Runtime Cache shared across serverless isolates in the same region (~5-15ms)
 */
export async function withServerCache<T>(
  key: string,
  options: ServerCacheOptions,
  fetcher: () => Promise<T>,
): Promise<T> {
  const namespacedKey = `${CACHE_NAMESPACE}${key}`;
  const now = Date.now();
  const ttlSeconds = Math.max(1, options.ttlSeconds);
  const swrSeconds = options.swrSeconds ?? Math.max(60, ttlSeconds * 2);
  const tags = options.tags ?? [];

  // 1. Check L1 in-memory isolate cache
  const entry = memoryCache.get(namespacedKey) as MemoryEntry<T> | undefined;
  if (entry) {
    if (now < entry.expiresAt) {
      stats.l1Hits += 1;
      // Refresh LRU position
      memoryCache.delete(namespacedKey);
      memoryCache.set(namespacedKey, entry);
      return entry.value;
    }
    if (now < entry.staleUntil) {
      stats.l1StaleHits += 1;
      // Trigger non-blocking background refresh (deduplicated via inflight)
      void fetchAndStore(namespacedKey, options, fetcher).catch(() => {
        // Keep serving stale data if background refresh fails momentarily.
      });
      return entry.value;
    }
    memoryCache.delete(namespacedKey);
  }

  // 2. Deduplicate concurrent cold misses before hitting L2 or DB
  const pending = inflight.get(namespacedKey) as Promise<T> | undefined;
  if (pending) return pending;

  // 3. Check L2 Vercel Runtime Cache (cross-isolate)
  if (!options.skipRuntimeCache) {
    const runtimeCache = getRuntimeCache();
    if (runtimeCache) {
      try {
        const cached = (await runtimeCache.get(namespacedKey)) as T | null | undefined;
        if (cached !== null && cached !== undefined) {
          stats.l2Hits += 1;
          setMemoryEntry(namespacedKey, cached, ttlSeconds, swrSeconds, tags);
          return cached;
        }
      } catch {
        // Ignore runtime cache read failures and fall through to origin fetcher.
      }
    }
  }

  // 4. Origin fetch (Supabase)
  stats.misses += 1;
  return fetchAndStore(namespacedKey, options, fetcher);
}

/**
 * Invalidates L1 in-memory cache entries and L2 Vercel Runtime Cache tags.
 * If no tags are passed, clears the entire L1 cache and expires all known global tags in L2.
 */
export async function invalidateServerCache(tags?: readonly CacheTag[]): Promise<{
  clearedMemoryEntries: number;
  expiredTags: string[];
}> {
  const defaultTags: CacheTag[] = [
    "catalog",
    "categories",
    "settings",
    "home",
    "shop",
    "product",
    "promos",
    "assistant",
    "meta",
    "feeds",
  ];
  const targetTags = tags && tags.length > 0 ? [...tags] : defaultTags;

  let clearedMemoryEntries = 0;
  if (!tags || tags.length === 0) {
    clearedMemoryEntries = memoryCache.size;
    memoryCache.clear();
  } else {
    const tagSet = new Set<string>(targetTags);
    for (const [key, entry] of memoryCache.entries()) {
      if (entry.tags.some((t) => tagSet.has(t))) {
        memoryCache.delete(key);
        clearedMemoryEntries += 1;
      }
    }
  }

  const runtimeCache = getRuntimeCache();
  if (runtimeCache) {
    try {
      await runtimeCache.expireTag(targetTags);
    } catch {
      // Best-effort outside Vercel production environment.
    }
  }

  return { clearedMemoryEntries, expiredTags: targetTags };
}

export function getServerCacheStats() {
  return {
    entries: memoryCache.size,
    inflight: inflight.size,
    ...stats,
  };
}

export function resetServerCacheForTests() {
  memoryCache.clear();
  inflight.clear();
  stats.l1Hits = 0;
  stats.l1StaleHits = 0;
  stats.l2Hits = 0;
  stats.misses = 0;
}
