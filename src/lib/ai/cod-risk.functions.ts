import { createServerFn } from "@tanstack/react-start";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { analyzeTunisianAddress } from "./checkout-coach";
import { buildLocalOrderScript, type ScriptChannel, type ScriptTone } from "./cod-risk";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";

const scriptInputSchema = z.object({
  orderId: z.string().uuid(),
  channel: z.enum(["whatsapp", "call"]).default("whatsapp"),
  tone: z.enum(["fr", "ar", "derja"]).default("fr"),
});

export type OrderScriptResult = {
  source: "openai" | "local_template";
  channel: ScriptChannel;
  tone: ScriptTone;
  text: string;
};

/**
 * Staff-gated generator for tailored COD confirmation WhatsApp messages & call scripts.
 * Never sends external messages automatically — produces a ready-to-copy / 1-click wa.me draft.
 */
export const generateOrderConfirmationScript = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof scriptInputSchema>) => scriptInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<OrderScriptResult> => {
    const startedAt = Date.now();
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    const [{ data: order, error: orderErr }, { data: settings }] = await Promise.all([
      sb
        .from("orders")
        .select(
          "id, reference, customer_name, city, address, instructions, total, payment_method, order_items(product_name, variant_label, quantity)",
        )
        .eq("id", data.orderId)
        .single(),
      sb.from("store_settings").select("store_name").eq("id", true).maybeSingle(),
    ]);

    if (orderErr || !order) throw new Error("Commande introuvable.");

    const storeName = settings?.store_name?.trim() || "Maison Noura";
    const items = (order.order_items ?? []) as {
      product_name: string;
      variant_label: string | null;
      quantity: number;
    }[];
    const itemsSummary =
      items
        .slice(0, 3)
        .map(
          (i) =>
            `${i.quantity}× ${i.product_name}${i.variant_label ? ` (${i.variant_label})` : ""}`,
        )
        .join(", ") + (items.length > 3 ? ` +${items.length - 3} autre(s)` : "");

    const addrCheck = analyzeTunisianAddress({
      address: order.address,
      selectedCity: order.city,
    });

    const localText = buildLocalOrderScript({
      storeName,
      reference: order.reference,
      customerName: order.customer_name,
      city: order.city,
      address: order.address,
      totalTnd: Number(order.total),
      itemsSummary: itemsSummary || "Votre sélection",
      tone: data.tone,
      channel: data.channel,
      addressNeedsClarification: addrCheck.status !== "ok",
      suggestedCity: addrCheck.suggestedCity,
    });

    const gate = await checkAiFeatureGate("ops_copilot", sb);
    if (!gate.allowed || !gate.config.openaiApiKey) {
      void recordAiUsage({
        authClient: sb,
        feature: "cod_confirmation_script",
        provider: "local_engine",
        model: "local_template",
        promptSummary: `${data.channel}/${data.tone}:${order.reference}`,
        latencyMs: Date.now() - startedAt,
        outcome: gate.allowed ? "fallback" : "blocked",
        surface: "admin",
      });
      return {
        source: "local_template",
        channel: data.channel,
        tone: data.tone,
        text: localText,
      };
    }

    try {
      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      const toneGuide =
        data.tone === "derja"
          ? "Écris en derja tunisienne chaleureuse et polie en caractères latins (style naturel WhatsApp Tunisie, lisible et pro, pas familier à l'excès)."
          : data.tone === "ar"
            ? "اكتب باللغة العربية الفصحى الواضحة والودودة."
            : "Écris en français naturel, chaleureux et professionnel (style service client Tunisie).";

      const channelGuide =
        data.channel === "call"
          ? "Format: 3 courtes étapes numérotées (Ouverture, Vérification adresse/montant, Clôture) lisibles en 20 secondes au téléphone."
          : "Format: un message WhatsApp court (max 5 lignes), clair, avec confirmation simple (« OK »).";

      const addrFlag =
        addrCheck.status === "city_mismatch" && addrCheck.suggestedCity
          ? `ATTENTION ADRESSE: l'adresse mentionne ${addrCheck.matchedAlias} (${addrCheck.suggestedCity}) mais la ville choisie est ${order.city}. Demande poliment de confirmer la bonne ville.`
          : addrCheck.status === "too_vague"
            ? `ATTENTION ADRESSE: l'adresse semble courte/imprécise. Demande poliment un repère proche ou le nom de la rue.`
            : "L'adresse semble complète : demande une simple confirmation.";

      const result = await generateText({
        model: openai(gate.config.aiModel),
        temperature: 0.35,
        system: `Tu es assistant service client pour ${sanitizeUntrustedPromptData(storeName, 80)} (e-commerce Tunisie, paiement COD).
${toneGuide}
${channelGuide}
Ne fabrique aucune information absente des données commande. Renvoie uniquement le texte prêt à utiliser, sans guillemets englobants ni préambule.`,
        prompt: `Commande: ${order.reference}
Client: ${sanitizeUntrustedPromptData(order.customer_name, 80)}
Articles: ${sanitizeUntrustedPromptData(itemsSummary, 240)}
Total COD: ${Number(order.total).toFixed(3)} DT
Ville: ${sanitizeUntrustedPromptData(order.city, 60)}
Adresse: ${sanitizeUntrustedPromptData(order.address, 200)}
${addrFlag}`,
      });

      const text = result.text.trim() || localText;
      const usage = result.totalUsage ?? result.usage;
      void recordAiUsage({
        authClient: sb,
        feature: "cod_confirmation_script",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: `${data.channel}/${data.tone}:${order.reference}`,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });

      return {
        source: "openai",
        channel: data.channel,
        tone: data.tone,
        text,
      };
    } catch {
      void recordAiUsage({
        authClient: sb,
        feature: "cod_confirmation_script",
        provider: "local_engine",
        model: gate.config.aiModel,
        promptSummary: `cod-script-err:${order.reference}`,
        latencyMs: Date.now() - startedAt,
        outcome: "error",
        surface: "admin",
      });
      return {
        source: "local_template",
        channel: data.channel,
        tone: data.tone,
        text: localText,
      };
    }
  });
