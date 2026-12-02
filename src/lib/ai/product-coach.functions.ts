import { createServerFn } from "@tanstack/react-start";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";

const quickFixInputSchema = z.object({
  mode: z.enum(["complete_arabic", "generate_seo"]),
  nameFr: z.string().trim().min(2).max(160),
  nameAr: z.string().trim().max(160).optional().nullable(),
  categoryLabel: z.string().trim().max(200).optional().nullable(),
  brand: z.string().trim().max(80).optional().nullable(),
  descFr: z.string().trim().max(6000).optional().nullable(),
  descAr: z.string().trim().max(6000).optional().nullable(),
});

export type ProductQuickFixInput = z.input<typeof quickFixInputSchema>;

const arabicOutputSchema = z.object({
  name_ar: z.string().min(2).max(160),
  description_ar: z.string().min(10).max(5000),
  seo_title_ar: z.string().min(4).max(70),
  seo_description_ar: z.string().min(10).max(165),
});

const seoOutputSchema = z.object({
  seo_title_fr: z.string().min(4).max(70),
  seo_description_fr: z.string().min(10).max(165),
  seo_title_ar: z.string().min(4).max(70),
  seo_description_ar: z.string().min(10).max(165),
});

export type ProductQuickFixResult = {
  source: "openai" | "local_fallback";
  name_ar?: string;
  description_ar?: string;
  seo_title_fr?: string;
  seo_description_fr?: string;
  seo_title_ar?: string;
  seo_description_ar?: string;
};

function cleanPlain(s: string, max: number): string {
  return s
    .replace(/\*\*/g, "")
    .replace(/^#+\s*/gm, "")
    .trim()
    .slice(0, max);
}

export const runProductCoachQuickFix = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: ProductQuickFixInput) => quickFixInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<ProductQuickFixResult> => {
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) {
      throw new Error("Accès réservé à l'équipe catalogue.");
    }

    const startedAt = performance.now();
    const gate = await checkAiFeatureGate("ops_copilot", sb);
    const nameFr = sanitizeUntrustedPromptData(data.nameFr, 160);
    const descFr = sanitizeUntrustedPromptData(data.descFr ?? "", 3000);
    const brand = sanitizeUntrustedPromptData(data.brand ?? "", 80);
    const cat = sanitizeUntrustedPromptData(data.categoryLabel ?? "", 180);

    const buildFallback = (): ProductQuickFixResult => {
      const seoTitleFr = cleanPlain(`${nameFr}${brand ? ` — ${brand}` : ""} | Maison Noura`, 68);
      const seoDescFr = cleanPlain(
        `${nameFr}${cat ? ` (${cat})` : ""}. Livraison rapide partout en Tunisie (24 gouvernorats) et paiement à la livraison chez Maison Noura.`,
        158,
      );
      const nameAr = data.nameAr?.trim() || nameFr;
      const seoTitleAr = cleanPlain(`${nameAr} | دار نورة تونس`, 68);
      const seoDescAr = cleanPlain(
        `اكتشف ${nameAr} لدى دار نورة — توصيل سريع إلى جميع ولايات تونس مع الدفع عند الاستلام.`,
        158,
      );

      if (data.mode === "complete_arabic") {
        return {
          source: "local_fallback",
          name_ar: nameAr,
          description_ar: cleanPlain(
            `${nameAr}${brand ? ` (${brand})` : ""} متوفر الآن لدى دار نورة.\n\n• تصميم عملي وجودة مختارة بعناية.\n• توصيل سريع إلى 24 ولاية في تونس.\n• الدفع عند الاستلام بكل أمان.`,
            5000,
          ),
          seo_title_ar: seoTitleAr,
          seo_description_ar: seoDescAr,
        };
      }
      return {
        source: "local_fallback",
        seo_title_fr: seoTitleFr,
        seo_description_fr: seoDescFr,
        seo_title_ar: seoTitleAr,
        seo_description_ar: seoDescAr,
      };
    };

    if (!gate.allowed || !gate.config.openaiApiKey) {
      const fb = buildFallback();
      await recordAiUsage({
        authClient: sb,
        feature: `product_coach_${data.mode}`,
        provider: "local_fallback",
        model: "template",
        promptSummary: nameFr,
        latencyMs: performance.now() - startedAt,
        outcome: gate.allowed ? "fallback" : "blocked",
        surface: "admin",
      });
      return fb;
    }

    const provider = createOpenAI({ apiKey: gate.config.openaiApiKey });

    try {
      if (data.mode === "complete_arabic") {
        const { output, usage } = await generateText({
          model: provider.chat(gate.config.aiModel),
          system: [
            "Tu es rédacteur e-commerce bilingue FR→AR pour Maison Noura (Tunisie).",
            "Adapte la fiche produit française ci-dessous en arabe standard moderne naturel et fluide (pas une traduction littérale mot à mot). Conserve les noms de marques/modèles en caractères latins si pertinent.",
            "Règles : texte brut sans Markdown (** ou #), puces « • », n'invente aucune caractéristique absente, ne mentionne aucun prix.",
          ].join("\n"),
          prompt: [
            `Nom FR : ${nameFr}`,
            ...(brand ? [`Marque : ${brand}`] : []),
            ...(cat ? [`Catégorie : ${cat}`] : []),
            ...(descFr ? [`Description FR :\n${descFr}`] : []),
          ].join("\n"),
          output: Output.object({ schema: arabicOutputSchema }),
          maxRetries: 0,
        });

        await recordAiUsage({
          authClient: sb,
          feature: "product_coach_complete_arabic",
          provider: "openai",
          model: gate.config.aiModel,
          promptSummary: nameFr,
          inputTokens: usage?.inputTokens ?? 0,
          outputTokens: usage?.outputTokens ?? 0,
          latencyMs: performance.now() - startedAt,
          outcome: "success",
          surface: "admin",
        });

        return {
          source: "openai",
          name_ar: cleanPlain(output.name_ar, 160),
          description_ar: cleanPlain(output.description_ar, 5000),
          seo_title_ar: cleanPlain(output.seo_title_ar, 70),
          seo_description_ar: cleanPlain(output.seo_description_ar, 165),
        };
      }

      const { output, usage } = await generateText({
        model: provider.chat(gate.config.aiModel),
        system: [
          "Tu es expert SEO e-commerce Tunisie pour Maison Noura.",
          "Génère des balises Meta Title (≤ 60 caractères) et Meta Description (120–155 caractères) en français et en arabe, naturelles et orientées clic, sans inventer de spécification ni de prix.",
        ].join("\n"),
        prompt: [
          `Nom FR : ${nameFr}`,
          ...(data.nameAr ? [`Nom AR : ${sanitizeUntrustedPromptData(data.nameAr, 160)}`] : []),
          ...(brand ? [`Marque : ${brand}`] : []),
          ...(cat ? [`Catégorie : ${cat}`] : []),
          ...(descFr ? [`Extrait description :\n${descFr.slice(0, 1200)}`] : []),
        ].join("\n"),
        output: Output.object({ schema: seoOutputSchema }),
        maxRetries: 0,
      });

      await recordAiUsage({
        authClient: sb,
        feature: "product_coach_generate_seo",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: nameFr,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: performance.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });

      return {
        source: "openai",
        seo_title_fr: cleanPlain(output.seo_title_fr, 70),
        seo_description_fr: cleanPlain(output.seo_description_fr, 165),
        seo_title_ar: cleanPlain(output.seo_title_ar, 70),
        seo_description_ar: cleanPlain(output.seo_description_ar, 165),
      };
    } catch (err) {
      console.error("[product-coach] OpenAI quick-fix fallback:", err);
      const fb = buildFallback();
      await recordAiUsage({
        authClient: sb,
        feature: `product_coach_${data.mode}`,
        provider: "local_fallback",
        model: "template",
        promptSummary: nameFr,
        latencyMs: performance.now() - startedAt,
        outcome: "fallback",
        surface: "admin",
      });
      return fb;
    }
  });
