import { originOf } from "./origin";
import { abandonmentRatePct } from "@/lib/bi/abandonment";
import { biScope } from "@/lib/bi/scope";
import { processingKpis } from "@/lib/bi/processing";
import { fetchAllRows } from "@/lib/fetch-all";
import { supabase } from "@/integrations/supabase/client";
import { simulateWorkflowActionStep, type WorkflowActionType } from "@/lib/ai/automations-ai";
import { roundTnd } from "@/lib/erp/landed-cost";
import { evaluateWorkflowConditions, type WorkflowCondition } from "./finance-bi";
import { deleteFinanceRecord, type DeleteWithReason } from "@/lib/finance-delete";

export type AutomationWorkflowRow = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string;
  description_fr: string | null;
  trigger_event:
    "order_created" | "low_stock" | "order_delivered" | "abandoned_cart" | "cod_collected";
  conditions: WorkflowCondition[];
  actions: { type: string; target?: string; template?: string; label: string }[];
  delay_minutes: number;
  is_active: boolean;
  run_count: number;
  last_run_at: string | null;
  created_at: string;
};

export type AutomationExecutionRow = {
  id: string;
  workflow_id: string | null;
  workflow_name: string;
  trigger_event: string;
  trigger_payload: Record<string, unknown>;
  status: "completed" | "skipped" | "failed";
  steps_executed: { label: string; ok: boolean }[];
  error_message: string | null;
  executed_at: string;
};

export type OperatingExpenseRow = {
  id: string;
  category: "rent" | "salaries" | "marketing" | "shipping" | "software" | "customs_misc" | "other";
  label: string;
  amount_tnd: number;
  expense_date: string;
  notes: string | null;
  created_at: string;
};

export type TaxSettingsRow = {
  id: number;
  vat_rate_pct: number;
  stamp_duty_tnd: number;
  fiscal_id: string;
  vat_included_in_prices: boolean;
  updated_at: string;
};

export async function fetchWorkflows(): Promise<AutomationWorkflowRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("automation_workflows")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as AutomationWorkflowRow[];
}

export async function toggleWorkflow(id: string, isActive: boolean): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("automation_workflows")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function updateWorkflow(
  id: string,
  input: {
    name_fr: string;
    name_ar?: string;
    description_fr: string;
    trigger_event: AutomationWorkflowRow["trigger_event"];
    conditions: WorkflowCondition[];
    actions: { type: string; label: string }[];
    delay_minutes: number;
  },
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("automation_workflows")
    .update({
      name_fr: input.name_fr.trim(),
      name_ar: (input.name_ar || input.name_fr).trim(),
      description_fr: input.description_fr.trim() || null,
      trigger_event: input.trigger_event,
      conditions: input.conditions,
      actions: input.actions,
      delay_minutes: Math.max(0, input.delay_minutes),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteWorkflow(id: string): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).from("automation_workflows").delete().eq("id", id);
  if (error) throw error;
}

export async function updateOperatingExpense(
  id: string,
  input: {
    category: OperatingExpenseRow["category"];
    label: string;
    amount_tnd: number;
    expense_date: string;
  },
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from("operating_expenses")
    .update({
      category: input.category,
      label: input.label.trim(),
      amount_tnd: roundTnd(input.amount_tnd),
      expense_date: input.expense_date,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function createWorkflow(input: {
  name_fr: string;
  name_ar: string;
  description_fr: string;
  trigger_event: AutomationWorkflowRow["trigger_event"];
  conditionField: string;
  conditionOp: WorkflowCondition["op"];
  conditionValue: string;
  actionType?: WorkflowActionType;
  actionLabel: string;
  delay_minutes: number;
}): Promise<AutomationWorkflowRow> {
  const slug =
    input.name_fr
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) +
    "-" +
    Math.floor(100 + Math.random() * 900);

  const numVal = Number(input.conditionValue);
  const parsedVal =
    input.conditionValue.trim() !== "" && Number.isFinite(numVal)
      ? numVal
      : input.conditionValue.trim();

  const conditions: WorkflowCondition[] = input.conditionField.trim()
    ? [{ field: input.conditionField.trim(), op: input.conditionOp, value: parsedVal }]
    : [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("automation_workflows")
    .insert({
      slug,
      name_fr: input.name_fr,
      name_ar: input.name_ar || input.name_fr,
      description_fr: input.description_fr || null,
      trigger_event: input.trigger_event,
      conditions,
      actions: [{ type: input.actionType ?? "notify_admin", label: input.actionLabel }],
      delay_minutes: Math.max(0, input.delay_minutes),
      is_active: true,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as AutomationWorkflowRow;
}

export async function testRunWorkflow(
  workflow: AutomationWorkflowRow,
): Promise<AutomationExecutionRow> {
  const samplePayloads: Record<AutomationWorkflowRow["trigger_event"], Record<string, unknown>> = {
    order_created: { total: 265.5, status: "pending", city: "Sousse" },
    low_stock: { available: 2, sku: "TEST-SKU" },
    order_delivered: { status: "delivered", total: 98.0 },
    abandoned_cart: { subtotal_tnd: 142.0, items_count: 2 },
    cod_collected: { collected_tnd: 145.5, carrier: "First Delivery" },
  };
  const payload = samplePayloads[workflow.trigger_event] ?? {};
  const matched = evaluateWorkflowConditions(workflow.conditions ?? [], payload);

  const stepsExecuted = matched
    ? (workflow.actions ?? []).map((a) => simulateWorkflowActionStep(a, payload))
    : [{ label: "Conditions non remplies — exécution ignorée", ok: false }];

  const status: AutomationExecutionRow["status"] = matched ? "completed" : "skipped";

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("automation_executions")
    .insert({
      workflow_id: workflow.id,
      workflow_name: workflow.name_fr,
      trigger_event: workflow.trigger_event,
      trigger_payload: payload,
      status,
      steps_executed: stepsExecuted,
    })
    .select("*")
    .single();
  if (error) throw error;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase as any)
    .from("automation_workflows")
    .update({
      run_count: (workflow.run_count ?? 0) + 1,
      last_run_at: new Date().toISOString(),
    })
    .eq("id", workflow.id);

  return data as AutomationExecutionRow;
}

export async function fetchExecutions(): Promise<AutomationExecutionRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("automation_executions")
    .select("*")
    .order("executed_at", { ascending: false })
    .limit(60);
  if (error) throw error;
  return (data ?? []) as AutomationExecutionRow[];
}

export async function fetchOperatingExpenses(): Promise<OperatingExpenseRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("operating_expenses")
    .select("*")
    .order("expense_date", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as OperatingExpenseRow[];
}

export async function createOperatingExpense(input: {
  category: OperatingExpenseRow["category"];
  label: string;
  amount_tnd: number;
  expense_date: string;
  notes?: string | null;
}): Promise<OperatingExpenseRow> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("operating_expenses")
    .insert({
      category: input.category,
      label: input.label,
      amount_tnd: roundTnd(input.amount_tnd),
      expense_date: input.expense_date,
      notes: input.notes ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as OperatingExpenseRow;
}

export function deleteOperatingExpense(input: DeleteWithReason) {
  return deleteFinanceRecord("operating_expenses", input);
}

export async function fetchTaxSettings(): Promise<TaxSettingsRow> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("tax_settings")
    .select("*")
    .eq("id", 1)
    .single();
  if (error) throw error;
  return data as TaxSettingsRow;
}

export async function saveTaxSettings(input: {
  vat_rate_pct: number;
  stamp_duty_tnd: number;
  fiscal_id: string;
  vat_included_in_prices: boolean;
}): Promise<TaxSettingsRow> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("tax_settings")
    .upsert({
      id: 1,
      vat_rate_pct: input.vat_rate_pct,
      stamp_duty_tnd: roundTnd(input.stamp_duty_tnd),
      fiscal_id: input.fiscal_id,
      vat_included_in_prices: input.vat_included_in_prices,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as TaxSettingsRow;
}

export type BiOrder = {
  id: string;
  reference: string;
  total: number;
  status: string;
  city: string | null;
  channel: string | null;
  created_at: string;
};

export type BiAnalyticsFilters = {
  from?: string | null;
  to?: string | null;
  status?: string | null;
  categoryId?: string | null;
  brandId?: string | null;
  productId?: string | null;
  channel?: string | null;
  city?: string | null;
  originType?: string | null;
  providerId?: string | null;
  supplierId?: string | null;
};

export type BiAnalyticsSnapshot = {
  orders: BiOrder[];
  categoryOrderIds: Record<string, string[]>;
  salesByDate: { date: string; revenueTnd: number; orders: number }[];
  salesByCity: { city: string; revenueTnd: number; orders: number }[];
  salesByCategory: { category: string; revenueTnd: number; qty: number }[];
  salesByChannel: { channel: string; revenueTnd: number; orders: number }[];
  availableCities: string[];
  kpis: {
    totalRevenueTnd: number;
    deliveredRevenueTnd: number;
    grossMarginTnd: number;
    grossMarginPct: number;
    ordersTotal: number;
    deliveryRatePct: number;
    cancelRatePct: number;
    returnRatePct: number;
    refusalRatePct: number;
    confirmationRatePct: number;
    avgProcessingHours: number | null;
    cartAbandonmentPct: number | null;
    avgOrderValueTnd: number;
    inventoryValuationTnd: number;
    totalUnitsInStock: number;
    marketingSpendTnd: number;
    marketingRevenueTnd: number;
    blendedRoas: number;
  };
};

export async function fetchBiAnalyticsSnapshot(
  filters: BiAnalyticsFilters = {},
): Promise<BiAnalyticsSnapshot> {
  const cutoffIso = filters.from ?? null;
  const endIso = filters.to ?? null;

  const ordersPage = (from: number, to: number) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q = (supabase as any)
      .from("orders")
      .select("id, reference, total, status, city, channel, created_at, user_id, phone, email")
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);
    const since = cutoffIso ? q.gte("created_at", cutoffIso) : q;
    return endIso ? since.lt("created_at", endIso) : since;
  };

  const itemsPage = (from: number, to: number) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const q = (supabase as any)
      .from("order_items")
      .select(
        "id, order_id, quantity, line_total, unit_cost, product_id, orders!inner(status, archived_at, channel, city, created_at), order_batch_allocations(origin_type), products(categories(name_fr))",
      )
      .is("orders.archived_at", null)
      .order("id")
      .range(from, to);
    const since = cutoffIso ? q.gte("orders.created_at", cutoffIso) : q;
    return endIso ? since.lt("orders.created_at", endIso) : since;
  };

  const eventsPage = (from: number, to: number) => {
    const q = supabase
      .from("order_status_history")
      .select("order_id, to_status, created_at")
      .in("to_status", ["confirmed", "shipped"])
      .order("id")
      .range(from, to);
    return cutoffIso ? q.gte("created_at", cutoffIso) : q;
  };

  const picked = (v: string | null | undefined) => (v && v !== "all" ? v : null);
  const providerId = picked(filters.providerId);
  const supplierId = picked(filters.supplierId);
  const [carrierRes, supplierRes] = await Promise.all([
    providerId
      ? fetchAllRows((from, to) =>
          supabase
            .from("delivery_shipments")
            .select("order_id")
            .eq("provider_id", providerId)
            .order("id")
            .range(from, to),
        )
      : null,
    supplierId
      ? fetchAllRows((from, to) =>
          supabase
            .from("order_batch_allocations")
            .select("order_id, order_item_id, stock_batches!inner(supplier_id)")
            .eq("stock_batches.supplier_id", supplierId)
            .is("released_at", null)
            .order("id")
            .range(from, to),
        )
      : null,
  ]);
  if (carrierRes?.error) throw carrierRes.error;
  if (supplierRes?.error) throw supplierRes.error;
  const productId = picked(filters.productId);
  const brandId = picked(filters.brandId);
  const categoryId = picked(filters.categoryId);
  const productRes =
    productId || brandId || categoryId
      ? await fetchAllRows((from, to) => {
          let q = supabase
            .from("order_items")
            .select("id, order_id, products!inner(brand_id, category_id)")
            .order("id")
            .range(from, to);
          if (productId) q = q.eq("product_id", productId);
          if (brandId) q = q.eq("products.brand_id", brandId);
          if (categoryId) q = q.eq("products.category_id", categoryId);
          return q;
        })
      : null;
  if (productRes?.error) throw productRes.error;
  const scope = biScope(
    carrierRes?.data ?? null,
    supplierRes?.data ?? null,
    productRes?.data.map((r) => ({ order_id: r.order_id, order_item_id: r.id })) ?? null,
  );

  const [ordersRes, itemsRes, variantsRes, campaignsRes, eventsRes] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fetchAllRows<any, Error>(ordersPage),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fetchAllRows<any, Error>(itemsPage),
    fetchAllRows((from, to) =>
      supabase
        .from("product_variants")
        .select(
          "id, price, product_id, inventory(available), variant_costs(cost), products(landed_cost, brand_id, category_id), stock_batches(origin_type)",
        )
        .eq("is_active", true)
        .order("id")
        .range(from, to),
    ),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any).from("marketing_campaigns").select("spend_tnd, revenue_tnd").limit(200),
    fetchAllRows(eventsPage),
  ]);

  // Roles without marketing access simply see no abandonment figure.
  const cartsRes = await fetchAllRows((from, to) => {
    const q = supabase
      .from("abandoned_carts")
      .select("created_at, updated_at, status, user_id, customer_phone, customer_email")
      .order("id")
      .range(from, to);
    const since = cutoffIso ? q.gte("created_at", cutoffIso) : q;
    return endIso ? since.lt("created_at", endIso) : since;
  });

  if (ordersRes.error) throw ordersRes.error;
  if (itemsRes.error) throw itemsRes.error;
  if (variantsRes.error) throw variantsRes.error;
  if (eventsRes.error) throw eventsRes.error;

  const allOrders = (ordersRes.data ?? []) as (BiOrder & {
    user_id: string | null;
    phone: string | null;
    email: string | null;
  })[];

  const availableCities = [
    ...new Set(allOrders.map((o) => (o.city ?? "").trim()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));

  const orders = allOrders.filter((o) => {
    if (!scope.order(o.id)) return false;
    if (picked(filters.status) && o.status !== filters.status) return false;
    if (filters.channel && filters.channel !== "all" && (o.channel ?? "web") !== filters.channel) {
      return false;
    }
    if (filters.city && filters.city !== "all" && (o.city ?? "").trim() !== filters.city) {
      return false;
    }
    return true;
  });

  // Refused parcels and returns on their way back are not sales.
  const NOT_SALES = ["cancelled", "returned", "refused", "return_in_progress"];
  const validOrders = orders.filter((o) => !NOT_SALES.includes(o.status));
  const delivered = orders.filter((o) => o.status === "delivered");
  const cancelled = orders.filter((o) => o.status === "cancelled");
  const returned = orders.filter((o) => o.status === "returned");
  const refused = orders.filter((o) => ["refused", "return_in_progress"].includes(o.status));

  const dateMap = new Map<string, { date: string; revenueTnd: number; orders: number }>();
  const cityMap = new Map<string, { city: string; revenueTnd: number; orders: number }>();
  const channelMap = new Map<string, { channel: string; revenueTnd: number; orders: number }>();

  let totalRevenueTnd = 0;
  for (const o of validOrders) {
    const rev = Number(o.total || 0);
    totalRevenueTnd += rev;
    const dKey = String(o.created_at).slice(0, 10);
    const dPrev = dateMap.get(dKey) ?? { date: dKey, revenueTnd: 0, orders: 0 };
    dPrev.revenueTnd = roundTnd(dPrev.revenueTnd + rev);
    dPrev.orders += 1;
    dateMap.set(dKey, dPrev);

    const cKey = (o.city || "Non spécifié").trim();
    const cPrev = cityMap.get(cKey) ?? { city: cKey, revenueTnd: 0, orders: 0 };
    cPrev.revenueTnd = roundTnd(cPrev.revenueTnd + rev);
    cPrev.orders += 1;
    cityMap.set(cKey, cPrev);

    const chKey = (o.channel || "web").trim();
    const chPrev = channelMap.get(chKey) ?? { channel: chKey, revenueTnd: 0, orders: 0 };
    chPrev.revenueTnd = roundTnd(chPrev.revenueTnd + rev);
    chPrev.orders += 1;
    channelMap.set(chKey, chPrev);
  }

  const catMap = new Map<string, { category: string; revenueTnd: number; qty: number }>();
  const catOrders = new Map<string, Set<string>>();
  let itemsRevenueForMargin = 0;
  let itemsCostForMargin = 0;
  for (const raw of itemsRes.data ?? []) {
    const ord = Array.isArray(raw.orders) ? raw.orders[0] : raw.orders;
    if (!ord || NOT_SALES.includes(ord.status)) continue;
    if (!scope.line(raw.order_id, raw.id)) continue;
    if (picked(filters.status) && ord.status !== filters.status) continue;
    if (
      filters.channel &&
      filters.channel !== "all" &&
      (ord.channel ?? "web") !== filters.channel
    ) {
      continue;
    }
    if (filters.city && filters.city !== "all" && (ord.city ?? "").trim() !== filters.city) {
      continue;
    }
    const prod = Array.isArray(raw.products) ? raw.products[0] : raw.products;
    // The lots this line was served from.
    const lineOrigin = originOf(raw.order_batch_allocations);
    if (filters.originType && filters.originType !== "all" && lineOrigin !== filters.originType) {
      continue;
    }
    const cat = prod && "categories" in prod ? prod.categories : null;
    const catObj = Array.isArray(cat) ? cat[0] : cat;
    const catName = (catObj as { name_fr?: string } | null)?.name_fr ?? "Autres";
    const lineRev = Number(raw.line_total || 0);
    const qty = Number(raw.quantity || 0);
    const unitCost = Number(raw.unit_cost || 0);
    itemsRevenueForMargin += lineRev;
    itemsCostForMargin += unitCost * qty;

    const prev = catMap.get(catName) ?? { category: catName, revenueTnd: 0, qty: 0 };
    prev.revenueTnd = roundTnd(prev.revenueTnd + lineRev);
    prev.qty += qty;
    catMap.set(catName, prev);
    catOrders.set(catName, (catOrders.get(catName) ?? new Set()).add(raw.order_id));
  }

  let inventoryValuationTnd = 0;
  let totalUnitsInStock = 0;
  for (const v of variantsRes.data ?? []) {
    const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
    const vc = Array.isArray(v.variant_costs) ? v.variant_costs[0] : v.variant_costs;
    const prod = Array.isArray(v.products) ? v.products[0] : v.products;
    if (productId && v.product_id !== productId) continue;
    if (brandId && prod?.brand_id !== brandId) continue;
    if (categoryId && prod?.category_id !== categoryId) continue;
    const stockOrigin = originOf(v.stock_batches);
    if (filters.originType && filters.originType !== "all" && stockOrigin !== filters.originType) {
      continue;
    }
    const avail = Number(inv?.available ?? 0);
    const cost = Number(vc?.cost ?? prod?.landed_cost ?? Number(v.price) * 0.5);
    totalUnitsInStock += avail;
    inventoryValuationTnd += avail * cost;
  }

  const campaigns = (campaignsRes.data ?? []) as { spend_tnd: number; revenue_tnd: number }[];
  const marketingSpendTnd = roundTnd(campaigns.reduce((s, c) => s + Number(c.spend_tnd || 0), 0));
  const marketingRevenueTnd = roundTnd(
    campaigns.reduce((s, c) => s + Number(c.revenue_tnd || 0), 0),
  );
  const blendedRoas =
    marketingSpendTnd > 0 ? Math.round((marketingRevenueTnd / marketingSpendTnd) * 100) / 100 : 0;

  const deliveredRevenueTnd = roundTnd(delivered.reduce((s, o) => s + Number(o.total || 0), 0));
  const grossMarginTnd = roundTnd(itemsRevenueForMargin - itemsCostForMargin);
  const grossMarginPct =
    itemsRevenueForMargin > 0
      ? Math.round((grossMarginTnd / itemsRevenueForMargin) * 1000) / 10
      : 0;

  return {
    orders,
    categoryOrderIds: Object.fromEntries([...catOrders].map(([k, v]) => [k, [...v]])),
    salesByDate: [...dateMap.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-30),
    salesByCity: [...cityMap.values()].sort((a, b) => b.revenueTnd - a.revenueTnd).slice(0, 10),
    salesByCategory: [...catMap.values()].sort((a, b) => b.revenueTnd - a.revenueTnd).slice(0, 10),
    salesByChannel: [...channelMap.values()].sort((a, b) => b.revenueTnd - a.revenueTnd),
    availableCities,
    kpis: {
      totalRevenueTnd: roundTnd(totalRevenueTnd),
      deliveredRevenueTnd,
      grossMarginTnd,
      grossMarginPct,
      ordersTotal: orders.length,
      deliveryRatePct:
        orders.length > 0 ? Math.round((delivered.length / orders.length) * 1000) / 10 : 0,
      cancelRatePct:
        orders.length > 0 ? Math.round((cancelled.length / orders.length) * 1000) / 10 : 0,
      returnRatePct:
        orders.length > 0 ? Math.round((returned.length / orders.length) * 1000) / 10 : 0,
      ...processingKpis(orders, eventsRes.data),
      cartAbandonmentPct: cartsRes.error ? null : abandonmentRatePct(cartsRes.data, allOrders),
      refusalRatePct:
        orders.length > 0 ? Math.round((refused.length / orders.length) * 1000) / 10 : 0,
      avgOrderValueTnd: validOrders.length > 0 ? roundTnd(totalRevenueTnd / validOrders.length) : 0,
      inventoryValuationTnd: roundTnd(inventoryValuationTnd),
      totalUnitsInStock,
      marketingSpendTnd,
      marketingRevenueTnd,
      blendedRoas,
    },
  };
}
