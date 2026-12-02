import { createServerFn } from "@tanstack/react-start";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  buildAuditExecutivePlan,
  type AuditActionStep,
  type AuditFindingInput,
} from "./finance-audit";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";

const auditSummaryInputSchema = z.object({
  runId: z.string().uuid(),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export type AuditExecutiveSummaryResult = {
  source: "openai" | "local_engine";
  score100: number;
  executiveBrief: string;
  steps: AuditActionStep[];
};

/**
 * Generates an executive 5-step remediation plan from the selected Audit Total run.
 */
export const generateAuditExecutiveSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof auditSummaryInputSchema>) =>
    auditSummaryInputSchema.parse(input),
  )
  .handler(async ({ data, context }): Promise<AuditExecutiveSummaryResult> => {
    const startedAt = Date.now();
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    const [{ data: run, error: runErr }, { data: findings, error: findErr }] = await Promise.all([
      sb.from("audit_runs").select("id, score_100, summary").eq("id", data.runId).single(),
      sb
        .from("audit_findings")
        .select(
          "id, domain, title_fr, title_ar, status, severity, recommended_action, resolution_status",
        )
        .eq("run_id", data.runId)
        .limit(200),
    ]);

    if (runErr || !run) throw new Error("Exécution d'audit introuvable.");
    if (findErr) throw new Error(findErr.message);

    const typedFindings = (findings ?? []) as AuditFindingInput[];
    const steps = buildAuditExecutivePlan(typedFindings);
    const score100 = Number(run.score_100 ?? 0);

    const localBrief =
      steps.length === 0
        ? data.locale === "ar"
          ? `نتيجة التدقيق ${score100}/100: لا توجد ملاحظات عالقة ذات أولوية.`
          : `Score d'audit ${score100}/100 : aucune anomalie non résolue détectée.`
        : data.locale === "ar"
          ? `نتيجة التدقيق ${score100}/100 — الأولوية القصوى (${steps.length} إجراءات): ابدأ بـ «${steps[0]!.titleAr}» في قسم ${steps[0]!.domain}.`
          : `Score d'audit ${score100}/100 — Plan prioritaire en ${steps.length} étape(s) : traitez d'abord « ${steps[0]!.titleFr} » (${steps[0]!.domain}).`;

    const gate = await checkAiFeatureGate("ops_copilot", sb);
    if (!gate.allowed || !gate.config.openaiApiKey || steps.length === 0) {
      void recordAiUsage({
        authClient: sb,
        feature: "audit_executive_summary",
        provider: "local_engine",
        model: "audit_ranker",
        promptSummary: `audit-plan:${run.id}`,
        latencyMs: Date.now() - startedAt,
        outcome: gate.allowed ? "fallback" : "blocked",
        surface: "admin",
      });
      return { source: "local_engine", score100, executiveBrief: localBrief, steps };
    }

    try {
      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      const lines = steps
        .map(
          (s) =>
            `${s.priority}. [${s.severity}/${s.domain}] ${sanitizeUntrustedPromptData(s.titleFr, 120)} -> ${sanitizeUntrustedPromptData(s.actionFr, 140)}`,
        )
        .join("\n");

      const result = await generateText({
        model: openai(gate.config.aiModel),
        temperature: 0.25,
        system: `Tu es directeur opérationnel e-commerce pour Maison Noura.
Résume les constats d'audit en 3 phrases exécutives maximum (sans inventer de faits).
${data.locale === "ar" ? "Écris en arabe moderne clair." : "Écris en français clair et direct."}`,
        prompt: `Score Audit Total: ${score100}/100\nTop 5 actions:\n${lines}`,
      });

      const brief = result.text.trim() || localBrief;
      const usage = result.totalUsage ?? result.usage;
      void recordAiUsage({
        authClient: sb,
        feature: "audit_executive_summary",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: `audit-plan:${run.id}`,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });
      return { source: "openai", score100, executiveBrief: brief, steps };
    } catch {
      return { source: "local_engine", score100, executiveBrief: localBrief, steps };
    }
  });
