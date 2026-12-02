import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  socialCampaignInputSchema,
  type SocialCampaignInputRaw,
  type SocialCampaignResponse,
} from "./ai-social.schema";
import { generateSocialCampaign } from "./ai/social.server";
import { checkAiFeatureGate, recordAiUsage } from "./ai/runtime.server";

/**
 * Admin/staff-gated server function: generates a complete Facebook + Instagram +
 * Meta Ads + 4-scene promotional video storyboard pack for a chosen product.
 */
export const generateSocialPack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: SocialCampaignInputRaw) => socialCampaignInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<SocialCampaignResponse> => {
    const { data: isStaff, error: roleError } = await context.supabase.rpc("is_staff");
    if (roleError || !isStaff) {
      return {
        ok: false,
        code: "forbidden",
        error: "Fonction réservée à l'équipe et aux administrateurs.",
      };
    }
    const startedAt = performance.now();
    const gate = await checkAiFeatureGate("creative_studio", context.supabase);
    if (!gate.allowed) {
      await recordAiUsage({
        authClient: context.supabase,
        feature: "social_studio",
        provider: "gate",
        promptSummary: `${data.productName} (${data.goal})`,
        latencyMs: performance.now() - startedAt,
        outcome: "blocked",
        surface: "admin",
      });
      return { ok: false, code: "forbidden", error: gate.reason };
    }
    const res = await generateSocialCampaign(data, gate.config);
    await recordAiUsage({
      authClient: context.supabase,
      feature: "social_studio",
      provider: res.ok && res.source === "openai" ? "openai" : "template_fallback",
      model: res.ok && res.source === "openai" ? gate.config.aiModel : "local-template",
      promptSummary: `${data.productName} (${data.goal})`,
      inputTokens: res.ok && res.usage ? res.usage.inputTokens : 0,
      outputTokens: res.ok && res.usage ? res.usage.outputTokens : 0,
      latencyMs: performance.now() - startedAt,
      outcome: res.ok ? (res.source === "openai" ? "success" : "fallback") : "error",
      surface: "admin",
    });
    return res;
  });
