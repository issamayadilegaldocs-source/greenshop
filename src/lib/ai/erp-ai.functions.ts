import { createServerFn } from "@tanstack/react-start";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  evaluateLandedCostMargins,
  parseSupplierInvoiceTextLocal,
  verifyExtractedInvoiceMath,
  type InvoiceExtractionResult,
  type LandedCostMarginAlert,
} from "./erp-ai";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";

const landedMarginInputSchema = z.object({
  shipmentId: z.string().uuid(),
  targetMarginPct: z.number().min(10).max(80).default(35),
});

/**
 * Reactive ERP trigger called after `apply_shipment_landed_cost`:
 * checks if any product's real margin dropped below target and records an `ai_insights` alert.
 */
export const analyzeImportLandedCostMargins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof landedMarginInputSchema>) =>
    landedMarginInputSchema.parse(input),
  )
  .handler(async ({ data, context }): Promise<{ alerts: LandedCostMarginAlert[] }> => {
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    const { data: ship, error } = await sb
      .from("import_shipments")
      .select(
        "id, reference, purchase_orders(purchase_order_items(product_id, sku, product_name, landed_unit_cost_tnd, products(id, name_fr, price, promo_price)))",
      )
      .eq("id", data.shipmentId)
      .single();

    if (error || !ship) return { alerts: [] };

    const po = Array.isArray(ship.purchase_orders) ? ship.purchase_orders[0] : ship.purchase_orders;
    const items = (po?.purchase_order_items ?? []) as unknown as {
      product_id: string;
      sku: string;
      product_name: string;
      landed_unit_cost_tnd: number | null;
      products:
        | { id: string; name_fr: string; price: number; promo_price: number | null }
        | { id: string; name_fr: string; price: number; promo_price: number | null }[]
        | null;
    }[];

    const evalInputs = items
      .filter((i) => Number(i.landed_unit_cost_tnd ?? 0) > 0)
      .map((i) => {
        const prod = Array.isArray(i.products) ? i.products[0] : i.products;
        const sell =
          prod?.promo_price != null && Number(prod.promo_price) < Number(prod.price)
            ? Number(prod.promo_price)
            : Number(prod?.price ?? 0);
        return {
          productId: prod?.id ?? i.product_id,
          sku: i.sku,
          productName: prod?.name_fr ?? i.product_name,
          landedUnitCostTnd: Number(i.landed_unit_cost_tnd),
          sellingPriceTnd: sell,
        };
      });

    const alerts = evaluateLandedCostMargins(evalInputs, data.targetMarginPct);

    if (alerts.length > 0) {
      const worst = alerts[0]!;
      await sb.from("ai_insights").upsert(
        {
          dedupe_key: `import-margin:${ship.id}`,
          domain: "pricing",
          severity: worst.marginPct < 20 ? "critical" : "warning",
          target_permission: "products.manage",
          title_fr: `Érosion marge après import ${ship.reference} (${alerts.length} article(s))`,
          title_ar: `تآكل الهامش بعد الاستيراد ${ship.reference} (${alerts.length} منتج)`,
          summary_fr: `Le nouveau coût de revient de « ${worst.productName} » (${worst.landedUnitCostTnd.toFixed(3)} DT) réduit sa marge à ${worst.marginPct}%. Prix conseillé : ${worst.suggestedPriceTnd.toFixed(3)} DT.`,
          summary_ar: `التكلفة الجديدة لـ «${worst.productName}» (${worst.landedUnitCostTnd.toFixed(3)} د.ت) خفضت الهامش إلى ${worst.marginPct}%.`,
          entity_type: "import_shipment",
          entity_id: ship.id,
          impact_tnd: Math.max(0, worst.suggestedPriceTnd - worst.sellingPriceTnd),
          suggested_action: {
            to: "/admin/ai-center",
            labelFr: "Ajuster les prix",
            labelAr: "مراجعة الأسعار",
          },
          status: "active",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "dedupe_key" },
      );
    }

    return { alerts };
  });

const extractDocInputSchema = z.object({
  textContent: z.string().max(12000).optional().default(""),
  imageDataUrl: z.string().max(4_500_000).optional().nullable(),
});

const llmInvoiceSchema = z.object({
  currency: z.enum(["TND", "USD", "EUR", "CNY"]),
  supplier_hint: z.string().max(120).nullable(),
  declared_total: z.number().nonnegative().nullable(),
  lines: z
    .array(
      z.object({
        sku: z.string().max(60),
        product_name: z.string().max(160),
        quantity: z.number().int().min(1).max(100000),
        unit_cost: z.number().nonnegative(),
        weight_grams: z.number().int().min(0).max(500000).default(400),
      }),
    )
    .max(50),
  expenses: z
    .array(
      z.object({
        expense_type: z.enum(["shipping", "customs", "insurance", "taxes", "handling", "other"]),
        label: z.string().max(120),
        currency: z.enum(["TND", "USD", "EUR", "CNY"]),
        amount_foreign: z.number().nonnegative(),
      }),
    )
    .max(20),
});

/**
 * Staff-gated Supplier Invoice & Packing List OCR / structured extractor.
 * Matches extracted SKUs against live catalog variants and verifies mathematical line sums.
 */
export const extractSupplierInvoiceDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof extractDocInputSchema>) =>
    extractDocInputSchema.parse(input),
  )
  .handler(async ({ data, context }): Promise<InvoiceExtractionResult> => {
    const startedAt = Date.now();
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    const { data: variants } = await sb
      .from("product_variants")
      .select("id, product_id, sku, products(name_fr, weight_grams)")
      .eq("is_active", true)
      .limit(250);

    const catalogList = (variants ?? []).map((v) => {
      const prod = Array.isArray(v.products) ? v.products[0] : v.products;
      return {
        id: v.id,
        product_id: v.product_id,
        sku: v.sku,
        name_fr: prod?.name_fr ?? v.sku,
        weight_grams: prod?.weight_grams ?? 400,
      };
    });

    const localFallback = parseSupplierInvoiceTextLocal(data.textContent, catalogList);
    const gate = await checkAiFeatureGate("ops_copilot", sb);

    if (
      !gate.allowed ||
      !gate.config.openaiApiKey ||
      (!data.textContent.trim() && !data.imageDataUrl)
    ) {
      void recordAiUsage({
        authClient: sb,
        feature: "ocr_supplier_invoice",
        provider: "local_engine",
        model: "local_parser",
        promptSummary: `invoice-parse:${localFallback.lines.length} lines`,
        latencyMs: Date.now() - startedAt,
        outcome: gate.allowed ? "fallback" : "blocked",
        surface: "admin",
      });
      return localFallback;
    }

    try {
      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const contentParts: any[] = [
        {
          type: "text",
          text: `Extrais les lignes produits (SKU, nom, quantité, coût unitaire, poids en grammes si présent), la devise (TND/USD/EUR/CNY), le total déclaré et les éventuels frais annexes (fret, douane, assurance, transitaire).
Catalogue interne connu (pour associer les SKUs si possible):
${catalogList
  .slice(0, 80)
  .map((c) => `${c.sku}: ${c.name_fr}`)
  .join("\n")}

Texte facture / packing list:
${sanitizeUntrustedPromptData(data.textContent, 8000)}`,
        },
      ];
      if (data.imageDataUrl && data.imageDataUrl.startsWith("data:image/")) {
        contentParts.push({ type: "image", image: data.imageDataUrl });
      }

      const result = await generateText({
        model: openai(gate.config.aiModel),
        temperature: 0.1,
        output: Output.object({ schema: llmInvoiceSchema }),
        system:
          "Tu es un extracteur OCR comptable ERP pour Maison Noura (imports Chine/Tunisie). Extrais uniquement les montants et quantités lus sur le document sans rien inventer.",
        messages: [{ role: "user", content: contentParts }],
      });

      const out = result.output;
      const skuMap = new Map(catalogList.map((c) => [c.sku.toLowerCase(), c]));
      const lines = out.lines.map((l) => {
        const matched = skuMap.get(l.sku.trim().toLowerCase());
        return {
          sku: matched?.sku ?? l.sku,
          productName: matched?.name_fr ?? l.product_name,
          quantity: l.quantity,
          unitCost: l.unit_cost,
          weightGrams: l.weight_grams || matched?.weight_grams || 400,
          ...(matched
            ? { matchedVariantId: matched.id, matchedProductId: matched.product_id }
            : {}),
        };
      });

      const expenses = out.expenses.map((e) => ({
        expenseType: e.expense_type,
        label: e.label,
        currency: e.currency,
        amountForeign: e.amount_foreign,
      }));

      const math = verifyExtractedInvoiceMath(lines, out.declared_total);
      const warnings: string[] = [];
      if (!math.mathVerified) {
        warnings.push(
          `Attention écart mathématique : somme des lignes = ${math.computedTotal.toFixed(3)} ${out.currency} vs total déclaré = ${out.declared_total?.toFixed(3)} ${out.currency}.`,
        );
      }

      const usage = result.totalUsage ?? result.usage;
      void recordAiUsage({
        authClient: sb,
        feature: "ocr_supplier_invoice",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: `invoice-ocr:${lines.length} lines / ${expenses.length} fees`,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });

      return {
        source: "openai",
        currency: out.currency,
        supplierHint: out.supplier_hint,
        lines,
        expenses,
        computedLineTotal: math.computedTotal,
        declaredTotal: out.declared_total,
        mathVerified: math.mathVerified,
        warnings,
      };
    } catch {
      return localFallback;
    }
  });
