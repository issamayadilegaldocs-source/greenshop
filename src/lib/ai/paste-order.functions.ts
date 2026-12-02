import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkAiFeatureGate, recordAiUsage } from "./runtime.server";
import {
  parseOrderMessageWithAi,
  type PasteOrderCatalogVariant,
  type PasteOrderDraft,
} from "./paste-order.server";

const pasteOrderInputSchema = z.object({
  rawMessage: z.string().trim().min(5, "Collez un message client (5 caractères min).").max(2500),
});

export type PasteOrderInputRaw = z.input<typeof pasteOrderInputSchema>;

export const parsePasteToOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: PasteOrderInputRaw) => pasteOrderInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<PasteOrderDraft> => {
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) {
      throw new Error("Accès réservé à l'équipe commandes.");
    }

    const startedAt = performance.now();
    const [settingsRes, variantsRes] = await Promise.all([
      sb.from("store_settings").select("delivery_cities").eq("id", true).maybeSingle(),
      sb
        .from("product_variants")
        .select(
          "id, sku, price, promo_price, products(name_fr, name_ar), inventory(available), variant_attribute_values(option_id)",
        )
        .eq("is_active", true)
        .limit(300),
    ]);

    const rawVars = variantsRes.data ?? [];
    const optionIds = new Set<string>();
    for (const v of rawVars) {
      for (const av of v.variant_attribute_values ?? []) {
        if (av.option_id) optionIds.add(av.option_id);
      }
    }

    const optRes =
      optionIds.size > 0
        ? await sb
            .from("category_attribute_options")
            .select("id, value, label_fr")
            .in("id", [...optionIds])
        : { data: [] };

    const optById = new Map((optRes.data ?? []).map((o) => [o.id, o.label_fr || o.value]));

    const catalogVariants: PasteOrderCatalogVariant[] = rawVars.map((v) => {
      const prod = Array.isArray(v.products) ? v.products[0] : v.products;
      const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
      const labels = (v.variant_attribute_values ?? [])
        .map((av) => optById.get(av.option_id))
        .filter((x): x is string => Boolean(x));
      return {
        id: v.id,
        sku: v.sku,
        productName: prod?.name_fr ?? v.sku,
        productNameAr: prod?.name_ar ?? null,
        variantLabel: labels.length ? labels.join(" / ") : null,
        price: Number(v.price),
        promoPrice: v.promo_price != null ? Number(v.promo_price) : null,
        available: Number(inv?.available ?? 0),
      };
    });

    const allowedCities = settingsRes.data?.delivery_cities ?? [
      "Tunis",
      "Ariana",
      "Ben Arous",
      "Manouba",
      "Sousse",
      "Sfax",
      "Nabeul",
      "Bizerte",
      "Monastir",
      "Mahdia",
      "Kairouan",
      "Gabès",
      "Médenine",
      "Gafsa",
    ];

    const gate = await checkAiFeatureGate("ops_copilot", sb);
    const result = await parseOrderMessageWithAi({
      rawMessage: data.rawMessage,
      allowedCities,
      catalogVariants,
      config: gate.config,
      allowOpenAi: gate.allowed,
    });

    await recordAiUsage({
      authClient: sb,
      feature: "paste_to_order",
      provider: result.draft.source === "openai" ? "openai" : "tunisian_parser",
      model: result.draft.source === "openai" ? gate.config.aiModel : "local-parser",
      promptSummary: data.rawMessage.slice(0, 120),
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      latencyMs: performance.now() - startedAt,
      outcome: result.draft.source === "openai" ? "success" : gate.allowed ? "fallback" : "blocked",
      surface: "admin",
    });

    return result.draft;
  });
