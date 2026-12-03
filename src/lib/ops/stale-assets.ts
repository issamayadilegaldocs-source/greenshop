/**
 * Heals a browser that cached a missing script. During a deployment a new asset can answer 404, and
 * `/assets/*` is served as immutable, so the browser keeps that 404 for a year.
 */
const FAILED_IMPORT =
  /dynamically imported module|Importing a module script failed|Unable to preload/i;
const STATIC_IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["']\.\/([\w.-]+\.js)["']/g;
const GUARD = "weshop.stale-assets-reload";

export const isFailedImport = (error: unknown) =>
  FAILED_IMPORT.test(error instanceof Error ? error.message : String(error));

/** Downloads each script again, bypassing the cache, along with everything it imports. */
export async function refetchModules(start: string[], load = fetch): Promise<number> {
  const queue = [...start];
  const seen = new Set<string>();
  // ponytail: sequential and capped; the app has far fewer chunks than this.
  while (queue.length && seen.size < 300) {
    const url = queue.pop()!;
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      const response = await load(url, { cache: "reload" });
      if (!response.ok) continue;
      for (const m of (await response.text()).matchAll(STATIC_IMPORT)) {
        queue.push(new URL(m[1]!, url).href);
      }
    } catch {
      // Offline: the reload below will show the error again.
    }
  }
  return seen.size;
}

/** Repairs and reloads, at most once per minute so a really missing file cannot loop. */
export async function recoverFromStaleAssets(error: unknown): Promise<void> {
  if (!isFailedImport(error)) return;
  const last = Number(window.sessionStorage.getItem(GUARD) ?? 0);
  if (Date.now() - last < 60_000) return;
  window.sessionStorage.setItem(GUARD, String(Date.now()));
  const named = String((error as Error).message ?? error).match(/https?:\/\/\S+?\.js/)?.[0];
  const loaded = performance
    .getEntriesByType("resource")
    .map((e) => e.name)
    .filter((n) => n.startsWith(`${window.location.origin}/assets/`) && n.endsWith(".js"));
  await refetchModules(named ? [...loaded, named] : loaded);
  window.location.reload();
}
