import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { withServerCache } from "@/lib/cache/server-cache.server";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";
import { buildLocalReviewDigest, type ReviewDigest } from "./review-digest";

const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

const reviewDigestInputSchema = z.object({
  productId: z.string().uuid(),
  productName: z.string().trim().max(200).optional(),
});

const llmDigestSchema = z.object({
  headline_fr: z.string().min(4).max(140),
  headline_ar: z.string().min(4).max(140),
  pros_fr: z.array(z.string().min(3).max(140)).max(3),
  pros_ar: z.array(z.string().min(3).max(140)).max(3),
  watchouts_fr: z.array(z.string().min(3).max(140)).max(2),
  watchouts_ar: z.array(z.string().min(3).max(140)).max(2),
  sizing_hint_fr: z.string().max(150).nullable(),
  sizing_hint_ar: z.string().max(150).nullable(),
});

/**
 * Generates a cached bilingual synthesis of published reviews for a product (>= 3 reviews).
 * Cached for 1h per product so shopper visits cost $0.
 */
export const getProductReviewDigest = createServerFn({ method: "GET" })
  .inputValidator((input: z.input<typeof reviewDigestInputSchema>) =>
    reviewDigestInputSchema.parse(input),
  )
  .handler(async ({ data }): Promise<ReviewDigest | null> => {
    const sb = publicClient();
    const { data: rows, error } = await sb
      .from("reviews")
      .select("rating, comment, is_verified")
      .eq("product_id", data.productId)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(40);

    if (error || !rows || rows.length < 3) return null;

    const reviews = rows.map((r) => ({
      rating: Number(r.rating),
      comment: r.comment,
      is_verified: r.is_verified,
    }));
    const localDigest = buildLocalReviewDigest(reviews);
    if (!localDigest) return null;

    const commented = reviews.filter((r) => (r.comment ?? "").trim().length >= 8);
    if (commented.length < 2) return localDigest;

    return withServerCache<ReviewDigest>(
      `ai:review-digest:${data.productId}:v1:${reviews.length}`,
      {
        ttlSeconds: 3600,
        swrSeconds: 7200,
        tags: ["reviews", `reviews:${data.productId}`],
      },
      async () => {
        const startedAt = Date.now();
        const gate = await checkAiFeatureGate("reactive_storefront");
        if (!gate.allowed || !gate.config.openaiApiKey) {
          void recordAiUsage({
            feature: "review_digest",
            provider: "local_engine",
            model: "local_extractor",
            promptSummary: `review-digest:${data.productId} (${reviews.length} reviews)`,
            latencyMs: Date.now() - startedAt,
            outcome: gate.allowed ? "fallback" : "blocked",
            surface: "storefront",
          });
          return localDigest;
        }

        try {
          const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
          const reviewBullets = commented
            .slice(0, 25)
            .map(
              (r, idx) =>
                `#${idx + 1} (${r.rating}/5${r.is_verified ? ", vérifié" : ""}): ${sanitizeUntrustedPromptData(r.comment ?? "", 260)}`,
            )
            .join("\n");

          const result = await generateText({
            model: openai(gate.config.aiModel),
            temperature: 0.2,
            output: Output.object({ schema: llmDigestSchema }),
            system: `Tu synthétises les avis clients vérifiés pour Maison Noura (e-commerce Tunisie).
RÈGLES STRICTES:
- Résume UNIQUEMENT ce qui apparaît dans les avis fournis. N'invente jamais un point fort, un défaut ou un conseil taille absent des commentaires.
- Si aucun avis ne parle de taille/coupe, renvoie null pour sizing_hint_fr et sizing_hint_ar.
- Reste concis, neutre et utile (1 phrase courte par puce).
- Produis des versions naturelles en français (FR) et en arabe moderne clair (AR).`,
            prompt: `Produit: ${sanitizeUntrustedPromptData(data.productName ?? "Article", 120)}
Note moyenne: ${localDigest.averageRating}/5 sur ${localDigest.reviewCount} avis (${localDigest.verifiedCount} achats vérifiés).

Avis clients:
${reviewBullets}`,
          });

          const out = result.output;
          const usage = result.totalUsage ?? result.usage;
          void recordAiUsage({
            feature: "review_digest",
            provider: "openai",
            model: gate.config.aiModel,
            promptSummary: `review-digest:${data.productId} (${reviews.length} reviews)`,
            inputTokens: usage?.inputTokens ?? 0,
            outputTokens: usage?.outputTokens ?? 0,
            latencyMs: Date.now() - startedAt,
            outcome: "success",
            surface: "storefront",
          });

          return {
            source: "openai",
            reviewCount: localDigest.reviewCount,
            verifiedCount: localDigest.verifiedCount,
            averageRating: localDigest.averageRating,
            headlineFr: out.headline_fr,
            headlineAr: out.headline_ar,
            prosFr: out.pros_fr.length > 0 ? out.pros_fr : localDigest.prosFr,
            prosAr: out.pros_ar.length > 0 ? out.pros_ar : localDigest.prosAr,
            watchoutsFr: out.watchouts_fr,
            watchoutsAr: out.watchouts_ar,
            sizingHintFr: out.sizing_hint_fr,
            sizingHintAr: out.sizing_hint_ar,
          };
        } catch {
          void recordAiUsage({
            feature: "review_digest",
            provider: "local_engine",
            model: gate.config.aiModel,
            promptSummary: `review-digest-err:${data.productId}`,
            latencyMs: Date.now() - startedAt,
            outcome: "error",
            surface: "storefront",
          });
          return localDigest;
        }
      },
    );
  });

const inStockAlternativesInputSchema = z.object({
  productId: z.string().uuid(),
  categoryId: z.string().uuid().nullable().optional(),
  priceTnd: z.number().min(0).default(0),
  limit: z.number().int().min(1).max(6).default(3),
});

export type InStockAlternative = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  brand: string | null;
  price: number;
  promo_price: number | null;
  image: string | null;
  inStockVariants: number;
};

/**
 * Tier-0 reactive lookup: returns in-stock similar products in the same category
 * ordered by price proximity when the shopper selects an out-of-stock variant.
 * Strictly reads public catalog columns (never purchase costs).
 */
export const getInStockProductAlternatives = createServerFn({ method: "GET" })
  .inputValidator((input: z.input<typeof inStockAlternativesInputSchema>) =>
    inStockAlternativesInputSchema.parse(input),
  )
  .handler(async ({ data }): Promise<InStockAlternative[]> => {
    const cacheKey = `ai:oos-alt:${data.productId}:${data.categoryId ?? "all"}:${Math.round(data.priceTnd)}:${data.limit}`;
    return withServerCache<InStockAlternative[]>(
      cacheKey,
      { ttlSeconds: 180, swrSeconds: 360, tags: ["catalog"] },
      async () => {
        const sb = publicClient();
        let query = sb
          .from("products")
          .select(
            "id, slug, name_fr, name_ar, brand, price, promo_price, rating_avg, product_images(url, position), product_variants(id, is_active, inventory(available))",
          )
          .eq("status", "published")
          .neq("id", data.productId)
          .limit(30);

        if (data.categoryId) {
          query = query.eq("category_id", data.categoryId);
        }

        const { data: rows, error } = await query;
        if (error || !rows) return [];

        const candidates: (InStockAlternative & { _score: number })[] = [];
        for (const p of rows) {
          const variants = (p.product_variants ?? []) as unknown as {
            id: string;
            is_active: boolean;
            inventory: { available: number } | { available: number }[] | null;
          }[];
          let inStockVariants = 0;
          for (const v of variants) {
            if (!v.is_active) continue;
            const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
            if (Number(inv?.available ?? 0) > 0) inStockVariants += 1;
          }
          if (inStockVariants === 0) continue;

          const imgs = [...((p.product_images ?? []) as { url: string; position: number }[])].sort(
            (a, b) => a.position - b.position,
          );
          const effective =
            p.promo_price != null && p.promo_price < p.price ? p.promo_price : p.price;
          const priceDiffRatio =
            data.priceTnd > 0 ? Math.abs(effective - data.priceTnd) / data.priceTnd : 0;
          const ratingBonus = Number(p.rating_avg ?? 0) * 0.15;
          candidates.push({
            id: p.id,
            slug: p.slug,
            name_fr: p.name_fr,
            name_ar: p.name_ar,
            brand: p.brand,
            price: Number(p.price),
            promo_price: p.promo_price == null ? null : Number(p.promo_price),
            image: imgs[0]?.url ?? null,
            inStockVariants,
            _score: priceDiffRatio - ratingBonus,
          });
        }

        return candidates
          .sort((a, b) => a._score - b._score)
          .slice(0, data.limit)
          .map(({ _score: _, ...rest }) => rest);
      },
    );
  });
