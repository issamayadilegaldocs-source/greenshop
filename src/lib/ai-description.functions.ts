import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  descriptionInputSchema,
  type DescriptionInputRaw,
  type DescriptionResponse,
} from "./ai-description.schema";
import { generateProductDescription } from "./ai/description.server";
import { checkAiFeatureGate, recordAiUsage } from "./ai/runtime.server";

/** Admin-only: write a ready-to-publish product description from its characteristics and a template. */
export const generateDescription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: DescriptionInputRaw) => descriptionInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<DescriptionResponse> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || !isAdmin)
      return { ok: false, code: "forbidden", error: "Fonction réservée aux administrateurs." };

    // Point 3: Refuse AI generation when OpenAI connector is in degraded mode
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: degraded } = await (context.supabase as any).rpc("get_degraded_connectors");
    if (Array.isArray(degraded) && degraded.includes("openai")) {
      return {
        ok: false,
        code: "denied",
        error: "Service IA momentanément indisponible (mode dégradé).",
      };
    }

    const { data: template, error } = await context.supabase
      .from("description_templates")
      .select("name, instructions, target_length, is_active")
      .eq("id", data.templateId)
      .maybeSingle();
    if (error || !template)
      return { ok: false, code: "template", error: "Modèle de description introuvable." };
    if (!template.is_active)
      return { ok: false, code: "template", error: "Ce modèle est désactivé." };

    const startedAt = performance.now();
    const gate = await checkAiFeatureGate("creative_studio", context.supabase);
    if (!gate.allowed) {
      await recordAiUsage({
        authClient: context.supabase,
        feature: "product_description",
        provider: "gate",
        promptSummary: data.productName,
        latencyMs: performance.now() - startedAt,
        outcome: "blocked",
        surface: "admin",
      });
      return { ok: false, code: "denied", error: gate.reason };
    }

    const res = await generateProductDescription(template, data, gate.config);
    await recordAiUsage({
      authClient: context.supabase,
      feature: "product_description",
      provider: gate.config.openaiApiKey ? "openai" : "template_fallback",
      model: gate.config.openaiApiKey ? gate.config.aiModel : "local-template",
      promptSummary: `${data.productName} (${data.languages})`,
      inputTokens: res.ok && res.usage ? res.usage.inputTokens : 0,
      outputTokens: res.ok && res.usage ? res.usage.outputTokens : 0,
      latencyMs: performance.now() - startedAt,
      outcome: res.ok ? (gate.config.openaiApiKey ? "success" : "fallback") : "error",
      surface: "admin",
    });
    return res;
  });
