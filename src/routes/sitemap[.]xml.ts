import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { withServerCache } from "@/lib/cache/server-cache.server";
import { slugifyBrand } from "@/lib/brand-slug";
import { SEEDED_BLOG_POSTS, SEEDED_CMS_PAGES } from "@/lib/growth/cms-blog.functions";

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const xml = await withServerCache(
          `feeds:sitemap:${origin}`,
          { ttlSeconds: 600, swrSeconds: 3600, tags: ["catalog", "feeds"] },
          async () => {
            const key = supabasePublishableKey();
            const sb = createClient<Database>(supabaseUrl(), key, {
              auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
              global: { fetch: createSupabaseFetch(key) },
            });

            const [catsRes, prodsRes, blogRes, cmsRes] = await Promise.all([
              sb.from("categories").select("slug, updated_at").eq("is_active", true).limit(200),
              sb
                .from("products")
                .select("slug, brand, updated_at")
                .eq("status", "published")
                .order("updated_at", { ascending: false })
                .limit(1000),
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (sb as any)
                .from("blog_posts")
                .select("slug, updated_at")
                .eq("is_published", true)
                .limit(500),
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              (sb as any)
                .from("cms_pages")
                .select("slug, updated_at")
                .eq("is_published", true)
                .limit(100),
            ]);

            const urls: { loc: string; lastmod?: string | undefined; priority: string }[] = [
              { loc: `${origin}/`, priority: "1.0" },
              { loc: `${origin}/shop`, priority: "0.9" },
              { loc: `${origin}/categories`, priority: "0.8" },
              { loc: `${origin}/blog`, priority: "0.8" },
              { loc: `${origin}/livraison-retours`, priority: "0.7" },
              { loc: `${origin}/contact`, priority: "0.7" },
              { loc: `${origin}/track-order`, priority: "0.6" },
              { loc: `${origin}/cgv`, priority: "0.5" },
              { loc: `${origin}/politique-confidentialite`, priority: "0.5" },
            ];

            for (const c of catsRes.data ?? []) {
              urls.push({
                loc: `${origin}/shop?c=${encodeURIComponent(c.slug)}`,
                lastmod: c.updated_at?.slice(0, 10),
                priority: "0.8",
              });
            }

            const seenBrandSlugs = new Set<string>();
            for (const p of prodsRes.data ?? []) {
              urls.push({
                loc: `${origin}/product/${encodeURIComponent(p.slug)}`,
                lastmod: p.updated_at?.slice(0, 10),
                priority: "0.85",
              });
              const brandSlug = p.brand ? slugifyBrand(p.brand) : "";
              if (brandSlug && !seenBrandSlugs.has(brandSlug)) {
                seenBrandSlugs.add(brandSlug);
                urls.push({
                  loc: `${origin}/brands/${encodeURIComponent(brandSlug)}`,
                  priority: "0.75",
                });
              }
            }

            const blogRows =
              !blogRes.error && Array.isArray(blogRes.data) && blogRes.data.length > 0
                ? (blogRes.data as { slug: string; updated_at?: string }[])
                : SEEDED_BLOG_POSTS;
            for (const b of blogRows) {
              urls.push({
                loc: `${origin}/blog/${encodeURIComponent(b.slug)}`,
                lastmod: b.updated_at?.slice(0, 10),
                priority: "0.75",
              });
            }

            const cmsRows =
              !cmsRes.error && Array.isArray(cmsRes.data) && cmsRes.data.length > 0
                ? (cmsRes.data as { slug: string; updated_at?: string }[])
                : SEEDED_CMS_PAGES;
            for (const page of cmsRows) {
              urls.push({
                loc: `${origin}/page/${encodeURIComponent(page.slug)}`,
                lastmod: page.updated_at?.slice(0, 10),
                priority: "0.65",
              });
            }

            const withLang = (loc: string, lang: "fr" | "ar") => {
              const u = new URL(loc);
              if (lang === "ar") u.searchParams.set("lang", "ar");
              else u.searchParams.delete("lang");
              return u.toString();
            };

            return [
              '<?xml version="1.0" encoding="UTF-8"?>',
              '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
              ...urls.map((u) => {
                const frLoc = escapeXml(withLang(u.loc, "fr"));
                const arLoc = escapeXml(withLang(u.loc, "ar"));
                return `  <url><loc>${frLoc}</loc><xhtml:link rel="alternate" hreflang="fr-TN" href="${frLoc}"/><xhtml:link rel="alternate" hreflang="ar-TN" href="${arLoc}"/><xhtml:link rel="alternate" hreflang="x-default" href="${frLoc}"/>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<priority>${u.priority}</priority></url>`;
              }),
              "</urlset>",
            ].join("\n");
          },
        );

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400",
            "Vercel-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
          },
        });
      },
    },
  },
});
