import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { withServerCache } from "@/lib/cache/server-cache.server";

function esc(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Live Meta Commerce / Facebook & Instagram Catalog XML Feed (RSS 2.0 + Google/Meta namespace).
 * Paste https://<your-domain>/api/meta-catalog.xml into Meta Commerce Manager -> Data Sources.
 */
export const Route = createFileRoute("/api/meta-catalog.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const xml = await withServerCache(
          `feeds:meta-catalog:${origin}`,
          { ttlSeconds: 600, swrSeconds: 3600, tags: ["catalog", "feeds", "meta"] },
          async () => {
            const key = supabasePublishableKey();
            const sb = createClient<Database>(supabaseUrl(), key, {
              auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
              global: { fetch: createSupabaseFetch(key) },
            });

            const { data: products } = await sb
              .from("products")
              .select(
                "id, slug, sku, name_fr, description_fr, brand, price, promo_price, product_images(url, position)",
              )
              .eq("status", "published")
              .order("updated_at", { ascending: false })
              .limit(500);

            const rows = products ?? [];
            const ids = rows.map((p) => p.id);
            const stockMap = new Map<string, number>();
            if (ids.length > 0) {
              const { data: avail } = await sb.rpc("get_variant_availability", {
                _product_ids: ids,
              });
              for (const a of avail ?? []) {
                stockMap.set(
                  a.product_id,
                  (stockMap.get(a.product_id) ?? 0) + Math.max(a.available, 0),
                );
              }
            }

            const itemsXml = rows.map((p) => {
              const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
              const firstImg = imgs[0]?.url
                ? imgs[0].url.startsWith("http")
                  ? imgs[0].url
                  : `${origin}${imgs[0].url}`
                : "";
              const inStock = (stockMap.get(p.id) ?? 0) > 0;
              const desc = (p.description_fr || p.name_fr).replace(/\s+/g, " ").slice(0, 900);
              const hasPromo = p.promo_price != null && Number(p.promo_price) < Number(p.price);

              return [
                "    <item>",
                `      <g:id>${esc(p.sku || p.id)}</g:id>`,
                `      <g:title>${esc(p.name_fr)}</g:title>`,
                `      <g:description>${esc(desc)}</g:description>`,
                `      <g:link>${esc(`${origin}/product/${p.slug}`)}</g:link>`,
                ...(firstImg ? [`      <g:image_link>${esc(firstImg)}</g:image_link>`] : []),
                `      <g:brand>${esc(p.brand || "Maison Noura")}</g:brand>`,
                `      <g:condition>new</g:condition>`,
                `      <g:availability>${inStock ? "in stock" : "out of stock"}</g:availability>`,
                `      <g:price>${Number(p.price).toFixed(3)} TND</g:price>`,
                ...(hasPromo
                  ? [`      <g:sale_price>${Number(p.promo_price).toFixed(3)} TND</g:sale_price>`]
                  : []),
                "    </item>",
              ].join("\n");
            });

            return [
              '<?xml version="1.0" encoding="UTF-8"?>',
              '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">',
              "  <channel>",
              "    <title>Maison Noura — Catalogue Officiel Tunisie</title>",
              `    <link>${esc(origin)}</link>`,
              "    <description>Flux catalogue Meta Commerce / Facebook &amp; Instagram Ads (TND)</description>",
              ...itemsXml,
              "  </channel>",
              "</rss>",
            ].join("\n");
          },
        );

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=600, s-maxage=1800, stale-while-revalidate=7200",
            "Vercel-CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=7200",
          },
        });
      },
    },
  },
});
