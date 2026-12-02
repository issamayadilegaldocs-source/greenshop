import { createOpenAI } from "@ai-sdk/openai";
import { createServerFn } from "@tanstack/react-start";
import { generateText, Output } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  parseAutomationPromptLocal,
  WORKFLOW_ACTION_TYPES,
  type GeneratedWorkflowSpec,
} from "./automations-ai";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";

const nlInputSchema = z.object({
  prompt: z.string().trim().min(5).max(600),
});

const llmWorkflowSchema = z.object({
  name_fr: z.string().min(3).max(90),
  name_ar: z.string().min(3).max(90),
  description_fr: z.string().max(240),
  trigger_event: z.enum([
    "order_created",
    "low_stock",
    "order_delivered",
    "abandoned_cart",
    "cod_collected",
  ]),
  conditionField: z.string().min(1).max(40),
  conditionOp: z.enum(["eq", "neq", "gte", "lte", "contains"]),
  conditionValue: z.string().min(1).max(60),
  delay_minutes: z.number().int().min(0).max(10080),
  actionType: z.enum(WORKFLOW_ACTION_TYPES),
  actionLabel: z.string().min(4).max(140),
  rationale_fr: z.string().max(240),
});

export const generateWorkflowFromNaturalLanguage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => nlInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<GeneratedWorkflowSpec> => {
    const startedAt = performance.now();
    const sb = context.supabase;
    const { data: isStaff } = await sb.rpc("is_staff");
    if (!isStaff) {
      throw new Error("Accès réservé à l'équipe administration.");
    }

    const cleanPrompt = sanitizeUntrustedPromptData(data.prompt, 500);
    const localSpec = parseAutomationPromptLocal(cleanPrompt);

    const gate = await checkAiFeatureGate("ops_copilot", sb);
    if (!gate.allowed || !gate.config.openaiApiKey) {
      await recordAiUsage({
        authClient: sb,
        feature: "automation_nl_builder",
        provider: "local_parser",
        model: "deterministic-v1",
        promptSummary: cleanPrompt.slice(0, 120),
        latencyMs: performance.now() - startedAt,
        outcome: "fallback",
        surface: "admin",
      });
      return localSpec;
    }

    try {
      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      const res = await generateText({
        model: openai(gate.config.aiModel),
        output: Output.object({ schema: llmWorkflowSchema }),
        system: [
          "Tu es l'architecte d'automatisation e-commerce de Maison Noura (Tunisie, TND, COD).",
          "Convertis l'instruction de l'administrateur en un workflow structuré.",
          "Champs de payload disponibles par trigger :",
          "- order_created : total (number TND), city (string), status (string)",
          "- low_stock : available (number), sku (string)",
          "- order_delivered : total (number), status ('delivered')",
          "- abandoned_cart : subtotal_tnd (number), items_count (number)",
          "- cod_collected : collected_tnd (number), carrier (string)",
          "Actions autorisées (JAMAIS d'action destructive automatique sur prix/stock/remboursement) :",
          "- notify_admin : alerte équipe",
          "- ai_score_risk : scorer le risque COD et préparer un script d'appel",
          "- ai_classify_text : classifier le motif ou l'urgence",
          "- ai_draft_message : préparer un brouillon WhatsApp/Email soumis à validation",
        ].join("\n"),
        prompt: cleanPrompt,
      });

      const obj = res.output;
      const usage = res.totalUsage ?? res.usage;
      await recordAiUsage({
        authClient: sb,
        feature: "automation_nl_builder",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: cleanPrompt.slice(0, 120),
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: performance.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });

      return {
        source: "openai",
        ...obj,
      };
    } catch {
      await recordAiUsage({
        authClient: sb,
        feature: "automation_nl_builder",
        provider: "local_parser",
        model: "deterministic-v1",
        promptSummary: cleanPrompt.slice(0, 120),
        latencyMs: performance.now() - startedAt,
        outcome: "fallback",
        surface: "admin",
      });
      return localSpec;
    }
  });
