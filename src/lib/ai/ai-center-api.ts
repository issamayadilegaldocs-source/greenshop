import { supabase } from "@/integrations/supabase/client";
import {
  computeAiRoiAndQualityMetrics,
  type AiRoiDashboardSummary,
  type FeedbackMetricInput,
} from "./ai-roi";
import {
  analyzeProductPricing,
  computeDemandForecast,
  type DemandForecastRow,
  type PricingRecommendation,
} from "./business-intelligence";

export type AiApprovalRow = {
  id: string;
  action_type: "price_update" | "po_draft" | "stock_adjustment" | "campaign_budget" | "refund";
  title: string;
  rationale: string;
  entity_type: string | null;
  entity_id: string | null;
  payload: Record<string, unknown>;
  status: "pending" | "approved" | "rejected" | "executed";
  requested_by: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type AiUsageLogRow = {
  id: string;
  feature: string;
  provider: string;
  model: string | null;
  prompt_summary: string | null;
  tokens_used: number;
  input_tokens?: number;
  output_tokens?: number;
  latency_ms?: number;
  cache_hit?: boolean;
  outcome?: string;
  surface?: string;
  estimated_cost_usd: number;
  created_at: string;
};

export type CatalogIntelligenceData = {
  pricing: PricingRecommendation[];
  forecasts: DemandForecastRow[];
};

export async function fetchCatalogIntelligence(
  targetMarginPct = 40,
  leadTimeDays = 18,
): Promise<CatalogIntelligenceData> {
  const since30d = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const since7d = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();

  const [variantsRes, orderItemsRes, openPoItemsRes] = await Promise.all([
    supabase
      .from("product_variants")
      .select(
        "id, product_id, sku, price, products(id, name_fr, name_ar, landed_cost, weight_grams), inventory(available, incoming), variant_costs(cost)",
      )
      .eq("is_active", true)
      .limit(200),
    supabase
      .from("order_items")
      .select("variant_id, quantity, orders!inner(status, created_at)")
      .gte("orders.created_at", since30d)
      .limit(2000),
    supabase
      .from("purchase_order_items")
      .select("variant_id, quantity_ordered, quantity_received, purchase_orders!inner(status)")
      .in("purchase_orders.status", ["DRAFT", "SENT", "CONFIRMED", "PARTIALLY_RECEIVED"])
      .limit(400),
  ]);

  if (variantsRes.error) throw variantsRes.error;
  if (orderItemsRes.error) throw orderItemsRes.error;

  const soldByVariant = new Map<string, number>();
  const sold7dByVariant = new Map<string, number>();
  for (const row of orderItemsRes.data ?? []) {
    const ord = Array.isArray(row.orders) ? row.orders[0] : row.orders;
    if (!ord || ord.status === "cancelled" || ord.status === "returned") continue;
    if (!row.variant_id) continue;
    const q = Number(row.quantity || 0);
    soldByVariant.set(row.variant_id, (soldByVariant.get(row.variant_id) ?? 0) + q);
    if (ord.created_at >= since7d) {
      sold7dByVariant.set(row.variant_id, (sold7dByVariant.get(row.variant_id) ?? 0) + q);
    }
  }

  const incomingByVariant = new Map<string, number>();
  for (const poItem of openPoItemsRes.data ?? []) {
    if (!poItem.variant_id) continue;
    const rem = Math.max(
      0,
      Number(poItem.quantity_ordered || 0) - Number(poItem.quantity_received || 0),
    );
    if (rem > 0) {
      incomingByVariant.set(
        poItem.variant_id,
        (incomingByVariant.get(poItem.variant_id) ?? 0) + rem,
      );
    }
  }

  const seenProducts = new Set<string>();
  const pricing: PricingRecommendation[] = [];
  const forecasts: DemandForecastRow[] = [];

  for (const v of variantsRes.data ?? []) {
    const prod = Array.isArray(v.products) ? v.products[0] : v.products;
    const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
    const vc = Array.isArray(v.variant_costs) ? v.variant_costs[0] : v.variant_costs;

    const productId = prod?.id ?? v.product_id;
    const name = prod?.name_fr ?? v.sku;
    const sold30d = soldByVariant.get(v.id) ?? 0;
    const sold7d = sold7dByVariant.get(v.id) ?? 0;
    const available = Number(inv?.available ?? 0);
    const incomingQty = Math.max(
      Number((inv as { incoming?: number } | null)?.incoming ?? 0),
      incomingByVariant.get(v.id) ?? 0,
    );
    const costTnd = Number(vc?.cost ?? prod?.landed_cost ?? 0);
    const sellingPriceTnd = Number(v.price ?? 0);

    forecasts.push(
      computeDemandForecast({
        productId,
        variantId: v.id,
        sku: v.sku,
        name,
        sold30d,
        sold7d,
        available,
        incomingQty,
        costTnd,
        weightGrams: Number((prod as { weight_grams?: number | null } | null)?.weight_grams ?? 400),
        leadTimeDays,
      }),
    );

    if (!seenProducts.has(productId)) {
      seenProducts.add(productId);
      pricing.push(
        analyzeProductPricing({
          productId,
          sku: v.sku,
          name,
          sellingPriceTnd,
          costTnd,
          sold30d,
          availableStock: available,
          targetMarginPct,
        }),
      );
    }
  }

  const riskOrder: Record<DemandForecastRow["risk"], number> = {
    critical: 0,
    warning: 1,
    dead_stock: 2,
    healthy: 3,
  };
  forecasts.sort((a, b) => riskOrder[a.risk] - riskOrder[b.risk] || b.sold30d - a.sold30d);

  const statusOrder: Record<PricingRecommendation["status"], number> = {
    low_margin: 0,
    overpriced_slow: 1,
    healthy: 2,
  };
  pricing.sort(
    (a, b) => statusOrder[a.status] - statusOrder[b.status] || a.marginPct - b.marginPct,
  );

  return { pricing, forecasts };
}

export async function fetchAiApprovals(): Promise<AiApprovalRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("ai_approvals")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as AiApprovalRow[];
}

export async function submitAiApproval(input: {
  action_type: AiApprovalRow["action_type"];
  title: string;
  rationale: string;
  entity_type?: string | null;
  entity_id?: string | null;
  payload: Record<string, unknown>;
}): Promise<AiApprovalRow> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("ai_approvals")
    .insert({
      action_type: input.action_type,
      title: input.title,
      rationale: input.rationale,
      entity_type: input.entity_type ?? null,
      entity_id: input.entity_id ?? null,
      payload: input.payload,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as AiApprovalRow;
}

export async function resolveAiApprovalRpc(input: {
  approvalId: string;
  decision: "approved" | "rejected";
  note?: string | null;
}): Promise<{ id: string; status: string }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc("resolve_ai_approval", {
    _approval_id: input.approvalId,
    _decision: input.decision,
    _note: input.note ?? null,
  });
  if (error) throw error;
  return data as { id: string; status: string };
}

export async function fetchAiUsageLogs(): Promise<AiUsageLogRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("ai_usage_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(120);
  if (error) throw error;
  return (data ?? []) as AiUsageLogRow[];
}

export async function fetchAiRoiSummary(): Promise<AiRoiDashboardSummary> {
  const [logsRes, fbRes] = await Promise.all([
    supabase
      .from("ai_usage_logs")
      .select(
        "feature, provider, tokens_used, estimated_cost_usd, latency_ms, cache_hit, outcome, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("ai_feedback")
      .select("feature, surface, rating, edited_before_apply, created_at")
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  return computeAiRoiAndQualityMetrics({
    usageLogs: (logsRes.data ?? []) as AiUsageLogRow[],
    feedbackRows: (fbRes.data ?? []) as FeedbackMetricInput[],
  });
}
