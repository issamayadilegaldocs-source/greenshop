import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { withServerCache } from "@/lib/cache/server-cache.server";

export type UrlRedirectEntry = {
  source_path: string;
  target_path: string;
  status_code: number;
};

const SKIP_PREFIXES = ["/api/", "/admin", "/assets/", "/_build/", "/_serverFn", "/demo/"];
const STATIC_EXT = /\.(?:js|css|svg|png|jpe?g|webp|avif|ico|woff2?|json|xml|txt|map)$/i;

function normalizePath(p: string): string {
  const clean = (p || "/").trim();
  if (clean.length > 1 && clean.endsWith("/")) return clean.slice(0, -1).toLowerCase();
  return clean.toLowerCase();
}

async function loadActiveRedirects(): Promise<Map<string, UrlRedirectEntry>> {
  const list = await withServerCache<UrlRedirectEntry[]>(
    "seo:url-redirects:v1",
    { ttlSeconds: 60, swrSeconds: 300, tags: ["seo", "redirects"] },
    async () => {
      try {
        const url = supabaseUrl();
        const key = supabasePublishableKey();
        if (!url || !key) return [];
        const sb = createClient<Database>(url, key, {
          auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
          global: { fetch: createSupabaseFetch(key) },
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data, error } = await (sb as any)
          .from("url_redirects")
          .select("source_path, target_path, status_code")
          .eq("is_active", true)
          .limit(500);
        if (error || !Array.isArray(data)) return [];
        return data as UrlRedirectEntry[];
      } catch {
        return [];
      }
    },
  );
  const map = new Map<string, UrlRedirectEntry>();
  for (const row of list) {
    map.set(normalizePath(row.source_path), row);
  }
  return map;
}

export async function matchUrlRedirect(request: Request): Promise<Response | null> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return null;

  let parsed: URL;
  try {
    parsed = new URL(request.url);
  } catch {
    return null;
  }

  const pathname = parsed.pathname;
  if (pathname === "/" || STATIC_EXT.test(pathname)) return null;
  if (SKIP_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;

  const map = await loadActiveRedirects();
  if (map.size === 0) return null;

  const hit = map.get(normalizePath(pathname));
  if (!hit) return null;

  const destination = hit.target_path.startsWith("http")
    ? hit.target_path
    : new URL(hit.target_path, parsed.origin).toString();

  // Guard against accidental self-redirect loops
  if (destination === parsed.toString()) return null;

  const status = [301, 302, 307, 308].includes(hit.status_code) ? hit.status_code : 301;
  return new Response(null, {
    status,
    headers: {
      Location: destination,
      "Cache-Control": status === 301 ? "public, max-age=300" : "no-store",
    },
  });
}
