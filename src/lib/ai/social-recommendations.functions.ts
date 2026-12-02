import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseServiceRoleKey } from "@/integrations/supabase/secrets.server";
import type { Database } from "@/integrations/supabase/types";
import {
  rankProductsForSocialPromotion,
  type SocialCandidateInput,
  type SocialProductRecommendation,
} from "./social-recommendations";

/**
 * Staff-gated server function returning top 4 products to promote this week.
 * Uses service-role internally when available to evaluate real margin cushion without ever leaking COGS to non-finance roles!
 */
export const getSocialWeeklyRecommendations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SocialProductRecommendation[]> => {
    const { data: isStaff } = await context.supabase.rpc("is_staff");
    if (!isStaff) {
      return [];
    }

    let db: SupabaseClient<Database> = context.supabase;
    if (supabaseServiceRoleKey()) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        db = supabaseAdmin;
      } catch {
        db = context.supabase;
      }
    }

    const since30d = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

    const [productsRes, salesRes] = await Promise.all([
      db
        .from("products")
        .select(
          "id, slug, name_fr, name_ar, price, promo_price, landed_cost, created_at, status, product_images(id), product_variants(id, is_active, inventory(available), variant_costs(cost))",
        )
        .eq("status", "published")
        .limit(120),
      db
        .from("order_items")
        .select("product_id, quantity, orders!inner(status, created_at)")
        .gte("orders.created_at", since30d)
        .limit(1500),
    ]);

    const soldByProduct = new Map<string, number>();
    for (const item of salesRes.data ?? []) {
      const ord = Array.isArray(item.orders) ? item.orders[0] : item.orders;
      if (!ord || ord.status === "cancelled" || ord.status === "returned") continue;
      if (!item.product_id) continue;
      soldByProduct.set(
        item.product_id,
        (soldByProduct.get(item.product_id) ?? 0) + Number(item.quantity || 0),
      );
    }

    const nowMs = Date.now();
    const candidates: SocialCandidateInput[] = (productsRes.data ?? []).map((p) => {
      const variants = Array.isArray(p.product_variants) ? p.product_variants : [];
      let availableStock = 0;
      let minVariantCost = 0;
      for (const v of variants) {
        if (!v.is_active) continue;
        const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
        availableStock += Number(inv?.available ?? 0);
        const vc = Array.isArray(v.variant_costs) ? v.variant_costs[0] : v.variant_costs;
        const cVal = Number(vc?.cost ?? 0);
        if (cVal > 0 && (minVariantCost === 0 || cVal < minVariantCost)) {
          minVariantCost = cVal;
        }
      }
      const costTnd = minVariantCost > 0 ? minVariantCost : Number(p.landed_cost ?? 0);
      const createdMs = p.created_at ? new Date(p.created_at).getTime() : nowMs;
      const daysSinceCreated = Math.max(0, Math.round((nowMs - createdMs) / 86_400_000));
      const imgs = Array.isArray(p.product_images) ? p.product_images : [];

      return {
        productId: p.id,
        slug: p.slug,
        nameFr: p.name_fr,
        nameAr: p.name_ar,
        priceTnd: Number(p.price ?? 0),
        promoPriceTnd: p.promo_price != null ? Number(p.promo_price) : null,
        costTnd,
        availableStock,
        sold30d: soldByProduct.get(p.id) ?? 0,
        daysSinceCreated,
        hasImage: imgs.length > 0,
      };
    });

    return rankProductsForSocialPromotion(candidates, 4);
  });
