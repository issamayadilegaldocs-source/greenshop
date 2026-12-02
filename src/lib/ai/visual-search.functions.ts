import { enforceRateLimit } from "../rate-limit.server";
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { checkAiFeatureGate, recordAiUsage } from "./runtime.server";

function createPublicClient() {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
}

const visualSearchInput = z.object({
  imageDataUrl: z.string().min(20).max(8_000_000),
  filenameHint: z.string().max(160).optional(),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export type VisualSearchResult = {
  keywords: string[];
  mode: "openai_vision" | "catalog_matcher";
  matches: {
    id: string;
    slug: string;
    name_fr: string;
    name_ar: string;
    price: number;
    promo_price: number | null;
    image_url: string | null;
  }[];
};

export const visualSearchProducts = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof visualSearchInput>) => visualSearchInput.parse(input))
  .handler(async ({ data }): Promise<VisualSearchResult> => {
    const sb = createPublicClient();
    await enforceRateLimit(sb, "ai", 10, 600);
    const startedAt = performance.now();
    let keywords: string[] = [];
    let mode: VisualSearchResult["mode"] = "catalog_matcher";
    let inputTokens = 0;
    let outputTokens = 0;

    const gate = await checkAiFeatureGate("search_semantic", sb);
    try {
      if (gate.allowed && gate.config.openaiApiKey) {
        const provider = createOpenAI({ apiKey: gate.config.openaiApiKey });
        const { text, usage } = await generateText({
          model: provider.chat(gate.config.aiModel),
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "Identifie cet objet e-commerce en 4 à 6 mots-clés français simples séparés par des virgules (ex: robe, veste, écouteurs, casque, friteuse, bouilloire, lampe, sac, enceinte, parfum). Réponds uniquement avec les mots-clés.",
                },
                { type: "image", image: data.imageDataUrl },
              ],
            },
          ],
          maxRetries: 0,
        });
        inputTokens = usage?.inputTokens ?? 0;
        outputTokens = usage?.outputTokens ?? 0;
        keywords = text
          .split(/[,;\n]+/)
          .map((w) => w.trim().toLowerCase())
          .filter((w) => w.length >= 3)
          .slice(0, 6);
        if (keywords.length > 0) mode = "openai_vision";
      }
    } catch {
      // Fallback to catalog matcher
    }

    await recordAiUsage({
      feature: "visual_search",
      provider: mode === "openai_vision" ? "openai" : "catalog_matcher",
      model: mode === "openai_vision" ? gate.config.aiModel : "keyword-matcher",
      promptSummary: keywords.join(", ") || data.filenameHint || "visual_search",
      inputTokens,
      outputTokens,
      latencyMs: performance.now() - startedAt,
      outcome: mode === "openai_vision" ? "success" : gate.allowed ? "fallback" : "blocked",
      surface: "storefront",
    });

    if (keywords.length === 0 && data.filenameHint) {
      keywords = data.filenameHint
        .replace(/\.[a-z0-9]+$/i, "")
        .split(/[^a-zA-Z0-9\u0600-\u06FF]+/)
        .map((w) => w.trim().toLowerCase())
        .filter((w) => w.length >= 3 && !["img", "photo", "image", "screenshot", "dsc"].includes(w))
        .slice(0, 5);
    }

    const { data: prods } = await sb
      .from("products")
      .select(
        "id, slug, name_fr, name_ar, price, promo_price, description_fr, product_images(url, position)",
      )
      .eq("status", "published")
      .limit(80);

    const scored = (prods ?? []).map((p) => {
      const hay = `${p.name_fr} ${p.name_ar} ${p.description_fr ?? ""}`.toLowerCase();
      let score = 0;
      for (const k of keywords) {
        if (hay.includes(k)) score += 3;
      }
      const imgs = Array.isArray(p.product_images) ? p.product_images : [];
      const firstImg =
        [...imgs].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ?? null;
      return {
        score,
        item: {
          id: p.id,
          slug: p.slug,
          name_fr: p.name_fr,
          name_ar: p.name_ar ?? p.name_fr,
          price: Number(p.price),
          promo_price: p.promo_price != null ? Number(p.promo_price) : null,
          image_url: firstImg,
        },
      };
    });

    scored.sort((a, b) => b.score - a.score);
    const positive = scored.filter((s) => s.score > 0);
    const top = (positive.length > 0 ? positive : scored).slice(0, 4).map((s) => s.item);

    return { keywords, mode, matches: top };
  });
