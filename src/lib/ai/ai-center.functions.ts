import { getAppConfig } from "@/lib/config-center";
import { ensureServerAppConfig } from "@/lib/config-center.server";
import { createServerFn } from "@tanstack/react-start";
import { chatModel } from "@/lib/ai/text-model.server";
import { generateText, isStepCount, tool } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";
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

export type AnalystChartSpec = {
  title: string;
  metricLabel: string;
  unit: "TND" | "count" | "%";
  data: { label: string; value: number }[];
};

export type AnalystResponse = {
  ok: true;
  mode: "openai" | "validated_sql";
  answer: string;
  snapshot: AnalystSnapshot;
  toolsUsed: string[];
  charts: AnalystChartSpec[];
};

function fmt(n: number) {
  return `${roundTnd(n).toFixed(3).replace(".", ",")} DT`;
}

export const askAiBusinessAnalyst = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof analystInputSchema>) => analystInputSchema.parse(input))
  .handler(async ({ data, context }): Promise<AnalystResponse> => {
    await ensureServerAppConfig();
    const sb = context.supabase;
    const [staffRes, adminRes, rbacRes] = await Promise.all([
      sb.rpc("is_staff"),
      sb.rpc("is_admin"),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (sb as any).rpc("get_my_rbac_profile"),
    ]);

    if (staffRes.error || !staffRes.data) throw new Error("Accès réservé à l'équipe.");
    const rbac = (!rbacRes.error && rbacRes.data ? rbacRes.data : {}) as {
      roles?: string[];
      permissions?: string[];
    };
    const roles = Array.isArray(rbac.roles) ? rbac.roles : [];
    const permissions = new Set(Array.isArray(rbac.permissions) ? rbac.permissions : []);
    const isAdmin =
      Boolean(adminRes.data) || roles.includes("super_admin") || roles.includes("admin");
    const can = (perm: string) => isAdmin || permissions.has(perm);
    const canSeeFinance = can("finances.view");

    // Baseline real snapshot for KPI strip & zero-cost fallback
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
      const unitCost = canSeeFinance ? Number(raw.unit_cost || 0) : 0;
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
    const grossProfitTnd = canSeeFinance ? roundTnd(revenueTnd - estimatedCogsTnd) : 0;
    const grossMarginPct =
      canSeeFinance && revenueTnd > 0 ? Math.round((grossProfitTnd / revenueTnd) * 1000) / 10 : 0;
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
      const thresh = Number(
        inv?.low_stock_threshold ?? getAppConfig("inventory.low_stock_threshold"),
      );
      const unitCost = canSeeFinance
        ? Number(vc?.cost ?? prod?.landed_cost ?? Number(v.price) * 0.5)
        : 0;
      inventoryValueTnd += avail * unitCost;
      if (avail <= thresh) lowStockCount += 1;
      if (avail >= 8 && !soldVariantIds.has(v.id)) {
        deadStockProducts.push({ name: prod?.name_fr ?? v.sku, available: avail });
      }
    }

    const topProducts = [...productSales.values()]
      .sort((a, b) => b.revenueTnd - a.revenueTnd)
      .slice(0, 5);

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
      topProducts,
      deadStockProducts: deadStockProducts.slice(0, 5),
    };

    const toolsUsed = new Set<string>();
    const charts: AnalystChartSpec[] = [];

    // Build RBAC-scoped read-only SQL tools
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools: Record<string, any> = {};

    if (canSeeFinance) {
      tools["query_pnl_summary"] = tool({
        description:
          "Lit le compte de résultat réel (CA livré, COGS, marge brute, pertes retours/dommages, charges d'exploitation et résultat net) sur les N derniers jours.",
        inputSchema: z.object({
          days: z.number().int().min(1).max(365).default(30),
        }),
        execute: async ({ days }) => {
          toolsUsed.add("query_pnl_summary");
          const sinceIso = new Date(Date.now() - days * 86400_000).toISOString();
          const sinceDate = sinceIso.slice(0, 10);
          const [{ data: entries }, { data: opex }] = await Promise.all([
            sb
              .from("finance_entries")
              .select("entry_type, amount")
              .is("archived_at", null)
              .gte("created_at", sinceIso)
              .limit(4000),
            sb
              .from("operating_expenses")
              .select("category, amount_tnd")
              .gte("expense_date", sinceDate)
              .limit(1000),
          ]);

          const sums = new Map<string, number>();
          for (const e of entries ?? []) {
            sums.set(e.entry_type, (sums.get(e.entry_type) ?? 0) + Number(e.amount || 0));
          }
          const opexTotal = roundTnd(
            (opex ?? []).reduce((s, r) => s + Number(r.amount_tnd || 0), 0),
          );
          const rev = roundTnd(
            (sums.get("revenue") ?? 0) +
              (sums.get("delivery_income") ?? 0) -
              (sums.get("discount") ?? 0) -
              (sums.get("return_revenue_reversal") ?? 0),
          );
          const cogs = roundTnd((sums.get("cogs") ?? 0) - (sums.get("return_cogs_reversal") ?? 0));
          const losses = roundTnd((sums.get("return_loss") ?? 0) + (sums.get("damage_loss") ?? 0));
          const grossProfit = roundTnd(rev - cogs);
          const netProfit = roundTnd(grossProfit - opexTotal - losses);

          charts.push({
            title: data.locale === "ar" ? `ملخص النتائج (${days} يوم)` : `P&L (${days} j)`,
            metricLabel: "TND",
            unit: "TND",
            data: [
              { label: "CA Net", value: rev },
              { label: "COGS", value: cogs },
              { label: "Marge brute", value: grossProfit },
              { label: "OPEX", value: opexTotal },
              { label: "Résultat net", value: netProfit },
            ],
          });

          return {
            days,
            netSalesTnd: rev,
            cogsTnd: cogs,
            grossProfitTnd: grossProfit,
            grossMarginPct: rev > 0 ? Math.round((grossProfit / rev) * 1000) / 10 : 0,
            opexTnd: opexTotal,
            returnAndDamageLossTnd: losses,
            estimatedNetProfitTnd: netProfit,
          };
        },
      });
    }

    if (can("analytics.view") || can("orders.manage") || can("orders.view")) {
      tools["query_sales_by_dimension"] = tool({
        description:
          "Agrège les ventes réelles par gouvernorat (city), statut commande (status) ou meilleurs produits (top_products) sur N jours.",
        inputSchema: z.object({
          dimension: z.enum(["city", "status", "top_products"]),
          days: z.number().int().min(1).max(180).default(30),
        }),
        execute: async ({ dimension, days }) => {
          toolsUsed.add("query_sales_by_dimension");
          const sinceIso = new Date(Date.now() - days * 86400_000).toISOString();
          if (dimension === "top_products") {
            const { data: rows } = await sb
              .from("order_items")
              .select("product_name, quantity, line_total, orders!inner(status, created_at)")
              .is("orders.archived_at", null)
              .gte("orders.created_at", sinceIso)
              .limit(2000);
            const map = new Map<string, { label: string; qty: number; value: number }>();
            for (const r of rows ?? []) {
              const ord = Array.isArray(r.orders) ? r.orders[0] : r.orders;
              if (!ord || ord.status === "cancelled" || ord.status === "returned") continue;
              const prev = map.get(r.product_name) ?? { label: r.product_name, qty: 0, value: 0 };
              prev.qty += Number(r.quantity || 0);
              prev.value = roundTnd(prev.value + Number(r.line_total || 0));
              map.set(r.product_name, prev);
            }
            const top = [...map.values()].sort((a, b) => b.value - a.value).slice(0, 6);
            charts.push({
              title: data.locale === "ar" ? "أفضل المنتجات مبيعاً" : "Top Produits (CA TND)",
              metricLabel: "CA TND",
              unit: "TND",
              data: top.map((t) => ({ label: t.label.slice(0, 22), value: t.value })),
            });
            return { dimension, days, rows: top };
          }

          const { data: ords } = await sb
            .from("orders")
            .select("city, status, total")
            .is("archived_at", null)
            .gte("created_at", sinceIso)
            .limit(1500);
          const buckets = new Map<string, { label: string; count: number; totalTnd: number }>();
          for (const o of ords ?? []) {
            if (dimension === "city" && (o.status === "cancelled" || o.status === "returned")) {
              continue;
            }
            const key = (dimension === "city" ? o.city : o.status) || "—";
            const prev = buckets.get(key) ?? { label: key, count: 0, totalTnd: 0 };
            prev.count += 1;
            prev.totalTnd = roundTnd(prev.totalTnd + Number(o.total || 0));
            buckets.set(key, prev);
          }
          const sorted = [...buckets.values()]
            .sort((a, b) => (dimension === "city" ? b.totalTnd - a.totalTnd : b.count - a.count))
            .slice(0, 8);
          charts.push({
            title:
              dimension === "city"
                ? data.locale === "ar"
                  ? "المبيعات حسب الولاية"
                  : "CA par gouvernorat (TND)"
                : data.locale === "ar"
                  ? "الطلبات حسب الحالة"
                  : "Commandes par statut",
            metricLabel: dimension === "city" ? "TND" : "Commandes",
            unit: dimension === "city" ? "TND" : "count",
            data: sorted.map((s) => ({
              label: s.label,
              value: dimension === "city" ? s.totalTnd : s.count,
            })),
          });
          return { dimension, days, rows: sorted };
        },
      });
    }

    if (can("orders.manage") || can("delivery.manage")) {
      tools["query_cod_and_carrier_stats"] = tool({
        description:
          "Statistiques COD (taux livré/annulé/retourné, montants livrés non encaissés) et expéditions par transporteur.",
        inputSchema: z.object({
          days: z.number().int().min(1).max(180).default(30),
        }),
        execute: async ({ days }) => {
          toolsUsed.add("query_cod_and_carrier_stats");
          const sinceIso = new Date(Date.now() - days * 86400_000).toISOString();
          const [{ data: ords }, { data: ships }] = await Promise.all([
            sb
              .from("orders")
              .select("status, payment_status, total")
              .is("archived_at", null)
              .gte("created_at", sinceIso)
              .limit(1500),
            sb
              .from("delivery_shipments")
              .select("status, delivery_providers(name)")
              .gte("created_at", sinceIso)
              .limit(1000),
          ]);
          const delivered = (ords ?? []).filter((o) => o.status === "delivered");
          const unpaidDelivered = delivered.filter((o) => o.payment_status === "unpaid");
          const carriers = new Map<
            string,
            { carrier: string; total: number; delivered: number; failed: number }
          >();
          for (const s of ships ?? []) {
            const prov = Array.isArray(s.delivery_providers)
              ? s.delivery_providers[0]
              : s.delivery_providers;
            const name = prov?.name ?? "Transporteur";
            const cur = carriers.get(name) ?? { carrier: name, total: 0, delivered: 0, failed: 0 };
            cur.total += 1;
            if (s.status === "delivered") cur.delivered += 1;
            if (s.status === "failed_delivery" || s.status === "returned_to_origin") {
              cur.failed += 1;
            }
            carriers.set(name, cur);
          }
          return {
            days,
            totalOrders: ords?.length ?? 0,
            deliveredCount: delivered.length,
            unpaidDeliveredCount: unpaidDelivered.length,
            unpaidDeliveredTnd: roundTnd(
              unpaidDelivered.reduce((s, o) => s + Number(o.total || 0), 0),
            ),
            carriers: [...carriers.values()],
          };
        },
      });
    }

    if (can("returns.manage") || can("orders.manage")) {
      tools["query_return_root_causes"] = tool({
        description:
          "Analyse les retours récents : volume, montant remboursé, motifs fréquents et produits les plus retournés.",
        inputSchema: z.object({
          days: z.number().int().min(1).max(180).default(30),
        }),
        execute: async ({ days }) => {
          toolsUsed.add("query_return_root_causes");
          const sinceIso = new Date(Date.now() - days * 86400_000).toISOString();
          const { data: rets } = await sb
            .from("returns")
            .select(
              "id, status, reason, resolution_type, refund_amount, return_items(quantity, order_items(product_name))",
            )
            .gte("created_at", sinceIso)
            .limit(300);

          const byProduct = new Map<string, number>();
          const byReason = new Map<string, number>();
          let totalRefund = 0;
          let exchangeCount = 0;

          for (const r of rets ?? []) {
            totalRefund += Number(r.refund_amount || 0);
            if (r.resolution_type === "exchange") exchangeCount += 1;
            const reasonKey = (r.reason || "Autre").slice(0, 45);
            byReason.set(reasonKey, (byReason.get(reasonKey) ?? 0) + 1);
            for (const ri of (r.return_items ?? []) as {
              quantity: number;
              order_items: { product_name: string } | { product_name: string }[] | null;
            }[]) {
              const oi = Array.isArray(ri.order_items) ? ri.order_items[0] : ri.order_items;
              if (!oi?.product_name) continue;
              byProduct.set(
                oi.product_name,
                (byProduct.get(oi.product_name) ?? 0) + Number(ri.quantity || 1),
              );
            }
          }

          return {
            days,
            totalReturns: rets?.length ?? 0,
            exchangeCount,
            totalRefundTnd: roundTnd(totalRefund),
            topReasons: [...byReason.entries()]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 5)
              .map(([reason, count]) => ({ reason, count })),
            topReturnedProducts: [...byProduct.entries()]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 5)
              .map(([product, qty]) => ({ product, qty })),
          };
        },
      });
    }

    if (can("inventory.view") || can("products.manage")) {
      tools["query_inventory_and_dead_stock"] = tool({
        description:
          "Vérifie l'état du stock : ruptures (0), stock critique, stock dormant (>= 8 unités sans vente récente) et valeur d'inventaire (si autorisé).",
        inputSchema: z.object({}),
        execute: async () => {
          toolsUsed.add("query_inventory_and_dead_stock");
          const outOfStock: string[] = [];
          const lowStock: { sku: string; name: string; available: number }[] = [];
          for (const v of variantsRes.data ?? []) {
            const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
            const prod = Array.isArray(v.products) ? v.products[0] : v.products;
            const avail = Number(inv?.available ?? 0);
            const thresh = Number(
              inv?.low_stock_threshold ?? getAppConfig("inventory.low_stock_threshold"),
            );
            if (avail <= 0) outOfStock.push(`${prod?.name_fr ?? v.sku} (${v.sku})`);
            else if (avail <= thresh) {
              lowStock.push({ sku: v.sku, name: prod?.name_fr ?? v.sku, available: avail });
            }
          }
          return {
            outOfStockCount: outOfStock.length,
            outOfStockSample: outOfStock.slice(0, 8),
            lowStockCount: lowStock.length,
            lowStockSample: lowStock.slice(0, 8),
            deadStockProducts,
            ...(canSeeFinance ? { inventoryValueTnd: snapshot.inventoryValueTnd } : {}),
          };
        },
      });
    }

    if (can("purchases.manage") || can("imports.manage") || can("inventory.view")) {
      tools["query_supplier_and_import_delays"] = tool({
        description:
          "Liste les bons de commande (PO) ouverts et les expéditions d'importation (Chine -> Tunisie) en cours ou en retard.",
        inputSchema: z.object({}),
        execute: async () => {
          toolsUsed.add("query_supplier_and_import_delays");
          const today = new Date().toISOString().slice(0, 10);
          const [{ data: pos }, { data: ships }] = await Promise.all([
            sb
              .from("purchase_orders")
              .select(
                "po_number, status, origin_type, currency, total_tnd, expected_at, suppliers(name)",
              )
              .in("status", ["DRAFT", "SENT", "CONFIRMED", "PARTIALLY_RECEIVED"])
              .order("created_at", { ascending: false })
              .limit(20),
            sb
              .from("import_shipments")
              .select("reference, status, transport_method, estimated_arrival, suppliers(name)")
              .neq("status", "COMPLETED")
              .order("created_at", { ascending: false })
              .limit(20),
          ]);
          const delayedShips = (ships ?? []).filter(
            (s) => s.estimated_arrival && s.estimated_arrival < today,
          );
          return {
            openPoCount: pos?.length ?? 0,
            openPos: (pos ?? []).slice(0, 6).map((p) => {
              const sup = Array.isArray(p.suppliers) ? p.suppliers[0] : p.suppliers;
              return {
                poNumber: p.po_number,
                status: p.status,
                origin: p.origin_type,
                supplier: sup?.name ?? "—",
                ...(canSeeFinance ? { totalTnd: Number(p.total_tnd || 0) } : {}),
                expectedAt: p.expected_at,
              };
            }),
            activeShipmentsCount: ships?.length ?? 0,
            delayedShipmentsCount: delayedShips.length,
            delayedShipments: delayedShips.map((s) => ({
              reference: s.reference,
              status: s.status,
              eta: s.estimated_arrival,
            })),
          };
        },
      });
    }

    if (can("marketing.manage") || can("analytics.view")) {
      tools["query_marketing_roas"] = tool({
        description:
          "Lit les performances des campagnes marketing (budget, dépense, CA attribué, ROAS) et le volume de paniers abandonnés.",
        inputSchema: z.object({}),
        execute: async () => {
          toolsUsed.add("query_marketing_roas");
          const [{ data: camps }, { data: carts }] = await Promise.all([
            sb
              .from("marketing_campaigns")
              .select("name, channel, status, budget_tnd, spend_tnd, revenue_tnd")
              .order("created_at", { ascending: false })
              .limit(15),
            sb
              .from("abandoned_carts")
              .select("status, subtotal_tnd")
              .eq("status", "abandoned")
              .limit(200),
          ]);
          const rows = (camps ?? []).map((c) => {
            const spend = Number(c.spend_tnd || 0);
            const rev = Number(c.revenue_tnd || 0);
            return {
              name: c.name,
              channel: c.channel,
              status: c.status,
              spendTnd: spend,
              revenueTnd: rev,
              roas: spend > 0 ? Math.round((rev / spend) * 100) / 100 : null,
            };
          });
          if (rows.length > 0) {
            charts.push({
              title: data.locale === "ar" ? "عائد الحملات (TND)" : "Revenus campagnes (TND)",
              metricLabel: "CA TND",
              unit: "TND",
              data: rows
                .slice(0, 6)
                .map((r) => ({ label: r.name.slice(0, 20), value: r.revenueTnd })),
            });
          }
          return {
            campaigns: rows,
            abandonedCartsCount: carts?.length ?? 0,
            abandonedCartsTnd: roundTnd(
              (carts ?? []).reduce((s, c) => s + Number(c.subtotal_tnd || 0), 0),
            ),
          };
        },
      });
    }

    if (can("customers.view") || can("orders.manage")) {
      tools["query_customer_cohorts"] = tool({
        description:
          "Analyse la base clients : nouveaux vs récurrents, panier moyen et meilleures villes.",
        inputSchema: z.object({}),
        execute: async () => {
          toolsUsed.add("query_customer_cohorts");
          const { data: ords } = await sb
            .from("orders")
            .select("phone, user_id, city, total, status")
            .is("archived_at", null)
            .limit(1500);
          const byCustomer = new Map<string, { orders: number; spent: number; city: string }>();
          for (const o of ords ?? []) {
            if (o.status === "cancelled" || o.status === "returned") continue;
            const k = o.user_id || o.phone;
            const cur = byCustomer.get(k) ?? { orders: 0, spent: 0, city: o.city };
            cur.orders += 1;
            cur.spent = roundTnd(cur.spent + Number(o.total || 0));
            byCustomer.set(k, cur);
          }
          const all = [...byCustomer.values()];
          const repeaters = all.filter((c) => c.orders >= 2).length;
          return {
            uniqueBuyers: all.length,
            repeatBuyers: repeaters,
            repeatRatePct: all.length > 0 ? Math.round((repeaters / all.length) * 1000) / 10 : 0,
            avgLtvTnd:
              all.length > 0 ? roundTnd(all.reduce((s, c) => s + c.spent, 0) / all.length) : 0,
          };
        },
      });
    }

    const startedAt = performance.now();
    const gate = await checkAiFeatureGate("ops_copilot", sb);
    const aiConfig = gate.config;
    let answer = "";
    let mode: "openai" | "validated_sql" = "validated_sql";
    let inputTokens = 0;
    let outputTokens = 0;

    if (gate.allowed && aiConfig.openaiApiKey) {
      try {
        const result = await generateText({
          model: chatModel(aiConfig),
          tools,
          stopWhen: isStepCount(6),
          system: [
            "Tu es l'Analyste Business IA de Maison Noura (e-commerce COD + ERP Chine en Tunisie, monnaie TND).",
            "RÈGLE ABSOLUE : Utilise les outils SQL disponibles pour répondre avec des chiffres 100% réels. N'invente JAMAIS aucun chiffre, produit ou statut.",
            !canSeeFinance
              ? "CONFIDENTIALITÉ : L'utilisateur n'a pas l'autorisation finances.view. Ne mentionne ni COGS, ni coûts d'achat, ni marges."
              : "",
            data.locale === "ar"
              ? "Réponds en arabe clair, structuré et concis (sans Markdown ** ni #, puces « • »)."
              : "Réponds en français clair, exécutif et concis (sans Markdown ** ni #, puces « • »).",
            "",
            `Aperçu de référence : CA=${snapshot.revenueTnd} DT, Commandes=${snapshot.ordersCount}, Taux livraison=${snapshot.deliveryRatePct}%, Stock faible=${snapshot.lowStockCount}.`,
          ]
            .filter(Boolean)
            .join("\n"),
          prompt: sanitizeUntrustedPromptData(data.question, 600),
          maxRetries: 0,
        });
        const usage = result.totalUsage ?? result.usage;
        inputTokens = usage?.inputTokens ?? 0;
        outputTokens = usage?.outputTokens ?? 0;
        if (result.text.trim()) {
          answer = result.text.replace(/\*\*/g, "").trim();
          mode = "openai";
        }
      } catch (err) {
        console.error("[ai-analyst-v2] OpenAI fallback to validated SQL summary:", err);
      }
    }

    if (!answer) {
      // Deterministic SQL fallback + default chart
      if (charts.length === 0 && topProducts.length > 0) {
        charts.push({
          title: data.locale === "ar" ? "أفضل المنتجات مبيعاً" : "Top Produits (CA TND)",
          metricLabel: "CA TND",
          unit: "TND",
          data: topProducts.map((p) => ({ label: p.name.slice(0, 22), value: p.revenueTnd })),
        });
      }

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
              ...(canSeeFinance
                ? [
                    `• تكلفة البضاعة المقدرة (COGS): ${fmt(snapshot.estimatedCogsTnd)} — الربح الإجمالي: ${fmt(snapshot.grossProfitTnd)} (${snapshot.grossMarginPct}%)`,
                  ]
                : []),
              `• الطلبات: ${snapshot.ordersCount} (نسبة التوصيل: ${snapshot.deliveryRatePct}%)`,
              `• منتجات منخفضة المخزون: ${snapshot.lowStockCount}`,
              "",
              "أفضل المنتجات مبيعاً:",
              topLine,
            ].join("\n")
          : [
              `Synthèse calculée en direct depuis la base de données :`,
              `• CA commandes valides : ${fmt(snapshot.revenueTnd)} (dont livré : ${fmt(snapshot.deliveredRevenueTnd)})`,
              ...(canSeeFinance
                ? [
                    `• Coût marchandises (COGS) : ${fmt(snapshot.estimatedCogsTnd)} → Marge brute : ${fmt(snapshot.grossProfitTnd)} (${snapshot.grossMarginPct}%)`,
                    `• Valeur du stock : ${fmt(snapshot.inventoryValueTnd)}`,
                  ]
                : []),
              `• Commandes : ${snapshot.ordersCount} (${snapshot.deliveredCount} livrées · taux ${snapshot.deliveryRatePct}% · ${snapshot.cancelledCount} annulées/retournées)`,
              `• Alertes stock faible : ${snapshot.lowStockCount}`,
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
      model: mode === "openai" ? aiConfig.aiModel : "sql-aggregator-v2",
      promptSummary: data.question.slice(0, 140),
      inputTokens,
      outputTokens,
      latencyMs: performance.now() - startedAt,
      outcome: mode === "openai" ? "success" : gate.allowed ? "fallback" : "blocked",
      surface: "admin",
    });

    return {
      ok: true,
      mode,
      answer,
      snapshot,
      toolsUsed: [...toolsUsed],
      charts: charts.slice(0, 2),
    };
  });
