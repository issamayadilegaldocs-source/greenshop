import { createServerFn } from "@tanstack/react-start";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeTunisianPhone } from "@/lib/ops/tunisia-ops";
import {
  buildLocalReturnCustomerMessage,
  buildLocalReviewBrandReply,
  classifyReturnReason,
} from "./returns-reviews";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";

const returnDraftInputSchema = z.object({
  returnId: z.string().uuid(),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export type ReturnDraftResult = {
  source: "openai" | "local_template";
  message: string;
  customerPhone: string | null;
  customerName: string;
};

/**
 * Staff-gated AI drafter for SAV return/exchange customer follow-up messages.
 */
export const draftReturnCustomerMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof returnDraftInputSchema>) =>
    returnDraftInputSchema.parse(input),
  )
  .handler(async ({ data, context }): Promise<ReturnDraftResult> => {
    const startedAt = Date.now();
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    const [{ data: ret, error: retErr }, { data: settings }] = await Promise.all([
      sb
        .from("returns")
        .select(
          "id, reference, status, reason, description, resolution_type, exchange_note, orders!returns_order_id_fkey(reference, customer_name, phone)",
        )
        .eq("id", data.returnId)
        .single(),
      sb.from("store_settings").select("store_name").eq("id", true).maybeSingle(),
    ]);

    if (retErr || !ret) throw new Error("Demande de retour introuvable.");

    const ord = Array.isArray(ret.orders) ? ret.orders[0] : ret.orders;
    const storeName = settings?.store_name?.trim() || "Maison Noura";
    const customerName = ord?.customer_name?.trim() || "Client";
    const orderReference = ord?.reference?.trim() || "";
    const customerPhone = ord?.phone ? normalizeTunisianPhone(ord.phone) : null;
    const classification = classifyReturnReason(ret.reason, ret.description);

    const localMessage = buildLocalReturnCustomerMessage({
      storeName,
      customerName,
      returnReference: ret.reference,
      orderReference,
      status: ret.status,
      resolutionType:
        ret.resolution_type === "exchange" || ret.resolution_type === "refund"
          ? ret.resolution_type
          : null,
      exchangeNote: ret.exchange_note,
      category: classification.category,
      locale: data.locale,
    });

    const gate = await checkAiFeatureGate("ops_copilot", sb);
    if (!gate.allowed || !gate.config.openaiApiKey) {
      void recordAiUsage({
        authClient: sb,
        feature: "return_reply_draft",
        provider: "local_engine",
        model: "local_template",
        promptSummary: `return-draft:${ret.reference}/${data.locale}`,
        latencyMs: Date.now() - startedAt,
        outcome: gate.allowed ? "fallback" : "blocked",
        surface: "admin",
      });
      return {
        source: "local_template",
        message: localMessage,
        customerPhone,
        customerName,
      };
    }

    try {
      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      const langRule =
        data.locale === "ar"
          ? "اكتب رسالة قصيرة ومهنية وودودة باللغة العربية الواضحة (3 إلى 4 أسطر كحد أقصى)."
          : "Écris un message court, empathique et professionnel en français (3 à 4 lignes max).";

      const result = await generateText({
        model: openai(gate.config.aiModel),
        temperature: 0.35,
        system: `Tu rédiges des réponses SAV pour ${sanitizeUntrustedPromptData(storeName, 80)} (e-commerce Tunisie).
${langRule}
Ne promets aucun remboursement ou geste commercial non indiqué dans le statut. Si le motif concerne la taille et que la demande est un remboursement, mentionne gentiment qu'un échange rapide est possible. Renvoie uniquement le texte prêt à envoyer.`,
        prompt: `Client: ${sanitizeUntrustedPromptData(customerName, 80)}
Réf. retour: ${ret.reference} (Commande ${orderReference})
Statut: ${ret.status}
Type: ${ret.resolution_type ?? "refund"}
Motif: ${sanitizeUntrustedPromptData(ret.reason, 180)}
Détails: ${sanitizeUntrustedPromptData(ret.description ?? "", 250)}
Souhait échange: ${sanitizeUntrustedPromptData(ret.exchange_note ?? "", 180)}`,
      });

      const message = result.text.trim() || localMessage;
      const usage = result.totalUsage ?? result.usage;
      void recordAiUsage({
        authClient: sb,
        feature: "return_reply_draft",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: `return-draft:${ret.reference}/${data.locale}`,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });
      return { source: "openai", message, customerPhone, customerName };
    } catch {
      void recordAiUsage({
        authClient: sb,
        feature: "return_reply_draft",
        provider: "local_engine",
        model: gate.config.aiModel,
        promptSummary: `return-draft-err:${ret.reference}`,
        latencyMs: Date.now() - startedAt,
        outcome: "error",
        surface: "admin",
      });
      return { source: "local_template", message: localMessage, customerPhone, customerName };
    }
  });

const reviewReplyInputSchema = z.object({
  reviewId: z.string().uuid(),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export type ReviewReplyDraftResult = {
  source: "openai" | "local_template";
  reply: string;
};

/**
 * Staff-gated 1-click brand reply generator for customer product reviews (FR / AR).
 */
export const draftReviewBrandReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof reviewReplyInputSchema>) =>
    reviewReplyInputSchema.parse(input),
  )
  .handler(async ({ data, context }): Promise<ReviewReplyDraftResult> => {
    const startedAt = Date.now();
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    const [{ data: rev, error: revErr }, { data: settings }] = await Promise.all([
      sb
        .from("reviews")
        .select("id, rating, comment, author_name, products(name_fr, name_ar)")
        .eq("id", data.reviewId)
        .single(),
      sb.from("store_settings").select("store_name").eq("id", true).maybeSingle(),
    ]);

    if (revErr || !rev) throw new Error("Avis introuvable.");

    const prod = Array.isArray(rev.products) ? rev.products[0] : rev.products;
    const storeName = settings?.store_name?.trim() || "Maison Noura";
    const productName = (data.locale === "ar" && prod?.name_ar) || prod?.name_fr || "cet article";

    const localReply = buildLocalReviewBrandReply({
      storeName,
      authorName: rev.author_name,
      productName,
      rating: Number(rev.rating),
      locale: data.locale,
    });

    const gate = await checkAiFeatureGate("ops_copilot", sb);
    if (!gate.allowed || !gate.config.openaiApiKey) {
      void recordAiUsage({
        authClient: sb,
        feature: "review_brand_reply",
        provider: "local_engine",
        model: "local_template",
        promptSummary: `review-reply:${rev.id}/${data.locale}`,
        latencyMs: Date.now() - startedAt,
        outcome: gate.allowed ? "fallback" : "blocked",
        surface: "admin",
      });
      return { source: "local_template", reply: localReply };
    }

    try {
      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      const langRule =
        data.locale === "ar"
          ? "اكتب رداً رسمياً ودوداً ومختصراً باللغة العربية (جملتان إلى 3 جمل)."
          : "Écris une réponse de marque élégante, chaleureuse et concise en français (2 à 3 phrases).";

      const result = await generateText({
        model: openai(gate.config.aiModel),
        temperature: 0.35,
        system: `Tu réponds aux avis clients au nom de la marque ${sanitizeUntrustedPromptData(storeName, 80)} (e-commerce Tunisie).
${langRule}
- Remercie sincèrement si l'avis est positif.
- Si l'avis est mitigé ou négatif, montre de l'empathie, ne sois jamais défensif et invite à contacter le service client pour trouver une solution.
- Ne promets pas de remboursement automatique. Renvoie uniquement la réponse prête à publier/envoyer.`,
        prompt: `Produit: ${sanitizeUntrustedPromptData(productName, 120)}
Auteur: ${sanitizeUntrustedPromptData(rev.author_name ?? "Client", 60)}
Note: ${rev.rating}/5
Commentaire: ${sanitizeUntrustedPromptData(rev.comment ?? "(sans commentaire)", 400)}`,
      });

      const reply = result.text.trim() || localReply;
      const usage = result.totalUsage ?? result.usage;
      void recordAiUsage({
        authClient: sb,
        feature: "review_brand_reply",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: `review-reply:${rev.id}/${data.locale}`,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });
      return { source: "openai", reply };
    } catch {
      void recordAiUsage({
        authClient: sb,
        feature: "review_brand_reply",
        provider: "local_engine",
        model: gate.config.aiModel,
        promptSummary: `review-reply-err:${rev.id}`,
        latencyMs: Date.now() - startedAt,
        outcome: "error",
        surface: "admin",
      });
      return { source: "local_template", reply: localReply };
    }
  });
