import { createServerFn } from "@tanstack/react-start";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkAiFeatureGate, recordAiUsage } from "./runtime.server";
import { roundTnd } from "@/lib/erp/landed-cost";

const analystInputSchema = z.object({
  question: z.string().trim().min(2).max(600),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export type AnalystSnapshot = {
  revenueTnd: number;
  deliveredRevenueTnd: number;
  estimatedCogsTnd: number;
  grossProfitTnd: number;
  grossMarginPct: number;
  ordersCount: number;
  deliveredCount: number;
  cancelledCount: number;
  deliveryRatePct: number;
  inventoryValueTnd: number;
  lowStockCount: number;
  topProducts: { name: string; qty: number; revenueTnd: number }[];
  deadStockProducts: { name: string; available: number }[];
};

export type AnalystResponse = {
  ok: true;
  mode: "openai" | "validated_sql";
  answer: string;
  snapshot: AnalystSnapshot;
};

function fmt(n: number) {
  return `${roundTnd(n).toFixed(3).replace(".", ",")} DT`;
}

export const askAiBusinessAnalyst = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof analystInputSchema>) => analystInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<AnalystResponse> => {
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    // Fetch REAL validated business data from PostgreSQL (never fabricate figures!)
    const [ordersRes, itemsRes, variantsRes] = await Promise.all([
      sb
        .from("orders")
        .select("id, status, total, created_at")
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(1000),
      sb
        .from("order_items")
        .select("product_name, variant_id, quantity, line_total, unit_cost, orders!inner(status)")
        .is("orders.archived_at", null)
        .limit(2000),
      sb
        .from("product_variants")
        .select(
          "id, sku, price, products(name_fr, landed_cost), inventory(available, low_stock_threshold), variant_costs(cost)",
        )
        .eq("is_active", true)
        .limit(300),
    ]);

    const orders = ordersRes.data ?? [];
    const validOrders = orders.filter((o) => o.status !== "cancelled" && o.status !== "returned");
    const deliveredOrders = orders.filter((o) => o.status === "delivered");
    const cancelledOrders = orders.filter(
      (o) => o.status === "cancelled" || o.status === "returned",
    );

    const revenueTnd = roundTnd(validOrders.reduce((s, o) => s + Number(o.total || 0), 0));
    const deliveredRevenueTnd = roundTnd(
      deliveredOrders.reduce((s, o) => s + Number(o.total || 0), 0),
    );

    const productSales = new Map<string, { name: string; qty: number; revenueTnd: number }>();
    const soldVariantIds = new Set<string>();
    let estimatedCogsTnd = 0;

    for (const raw of itemsRes.data ?? []) {
      const ord = Array.isArray(raw.orders) ? raw.orders[0] : raw.orders;
      if (!ord || ord.status === "cancelled" || ord.status === "returned") continue;
      if (raw.variant_id) soldVariantIds.add(raw.variant_id);
      const qty = Number(raw.quantity || 0);
      const lineRev = Number(raw.line_total || 0);
      const unitCost = Number(raw.unit_cost || 0);
      estimatedCogsTnd += qty * unitCost;
      const prev = productSales.get(raw.product_name) ?? {
        name: raw.product_name,
        qty: 0,
        revenueTnd: 0,
      };
      prev.qty += qty;
      prev.revenueTnd = roundTnd(prev.revenueTnd + lineRev);
      productSales.set(raw.product_name, prev);
    }

    estimatedCogsTnd = roundTnd(estimatedCogsTnd);
    const grossProfitTnd = roundTnd(revenueTnd - estimatedCogsTnd);
    const grossMarginPct =
      revenueTnd > 0 ? Math.round((grossProfitTnd / revenueTnd) * 1000) / 10 : 0;
    const deliveryRatePct =
      orders.length > 0 ? Math.round((deliveredOrders.length / orders.length) * 1000) / 10 : 0;

    let inventoryValueTnd = 0;
    let lowStockCount = 0;
    const deadStockProducts: { name: string; available: number }[] = [];

    for (const v of variantsRes.data ?? []) {
      const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
      const vc = Array.isArray(v.variant_costs) ? v.variant_costs[0] : v.variant_costs;
      const prod = Array.isArray(v.products) ? v.products[0] : v.products;
      const avail = Number(inv?.available ?? 0);
      const thresh = Number(inv?.low_stock_threshold ?? 5);
      const unitCost = Number(vc?.cost ?? prod?.landed_cost ?? Number(v.price) * 0.5);
      inventoryValueTnd += avail * unitCost;
      if (avail <= thresh) lowStockCount += 1;
      if (avail >= 8 && !soldVariantIds.has(v.id)) {
        deadStockProducts.push({ name: prod?.name_fr ?? v.sku, available: avail });
      }
    }

    const snapshot: AnalystSnapshot = {
      revenueTnd,
      deliveredRevenueTnd,
      estimatedCogsTnd,
      grossProfitTnd,
      grossMarginPct,
      ordersCount: orders.length,
      deliveredCount: deliveredOrders.length,
      cancelledCount: cancelledOrders.length,
      deliveryRatePct,
      inventoryValueTnd: roundTnd(inventoryValueTnd),
      lowStockCount,
      topProducts: [...productSales.values()]
        .sort((a, b) => b.revenueTnd - a.revenueTnd)
        .slice(0, 5),
      deadStockProducts: deadStockProducts.slice(0, 5),
    };

    const startedAt = performance.now();
    const gate = await checkAiFeatureGate("ops_copilot", sb);
    const aiConfig = gate.config;
    let answer = "";
    let mode: "openai" | "validated_sql" = "validated_sql";
    let inputTokens = 0;
    let outputTokens = 0;

    if (gate.allowed && aiConfig.openaiApiKey) {
      try {
        const provider = createOpenAI({ apiKey: aiConfig.openaiApiKey });
        const { text, usage } = await generateText({
          model: provider.chat(aiConfig.aiModel),
          system: [
            "Tu es l'Analyste Business IA de Maison Noura (e-commerce COD en Tunisie, monnaie TND).",
            "RÈGLE ABSOLUE : N'invente JAMAIS aucun chiffre financier. Utilise EXCLUSIVEMENT les données SQL validées ci-dessous.",
            data.locale === "ar"
              ? "Réponds en arabe clair, structuré et concis (sans Markdown ** ni #)."
              : "Réponds en français clair, exécutif et concis (sans Markdown ** ni #, puces « • »).",
            "",
            `Données SQL validées : ${JSON.stringify(snapshot)}`,
          ].join("\n"),
          prompt: data.question,
          maxRetries: 0,
        });
        inputTokens = usage?.inputTokens ?? 0;
        outputTokens = usage?.outputTokens ?? 0;
        if (text.trim()) {
          answer = text.replace(/\*\*/g, "").trim();
          mode = "openai";
        }
      } catch (err) {
        console.error("[ai-analyst] OpenAI fallback to validated SQL summary:", err);
      }
    }

    if (!answer) {
      const topLine = snapshot.topProducts.length
        ? snapshot.topProducts
            .map((p) => `• ${p.name} : ${p.qty} vendu(s) (${fmt(p.revenueTnd)})`)
            .join("\n")
        : data.locale === "ar"
          ? "• لا توجد مبيعات مسجلة بعد."
          : "• Aucune vente enregistrée sur la période.";
      const deadLine = snapshot.deadStockProducts.length
        ? snapshot.deadStockProducts
            .map((d) => `• ${d.name} (${d.available} en stock sans vente récente)`)
            .join("\n")
        : "• Aucun stock dormant critique détecté.";

      answer =
        data.locale === "ar"
          ? [
              `ملخص مالي فعلي من قاعدة البيانات :`,
              `• رقم المعاملات الصالح: ${fmt(snapshot.revenueTnd)} (المسلّم: ${fmt(snapshot.deliveredRevenueTnd)})`,
              `• تكلفة البضاعة المقدرة (COGS): ${fmt(snapshot.estimatedCogsTnd)} — الربح الإجمالي: ${fmt(snapshot.grossProfitTnd)} (${snapshot.grossMarginPct}%)`,
              `• الطلبات: ${snapshot.ordersCount} (نسبة التوصيل: ${snapshot.deliveryRatePct}%) — قيمة المخزون: ${fmt(snapshot.inventoryValueTnd)}`,
              `• منتجات منخفضة المخزون: ${snapshot.lowStockCount}`,
              "",
              "أفضل المنتجات مبيعاً:",
              topLine,
            ].join("\n")
          : [
              `Synthèse calculée en direct depuis la base de données :`,
              `• CA commandes valides : ${fmt(snapshot.revenueTnd)} (dont livré : ${fmt(snapshot.deliveredRevenueTnd)})`,
              `• Coût marchandises (COGS) : ${fmt(snapshot.estimatedCogsTnd)} → Marge brute : ${fmt(snapshot.grossProfitTnd)} (${snapshot.grossMarginPct}%)`,
              `• Commandes : ${snapshot.ordersCount} (${snapshot.deliveredCount} livrées · taux ${snapshot.deliveryRatePct}% · ${snapshot.cancelledCount} annulées/retournées)`,
              `• Valeur du stock : ${fmt(snapshot.inventoryValueTnd)} · ${snapshot.lowStockCount} alerte(s) stock faible`,
              "",
              "Meilleurs produits :",
              topLine,
              "",
              "Stock à faible rotation :",
              deadLine,
            ].join("\n");
    }

    await recordAiUsage({
      authClient: sb,
      feature: "business_analyst",
      provider: mode === "openai" ? "openai" : "local_sql_engine",
      model: mode === "openai" ? aiConfig.aiModel : "sql-aggregator",
      promptSummary: data.question.slice(0, 140),
      inputTokens,
      outputTokens,
      latencyMs: performance.now() - startedAt,
      outcome: mode === "openai" ? "success" : gate.allowed ? "fallback" : "blocked",
      surface: "admin",
    });

    return { ok: true, mode, answer, snapshot };
  });
