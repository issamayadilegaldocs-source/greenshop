import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { withServerCache } from "@/lib/cache/server-cache.server";

const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

const bridgeInputSchema = z.object({
  excludeProductIds: z.array(z.string().uuid()).max(25).default([]),
  remainingTnd: z.number().positive().max(1000),
  limit: z.number().int().min(1).max(4).default(3),
});

export type CartBridgeSuggestion = {
  variantId: string;
  productId: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  label_fr: string;
  label_ar: string;
  image: string | null;
  unitPrice: number;
  available: number;
};

/**
 * Tier-0 reactive cart coach: finds 2-3 in-stock published products whose price cleanly
 * bridges the remaining amount to unlock free delivery. Strictly public catalog data.
 */
export const getFreeDeliveryBridgeSuggestions = createServerFn({ method: "GET" })
  .inputValidator((input: z.input<typeof bridgeInputSchema>) => bridgeInputSchema.parse(input))
  .handler(async ({ data }): Promise<CartBridgeSuggestion[]> => {
    const excludeKey = [...data.excludeProductIds].sort().slice(0, 8).join(",");
    const bucket = Math.round(data.remainingTnd / 5) * 5;

    return withServerCache<CartBridgeSuggestion[]>(
      `ai:cart-bridge:${bucket}:${data.limit}:${excludeKey}`,
      { ttlSeconds: 180, swrSeconds: 360, tags: ["catalog"] },
      async () => {
        const sb = publicClient();
        const excluded = new Set(data.excludeProductIds);
        const { data: rows, error } = await sb
          .from("products")
          .select(
            "id, slug, name_fr, name_ar, price, promo_price, rating_avg, is_featured, product_images(url, position), product_variants(id, sku, is_active, is_default, price, promo_price, inventory(available))",
          )
          .eq("status", "published")
          .order("is_featured", { ascending: false })
          .order("rating_avg", { ascending: false })
          .limit(60);

        if (error || !rows) return [];

        const maxIdeal = Math.max(data.remainingTnd + 45, data.remainingTnd * 2.2);
        const minIdeal = data.remainingTnd * 0.7;

        const candidates: (CartBridgeSuggestion & { _score: number })[] = [];

        for (const p of rows) {
          if (excluded.has(p.id)) continue;
          const variants = (p.product_variants ?? []) as unknown as {
            id: string;
            sku: string;
            is_active: boolean;
            is_default: boolean;
            price: number | null;
            promo_price: number | null;
            inventory: { available: number } | { available: number }[] | null;
          }[];

          const inStock = variants
            .filter((v) => {
              if (!v.is_active) return false;
              const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
              return Number(inv?.available ?? 0) > 0;
            })
            .sort((a, b) => Number(b.is_default) - Number(a.is_default));

          const chosen = inStock[0];
          if (!chosen) continue;

          const inv = Array.isArray(chosen.inventory) ? chosen.inventory[0] : chosen.inventory;
          const available = Number(inv?.available ?? 0);
          const basePrice = Number(chosen.price ?? p.price);
          const promoPrice = chosen.promo_price ?? p.promo_price;
          const unitPrice =
            promoPrice != null && Number(promoPrice) < basePrice ? Number(promoPrice) : basePrice;
          if (!Number.isFinite(unitPrice) || unitPrice <= 0) continue;

          const imgs = [...((p.product_images ?? []) as { url: string; position: number }[])].sort(
            (a, b) => a.position - b.position,
          );

          const coversThreshold = unitPrice >= data.remainingTnd;
          const inWindow = unitPrice >= minIdeal && unitPrice <= maxIdeal;
          // Prefer items that just cover the free-delivery gap without inflating the cart too much
          let score = Math.abs(unitPrice - (data.remainingTnd + 8));
          if (coversThreshold && inWindow) score -= 50;
          else if (inWindow) score -= 20;
          if (p.is_featured) score -= 5;

          candidates.push({
            variantId: chosen.id,
            productId: p.id,
            slug: p.slug,
            name_fr: p.name_fr,
            name_ar: p.name_ar,
            label_fr: chosen.is_default ? "" : chosen.sku,
            label_ar: chosen.is_default ? "" : chosen.sku,
            image: imgs[0]?.url ?? null,
            unitPrice,
            available,
            _score: score,
          });
        }

        return candidates
          .sort((a, b) => a._score - b._score)
          .slice(0, data.limit)
          .map(({ _score: _, ...rest }) => rest);
      },
    );
  });
