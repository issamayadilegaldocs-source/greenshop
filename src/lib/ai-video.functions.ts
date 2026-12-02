import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  aiVideoPollSchema,
  aiVideoStartSchema,
  pollGenerativeVideo,
  startGenerativeVideo,
  type AiVideoPollInput,
  type AiVideoPollResponse,
  type AiVideoStartRaw,
  type AiVideoStartResponse,
} from "./ai/video.server";

import { resolveAiConfig } from "./ai/config.server";
import { checkAiFeatureGate, recordAiUsage } from "./ai/runtime.server";

export const startAiProductVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: AiVideoStartRaw) => aiVideoStartSchema.parse(input))
  .handler(async ({ data, context }): Promise<AiVideoStartResponse> => {
    const { data: isStaff, error } = await context.supabase.rpc("is_staff");
    if (error || !isStaff) {
      return {
        ok: false,
        code: "forbidden",
        prompt: "",
        error: "Fonction réservée à l'équipe et aux administrateurs.",
      };
    }
    const startedAt = performance.now();
    const gate = await checkAiFeatureGate("creative_studio", context.supabase);
    if (!gate.allowed) {
      await recordAiUsage({
        authClient: context.supabase,
        feature: "promo_video",
        provider: "gate",
        promptSummary: data.productName,
        latencyMs: performance.now() - startedAt,
        outcome: "blocked",
        surface: "admin",
      });
      return { ok: false, code: "forbidden", prompt: "", error: gate.reason };
    }
    const res = await startGenerativeVideo(data, gate.config);
    await recordAiUsage({
      authClient: context.supabase,
      feature: "promo_video",
      provider: res.ok ? res.provider : "video_gate",
      model: res.ok ? "kling-v2.1" : null,
      promptSummary: data.productName,
      estimatedCostUsd: res.ok ? 0.25 : 0,
      latencyMs: performance.now() - startedAt,
      outcome: res.ok ? "success" : "error",
      surface: "admin",
    });
    return res;
  });

export const pollAiProductVideo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: AiVideoPollInput) => aiVideoPollSchema.parse(input))
  .handler(async ({ data, context }): Promise<AiVideoPollResponse> => {
    const { data: isStaff, error } = await context.supabase.rpc("is_staff");
    if (error || !isStaff) {
      return { ok: false, error: "Accès refusé." };
    }
    const aiConfig = await resolveAiConfig(context.supabase);
    return pollGenerativeVideo(data, aiConfig);
  });
