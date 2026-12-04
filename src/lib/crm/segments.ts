import type { CustomerMetrics, SegmentCode } from "@/lib/ops/delivery-crm";

export type SegmentRules = {
  vipOrders: number;
  vipSpentTnd: number;
  highBasketTnd: number;
  loyalOrders: number;
  inactiveDays: number;
};

export const DEFAULT_SEGMENT_RULES: SegmentRules = {
  vipOrders: 3,
  vipSpentTnd: 500,
  highBasketTnd: 200,
  loyalOrders: 2,
  inactiveDays: 60,
};

export function segmentRules(s: Record<string, unknown> | null | undefined): SegmentRules {
  const n = (key: string, fallback: number) => Number(s?.[key] ?? fallback) || fallback;
  const d = DEFAULT_SEGMENT_RULES;
  return {
    vipOrders: n("seg_vip_orders", d.vipOrders),
    vipSpentTnd: n("seg_vip_spent_tnd", d.vipSpentTnd),
    highBasketTnd: n("seg_high_basket_tnd", d.highBasketTnd),
    loyalOrders: n("seg_loyal_orders", d.loyalOrders),
    inactiveDays: n("seg_inactive_days", d.inactiveDays),
  };
}

/** The rule that puts a customer in a segment, in French and Arabic. */
export function segmentRuleText(code: SegmentCode, r: SegmentRules): [string, string] {
  switch (code) {
    case "vip":
      return [
        `${r.vipOrders} commandes livrées ou ${r.vipSpentTnd} DT livrés`,
        `${r.vipOrders} طلبات مسلمة أو ${r.vipSpentTnd} د.ت`,
      ];
    case "high_value":
      return [
        `Panier moyen livré dès ${r.highBasketTnd} DT`,
        `متوسط سلة من ${r.highBasketTnd} د.ت`,
      ];
    case "returning":
      return [`${r.loyalOrders} commandes livrées ou plus`, `${r.loyalOrders} طلبات مسلمة أو أكثر`];
    case "new":
      return ["Une seule commande livrée, récente", "طلبية مسلمة واحدة حديثة"];
    case "active":
      return [
        `Au moins une commande livrée, dernière commande depuis moins de ${r.inactiveDays} jours`,
        `طلبية مسلمة وآخر طلبية منذ أقل من ${r.inactiveDays} يوماً`,
      ];
    case "inactive":
      return [
        `Aucune commande depuis ${r.inactiveDays} jours`,
        `بدون طلبية منذ ${r.inactiveDays} يوماً`,
      ];
    case "frequent_returns":
      return ["Au moins une commande annulée, refusée ou retournée", "طلبية ملغاة أو مرجعة"];
  }
}

type Order = { status: string; total: number | string; created_at: string };

const LOST = ["cancelled", "returned", "refused", "return_in_progress"];

/** A valid order is a delivered one: returned or cancelled orders leave that status. */
export function customerMetrics(orders: Order[], now: number): CustomerMetrics {
  const delivered = orders.filter((o) => o.status === "delivered");
  const last = orders.reduce<string | null>(
    (max, o) => (!max || o.created_at > max ? o.created_at : max),
    null,
  );
  return {
    totalOrders: orders.length,
    validOrders: delivered.length,
    totalSpentTnd: delivered.reduce((s, o) => s + (Number(o.total) || 0), 0),
    cancelledOrReturned: orders.filter((o) => LOST.includes(o.status)).length,
    daysSinceLastOrder: last ? Math.floor((now - Date.parse(last)) / 86_400_000) : null,
  };
}

export type Merge = { id: string; source_key: string; target_key: string };

/** The record a customer key now belongs to. */
export function resolveCustomerKey(key: string, merges: Merge[]): string {
  const next = new Map(merges.map((m) => [m.source_key, m.target_key]));
  let current = key;
  for (let i = 0; i < 20 && next.has(current); i += 1) current = next.get(current)!;
  return current;
}

export const orderCustomerKey = (o: { user_id: string | null; phone: string }) =>
  o.user_id || `phone:${o.phone.replace(/\D/g, "")}`;
