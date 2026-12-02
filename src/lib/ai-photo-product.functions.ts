import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkAiFeatureGate, estimateImageCostUsd, recordAiUsage } from "./ai/runtime.server";
import { analyzePhotoToProduct, generateProductMarketingPhoto } from "./ai/photo-product.server";
import {
  marketingPhotoInputSchema,
  photoAnalyzeInputSchema,
  type MarketingPhotoRaw,
  type MarketingPhotoResponse,
  type PhotoAnalyzeRaw,
  type PhotoAnalyzeResponse,
} from "./ai-photo-product.schema";

/** Admin-only: analyze an uploaded product photo and draft the complete FR/AR product sheet. */
export const analyzeProductPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: PhotoAnalyzeRaw) => photoAnalyzeInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<PhotoAnalyzeResponse> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || !isAdmin) {
      return {
        ok: false,
        code: "forbidden",
        error: "Fonction réservée aux administrateurs.",
      };
    }
    const startedAt = performance.now();
    const gate = await checkAiFeatureGate("creative_studio", context.supabase);
    if (!gate.allowed) {
      await recordAiUsage({
        authClient: context.supabase,
        feature: "photo_to_product",
        provider: "gate",
        promptSummary: data.hint || "photo analyze",
        latencyMs: performance.now() - startedAt,
        outcome: "blocked",
        surface: "admin",
      });
      return { ok: false, code: "forbidden", error: gate.reason };
    }
    const res = await analyzePhotoToProduct(data, gate.config);
    await recordAiUsage({
      authClient: context.supabase,
      feature: "photo_to_product",
      provider: "openai",
      model: gate.config.aiModel,
      promptSummary: res.ok ? res.data.name_fr : data.hint || "photo analyze",
      inputTokens: res.ok && res.usage ? res.usage.inputTokens : 0,
      outputTokens: res.ok && res.usage ? res.usage.outputTokens : 0,
      latencyMs: performance.now() - startedAt,
      outcome: res.ok ? "success" : "error",
      surface: "admin",
    });
    return res;
  });

/** Admin-only: generate a clean studio or lifestyle marketing photo from the uploaded product image. */
export const generateMarketingPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: MarketingPhotoRaw) => marketingPhotoInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<MarketingPhotoResponse> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || !isAdmin) {
      return {
        ok: false,
        code: "forbidden",
        error: "Fonction réservée aux administrateurs.",
      };
    }
    const startedAt = performance.now();
    const gate = await checkAiFeatureGate("creative_studio", context.supabase);
    if (!gate.allowed) {
      await recordAiUsage({
        authClient: context.supabase,
        feature: "marketing_photo",
        provider: "gate",
        promptSummary: `${data.productName} (${data.style})`,
        latencyMs: performance.now() - startedAt,
        outcome: "blocked",
        surface: "admin",
      });
      return { ok: false, code: "forbidden", error: gate.reason };
    }
    const res = await generateProductMarketingPhoto(data, gate.config);
    await recordAiUsage({
      authClient: context.supabase,
      feature: "marketing_photo",
      provider: "openai",
      model: gate.config.imageModel,
      promptSummary: `${data.productName} (${data.style})`,
      estimatedCostUsd: res.ok ? estimateImageCostUsd(gate.config.imageModel) : 0,
      latencyMs: performance.now() - startedAt,
      outcome: res.ok ? "success" : "error",
      surface: "admin",
    });
    return res;
  });
