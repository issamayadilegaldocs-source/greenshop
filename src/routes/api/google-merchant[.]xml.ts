import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { withServerCache } from "@/lib/cache/server-cache.server";
import {
  buildGoogleMerchantFeedXml,
  type MerchantProductItem,
} from "@/lib/marketing/google-tracking";

/**
 * Live Google Merchant Center / Google Shopping XML Feed (RSS 2.0 + g: namespace, TND).
 * Paste https://<your-domain>/api/google-merchant.xml into Google Merchant Center -> Data Sources.
 */
export const Route = createFileRoute("/api/google-merchant.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const xml = await withServerCache(
          `feeds:google-merchant:${origin}`,
          { ttlSeconds: 600, swrSeconds: 3600, tags: ["catalog", "feeds", "google"] },
          async () => {
            const key = supabasePublishableKey();
            const sb = createClient<Database>(supabaseUrl(), key, {
              auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
              global: { fetch: createSupabaseFetch(key) },
            });

            const [{ data: products }, { data: settings }] = await Promise.all([
              sb
                .from("products")
                .select(
                  "id, slug, sku, barcode, name_fr, description_fr, brand, price, promo_price, categories(name_fr), product_images(url, position)",
                )
                .eq("status", "published")
                .order("updated_at", { ascending: false })
                .limit(500),
              sb.from("store_settings").select("store_name, delivery_fee").maybeSingle(),
            ]);

            const rows = (products ?? []) as unknown as {
              id: string;
              slug: string;
              sku: string | null;
              barcode: string | null;
              name_fr: string;
              description_fr: string | null;
              brand: string | null;
              price: number;
              promo_price: number | null;
              categories: { name_fr: string } | null;
              product_images: { url: string; position: number }[];
            }[];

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

            const deliveryFee = Number(settings?.delivery_fee ?? 7);
            const items: MerchantProductItem[] = rows.map((p) => {
              const imgs = [...(p.product_images ?? [])]
                .sort((a, b) => a.position - b.position)
                .map((i) => i.url);
              return {
                id: p.id,
                slug: p.slug,
                sku: p.sku,
                barcode: p.barcode,
                name_fr: p.name_fr,
                description_fr: p.description_fr,
                brand: p.brand,
                category_name: p.categories?.name_fr ?? null,
                price: Number(p.price),
                promo_price: p.promo_price != null ? Number(p.promo_price) : null,
                images: imgs,
                in_stock: (stockMap.get(p.id) ?? 0) > 0,
                delivery_fee_tnd: deliveryFee,
              };
            });

            return buildGoogleMerchantFeedXml(
              origin,
              items,
              settings?.store_name || "Maison Noura",
            );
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
