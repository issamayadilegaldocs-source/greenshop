import { getAppConfig } from "@/lib/config-center";
import { ensureServerAppConfig } from "@/lib/config-center.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { roundTnd } from "@/lib/erp/landed-cost";

export type InsightSeverity = "critical" | "warning" | "opportunity" | "info";
export type InsightDomain =
  | "orders"
  | "inventory"
  | "imports"
  | "pricing"
  | "delivery"
  | "returns"
  | "marketing"
  | "finance"
  | "catalog"
  | "crm";

export type InsightSuggestedAction = {
  to: string;
  labelFr: string;
  labelAr: string;
};

export type OperationalInsightDraft = {
  dedupe_key: string;
  domain: InsightDomain;
  severity: InsightSeverity;
  target_permission: string;
  title_fr: string;
  title_ar: string;
  summary_fr: string;
  summary_ar: string;
  entity_type: string | null;
  entity_id: string | null;
  impact_tnd: number | null;
  suggested_action: InsightSuggestedAction;
};

const MANAGED_DEDUPE_PREFIXES = [
  "ops:pending-orders",
  "ops:cod-overdue-7d",
  "ops:low-stock-no-po",
  "ops:repeat-returns-30d",
  "ops:catalog-bilingual-gaps",
] as const;

function fmtTnd(v: number): string {
  return `${roundTnd(v).toFixed(3).replace(".", ",")} DT`;
}

/**
 * Pure Tier-0 SQL operational insight detector.
 * Evaluates live orders, COD cash aging, inventory vs open POs, repeated returns, and catalog completeness,
 * then upserts deduplicated rows into `public.ai_insights` without overriding active snoozes/dismissals.
 */
export async function refreshOperationalInsights(
  sb: SupabaseClient<Database>,
): Promise<{ generated: number; resolved: number }> {
  await ensureServerAppConfig();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const cutoff12hIso = new Date(now - 12 * 3600_000).toISOString();
  const cutoff7dIso = new Date(now - 7 * 86400_000).toISOString();
  const cutoff30dIso = new Date(now - 30 * 86400_000).toISOString();

  const [pendingRes, overdueCodRes, lowStockRes, openPoItemsRes, returns30dRes, publishedProdsRes] =
    await Promise.all([
      sb
        .from("orders")
        .select("id, reference, total, created_at")
        .is("archived_at", null)
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(100),
      sb
        .from("orders")
        .select("id, reference, total, delivered_at, created_at")
        .is("archived_at", null)
        .eq("status", "delivered")
        .eq("payment_status", "unpaid")
        .lte("delivered_at", cutoff7dIso)
        .limit(100),
      sb
        .from("inventory")
        .select(
          "variant_id, available, low_stock_threshold, product_variants!inner(id, sku, is_active, price, products!inner(id, name_fr, status, price))",
        )
        .limit(400),
      sb
        .from("purchase_order_items")
        .select("variant_id, purchase_orders!inner(status)")
        .in("purchase_orders.status", ["draft", "ordered", "partial"])
        .limit(400),
      sb
        .from("returns")
        .select(
          "id, status, created_at, return_items(quantity, order_items(product_id, product_name))",
        )
        .neq("status", "rejected")
        .gte("created_at", cutoff30dIso)
        .limit(200),
      sb
        .from("products")
        .select("id, name_fr, name_ar, description_fr, description_ar")
        .eq("status", "published")
        .limit(300),
    ]);

  const drafts: OperationalInsightDraft[] = [];

  // 1. Pending COD orders waiting confirmation
  const pendingOrders = (pendingRes.data ?? []) as {
    id: string;
    reference: string;
    total: number;
    created_at: string;
  }[];
  const stalePending = pendingOrders.filter((o) => o.created_at <= cutoff12hIso);
  if (stalePending.length > 0 || pendingOrders.length >= 3) {
    const totalTnd = roundTnd(pendingOrders.reduce((s, o) => s + Number(o.total || 0), 0));
    const oldestHours = pendingOrders[0]
      ? Math.round((now - +new Date(pendingOrders[0].created_at)) / 3600_000)
      : 0;
    const isCritical = stalePending.length >= 2 || oldestHours >= 24;
    drafts.push({
      dedupe_key: "ops:pending-orders",
      domain: "orders",
      severity: isCritical ? "critical" : "warning",
      target_permission: "orders.manage",
      title_fr: `${pendingOrders.length} commande${pendingOrders.length > 1 ? "s" : ""} COD en attente de confirmation`,
      title_ar: `${pendingOrders.length} طلبات بانتظار التأكيد الهاتفي`,
      summary_fr:
        stalePending.length > 0
          ? `${stalePending.length} commande(s) attendent depuis plus de 12h (plus ancienne : ${oldestHours}h) pour ${fmtTnd(totalTnd)}. Un appel rapide réduit fortement les annulations COD.`
          : `${pendingOrders.length} commandes en attente pour un total de ${fmtTnd(totalTnd)}. Confirmez-les avant le départ transporteur.`,
      summary_ar:
        stalePending.length > 0
          ? `${stalePending.length} طلبات معلّقة منذ أكثر من 12 ساعة (أقدمها ${oldestHours} ساعة) بقيمة ${fmtTnd(totalTnd)}. الاتصال السريع يقلل إلغاء COD.`
          : `${pendingOrders.length} طلبات في الانتظار بقيمة إجمالية ${fmtTnd(totalTnd)}.`,
      entity_type: "order",
      entity_id: pendingOrders[0]?.id ?? null,
      impact_tnd: totalTnd,
      suggested_action: {
        to: "/admin/orders",
        labelFr: "Traiter les commandes",
        labelAr: "معالجة الطلبات",
      },
    });
  }

  // 2. Delivered unpaid COD aged > 7 days
  const overdueCod = (overdueCodRes.data ?? []) as {
    id: string;
    reference: string;
    total: number;
    delivered_at: string | null;
  }[];
  if (overdueCod.length > 0) {
    const overdueTotal = roundTnd(overdueCod.reduce((s, o) => s + Number(o.total || 0), 0));
    drafts.push({
      dedupe_key: "ops:cod-overdue-7d",
      domain: "finance",
      severity: "critical",
      target_permission: "finances.view",
      title_fr: `${fmtTnd(overdueTotal)} COD livrés non encaissés (> 7 jours)`,
      title_ar: `${fmtTnd(overdueTotal)} مبالغ COD مسلّمة غير محصّلة (+7 أيام)`,
      summary_fr: `${overdueCod.length} commande(s) livrée(s) il y a plus de 7 jours restent marquées « Non payées ». Vérifiez le bordereau transporteur et encaissez la trésorerie.`,
      summary_ar: `${overdueCod.length} طلبات تم تسليمها منذ أكثر من 7 أيام ولم تُحصّل بعد. يرجى مراجعة كشف شركة التوصيل.`,
      entity_type: "order",
      entity_id: overdueCod[0]?.id ?? null,
      impact_tnd: overdueTotal,
      suggested_action: {
        to: "/admin/finances",
        labelFr: "Réconcilier le COD",
        labelAr: "تسوية التحصيل",
      },
    });
  }

  // 3. Critical low stock with no open purchase order
  const openPoVariants = new Set<string>(
    ((openPoItemsRes.data ?? []) as { variant_id: string | null }[])
      .map((r) => r.variant_id)
      .filter((id): id is string => Boolean(id)),
  );
  const lowStockRows = (
    (lowStockRes.data ?? []) as unknown as {
      variant_id: string;
      available: number;
      low_stock_threshold: number;
      product_variants:
        | {
            id: string;
            sku: string;
            is_active: boolean;
            price: number | null;
            products:
              | { id: string; name_fr: string; status: string; price: number }
              | { id: string; name_fr: string; status: string; price: number }[]
              | null;
          }
        | {
            id: string;
            sku: string;
            is_active: boolean;
            price: number | null;
            products:
              | { id: string; name_fr: string; status: string; price: number }
              | { id: string; name_fr: string; status: string; price: number }[]
              | null;
          }[];
    }[]
  ).filter((row) => {
    const v = Array.isArray(row.product_variants) ? row.product_variants[0] : row.product_variants;
    if (!v || !v.is_active) return false;
    const prod = Array.isArray(v.products) ? v.products[0] : v.products;
    if (!prod || prod.status !== "published") return false;
    return (
      Number(row.available) <=
        Number(row.low_stock_threshold ?? getAppConfig("inventory.low_stock_threshold")) &&
      !openPoVariants.has(v.id)
    );
  });

  if (lowStockRows.length > 0) {
    const zeroCount = lowStockRows.filter((r) => Number(r.available) <= 0).length;
    const estPotentialTnd = roundTnd(
      lowStockRows.reduce((s, r) => {
        const v = Array.isArray(r.product_variants) ? r.product_variants[0] : r.product_variants;
        const prod = v && (Array.isArray(v.products) ? v.products[0] : v.products);
        const unit = Number(v?.price ?? prod?.price ?? 0);
        return s + unit * 3;
      }, 0),
    );
    const sampleNames = lowStockRows
      .slice(0, 2)
      .map((r) => {
        const v = Array.isArray(r.product_variants) ? r.product_variants[0] : r.product_variants;
        const prod = v && (Array.isArray(v.products) ? v.products[0] : v.products);
        return prod?.name_fr ?? v?.sku ?? "";
      })
      .filter(Boolean)
      .join(", ");

    drafts.push({
      dedupe_key: "ops:low-stock-no-po",
      domain: "inventory",
      severity: zeroCount > 0 ? "critical" : "warning",
      target_permission: "inventory.view",
      title_fr: `${lowStockRows.length} variante(s) en tension sans commande fournisseur`,
      title_ar: `${lowStockRows.length} منتجات بمخزون حرج دون طلب تموين`,
      summary_fr: `${zeroCount > 0 ? `${zeroCount} déjà en rupture totale` : "Seuil critique atteint"}${sampleNames ? ` (ex. ${sampleNames})` : ""}. Aucun bon de commande ouvert pour ces références.`,
      summary_ar: `${zeroCount > 0 ? `${zeroCount} نفد مخزونها بالكامل` : "وصلت للحد الأدنى"}${sampleNames ? ` (مثل ${sampleNames})` : ""} بدون طلب شراء مفتوح.`,
      entity_type: "inventory",
      entity_id: lowStockRows[0]?.variant_id ?? null,
      impact_tnd: estPotentialTnd > 0 ? estPotentialTnd : null,
      suggested_action: {
        to: "/admin/inventory",
        labelFr: "Planifier le réassort",
        labelAr: "مراجعة المخزون والتموين",
      },
    });
  }

  // 4. Repeated returns on the same product (>= 2 in 30 days)
  const returnsByProduct = new Map<string, { name: string; count: number; productId: string }>();
  for (const ret of (returns30dRes.data ?? []) as unknown as {
    id: string;
    return_items: {
      quantity: number;
      order_items:
        | { product_id: string | null; product_name: string }
        | { product_id: string | null; product_name: string }[]
        | null;
    }[];
  }[]) {
    const seenProductsInRet = new Set<string>();
    for (const ri of ret.return_items ?? []) {
      const oi = Array.isArray(ri.order_items) ? ri.order_items[0] : ri.order_items;
      if (!oi?.product_name) continue;
      const key = oi.product_id ?? oi.product_name.toLowerCase();
      if (seenProductsInRet.has(key)) continue;
      seenProductsInRet.add(key);
      const prev = returnsByProduct.get(key) ?? {
        name: oi.product_name,
        count: 0,
        productId: oi.product_id ?? key,
      };
      prev.count += 1;
      returnsByProduct.set(key, prev);
    }
  }
  const repeatReturnProds = [...returnsByProduct.values()]
    .filter((p) => p.count >= 2)
    .sort((a, b) => b.count - a.count);

  if (repeatReturnProds.length > 0) {
    const top = repeatReturnProds[0]!;
    drafts.push({
      dedupe_key: "ops:repeat-returns-30d",
      domain: "returns",
      severity: top.count >= 4 ? "critical" : "warning",
      target_permission: "returns.manage",
      title_fr: `Alerte qualité / coupe : ${top.count} retours sur « ${top.name} »`,
      title_ar: `تنبيه جودة / مقاس: ${top.count} إرجاعات على «${top.name}»`,
      summary_fr: `${repeatReturnProds.length} produit(s) cumulent au moins 2 retours sur 30 jours. Vérifiez le guide des tailles, les photos ou le lot fournisseur.`,
      summary_ar: `${repeatReturnProds.length} منتج(ات) سجلت إرجاعات متكررة خلال 30 يوماً. يُنصح بمراجعة دليل المقاسات أو جودة الدفعة.`,
      entity_type: "product",
      entity_id: top.productId,
      impact_tnd: null,
      suggested_action: {
        to: "/admin/returns",
        labelFr: "Analyser les retours",
        labelAr: "تحليل المرتجعات",
      },
    });
  }

  // 5. Published catalog bilingual / description gaps (opportunity)
  const published = (publishedProdsRes.data ?? []) as {
    id: string;
    name_fr: string;
    name_ar: string | null;
    description_fr: string | null;
    description_ar: string | null;
  }[];
  const missingBilingual = published.filter(
    (p) =>
      !p.name_ar?.trim() ||
      !p.description_ar?.trim() ||
      (p.description_fr?.trim().length ?? 0) < 40,
  );
  if (missingBilingual.length >= 2) {
    drafts.push({
      dedupe_key: "ops:catalog-bilingual-gaps",
      domain: "catalog",
      severity: "opportunity",
      target_permission: "products.manage",
      title_fr: `${missingBilingual.length} fiches publiées incomplètes (AR ou description courte)`,
      title_ar: `${missingBilingual.length} بطاقات منتجات منشورة ناقصة (عربية أو وصف قصير)`,
      summary_fr: `Compléter les titres arabes et descriptions améliore la recherche FR/AR/Derja et la conversion mobile. Utilisez le Coach IA directement dans la fiche produit.`,
      summary_ar: `إكمال العناوين والأوصاف العربية يحسّن البحث بالعربية والدارجة ويرفع المبيعات عبر الهاتف.`,
      entity_type: "product",
      entity_id: missingBilingual[0]?.id ?? null,
      impact_tnd: null,
      suggested_action: {
        to: "/admin/products",
        labelFr: "Enrichir les fiches",
        labelAr: "إثراء البطاقات",
      },
    });
  }

  // Read existing managed rows so we never clobber an active snooze or recent dismissal
  const { data: existingRows } = await sb
    .from("ai_insights")
    .select("id, dedupe_key, status, snoozed_until, updated_at")
    .in("dedupe_key", [...MANAGED_DEDUPE_PREFIXES]);

  const existingByKey = new Map<
    string,
    {
      id: string;
      dedupe_key: string;
      status: string;
      snoozed_until: string | null;
      updated_at: string;
    }
  >();
  for (const row of (existingRows ?? []) as {
    id: string;
    dedupe_key: string | null;
    status: string;
    snoozed_until: string | null;
    updated_at: string;
  }[]) {
    if (row.dedupe_key) {
      existingByKey.set(row.dedupe_key, { ...row, dedupe_key: row.dedupe_key });
    }
  }

  const activeKeys = new Set(drafts.map((d) => d.dedupe_key));
  let generated = 0;
  let resolved = 0;

  for (const draft of drafts) {
    const existing = existingByKey.get(draft.dedupe_key);
    const isSnoozed =
      existing?.status === "snoozed" &&
      existing.snoozed_until != null &&
      existing.snoozed_until > nowIso;
    const isRecentlyDismissed =
      existing?.status === "dismissed" && now - +new Date(existing.updated_at) < 48 * 3600_000;

    if (isSnoozed || isRecentlyDismissed) {
      // Refresh metrics/copy silently while preserving snooze/dismissal state
      await sb
        .from("ai_insights")
        .update({
          severity: draft.severity,
          title_fr: draft.title_fr,
          title_ar: draft.title_ar,
          summary_fr: draft.summary_fr,
          summary_ar: draft.summary_ar,
          impact_tnd: draft.impact_tnd,
          suggested_action: draft.suggested_action as unknown as NonNullable<Json>,
          updated_at: nowIso,
        })
        .eq("id", existing.id);
      continue;
    }

    const { error } = await sb.from("ai_insights").upsert(
      {
        dedupe_key: draft.dedupe_key,
        domain: draft.domain,
        severity: draft.severity,
        target_permission: draft.target_permission,
        title_fr: draft.title_fr,
        title_ar: draft.title_ar,
        summary_fr: draft.summary_fr,
        summary_ar: draft.summary_ar,
        entity_type: draft.entity_type,
        entity_id: draft.entity_id,
        impact_tnd: draft.impact_tnd,
        suggested_action: draft.suggested_action as unknown as NonNullable<Json>,
        status: "active",
        snoozed_until: null,
        updated_at: nowIso,
      },
      { onConflict: "dedupe_key" },
    );
    if (!error) generated += 1;
  }

  // Auto-resolve managed insights whose underlying anomaly has cleared
  for (const [key, row] of existingByKey.entries()) {
    if (!activeKeys.has(key) && (row.status === "active" || row.status === "snoozed")) {
      const { error } = await sb
        .from("ai_insights")
        .update({ status: "acted", snoozed_until: null, updated_at: nowIso })
        .eq("id", row.id);
      if (!error) resolved += 1;
    }
  }

  return { generated, resolved };
}
