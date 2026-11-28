import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getServerCacheStats,
  invalidateServerCache,
  resetServerCacheForTests,
  withServerCache,
} from "./server-cache.server";

describe("server-cache.server", () => {
  afterEach(() => {
    resetServerCacheForTests();
    vi.useRealTimers();
  });

  it("caches origin results within TTL and avoids duplicate origin calls", async () => {
    const fetcher = vi.fn(async () => ({ count: 42 }));

    const first = await withServerCache(
      "test:categories",
      { ttlSeconds: 60, tags: ["catalog", "categories"], skipRuntimeCache: true },
      fetcher,
    );
    const second = await withServerCache(
      "test:categories",
      { ttlSeconds: 60, tags: ["catalog", "categories"], skipRuntimeCache: true },
      fetcher,
    );

    expect(first).toEqual({ count: 42 });
    expect(second).toEqual({ count: 42 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(getServerCacheStats().l1Hits).toBe(1);
    expect(getServerCacheStats().misses).toBe(1);
  });

  it("deduplicates concurrent in-flight misses (prevents cache stampede)", async () => {
    let resolveFetch!: (val: string) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const p1 = withServerCache(
      "test:stampede",
      { ttlSeconds: 60, tags: ["home"], skipRuntimeCache: true },
      fetcher,
    );
    const p2 = withServerCache(
      "test:stampede",
      { ttlSeconds: 60, tags: ["home"], skipRuntimeCache: true },
      fetcher,
    );
    const p3 = withServerCache(
      "test:stampede",
      { ttlSeconds: 60, tags: ["home"], skipRuntimeCache: true },
      fetcher,
    );

    resolveFetch("fresh-home-data");
    const results = await Promise.all([p1, p2, p3]);

    expect(results).toEqual(["fresh-home-data", "fresh-home-data", "fresh-home-data"]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("serves stale data immediately during SWR window and refreshes in background", async () => {
    vi.useFakeTimers();
    let version = 1;
    const fetcher = vi.fn(async () => `v${version++}`);

    const initial = await withServerCache(
      "test:swr",
      { ttlSeconds: 10, swrSeconds: 30, tags: ["shop"], skipRuntimeCache: true },
      fetcher,
    );
    expect(initial).toBe("v1");

    // Advance past fresh TTL (10s) but inside SWR window (40s)
    vi.advanceTimersByTime(15_000);

    const stale = await withServerCache(
      "test:swr",
      { ttlSeconds: 10, swrSeconds: 30, tags: ["shop"], skipRuntimeCache: true },
      fetcher,
    );
    expect(stale).toBe("v1");
    expect(getServerCacheStats().l1StaleHits).toBe(1);

    // Flush background revalidation microtasks
    await vi.runAllTicks();
    await Promise.resolve();

    const refreshed = await withServerCache(
      "test:swr",
      { ttlSeconds: 10, swrSeconds: 30, tags: ["shop"], skipRuntimeCache: true },
      fetcher,
    );
    expect(refreshed).toBe("v2");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("invalidates only entries matching requested tags", async () => {
    const fetchA = vi.fn(async () => "A");
    const fetchB = vi.fn(async () => "B");

    await withServerCache(
      "test:a",
      { ttlSeconds: 60, tags: ["catalog", "home"], skipRuntimeCache: true },
      fetchA,
    );
    await withServerCache(
      "test:b",
      { ttlSeconds: 60, tags: ["settings"], skipRuntimeCache: true },
      fetchB,
    );

    const res = await invalidateServerCache(["home"]);
    expect(res.clearedMemoryEntries).toBe(1);

    await withServerCache(
      "test:a",
      { ttlSeconds: 60, tags: ["catalog", "home"], skipRuntimeCache: true },
      fetchA,
    );
    await withServerCache(
      "test:b",
      { ttlSeconds: 60, tags: ["settings"], skipRuntimeCache: true },
      fetchB,
    );

    expect(fetchA).toHaveBeenCalledTimes(2);
    expect(fetchB).toHaveBeenCalledTimes(1);
  });
});
