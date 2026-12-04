import { DEFAULT_SEGMENT_RULES, type SegmentRules } from "@/lib/crm/segments";
import { roundTnd } from "@/lib/erp/landed-cost";

export type SegmentCode =
  "vip" | "high_value" | "returning" | "new" | "active" | "inactive" | "frequent_returns";

/**
 * Computes Tunisian COD carrier settlement to exact TND millimes:
 * net_payable = max(0, cod_amount - carrier_fee - cod_commission)
 */
export function computeCodSettlement(
  codAmountTnd: number,
  carrierFeeTnd: number,
  commissionPct: number,
): { commissionTnd: number; netPayableTnd: number } {
  const cod = Math.max(0, roundTnd(codAmountTnd));
  const fee = Math.max(0, roundTnd(carrierFeeTnd));
  const commissionTnd = roundTnd((cod * Math.max(0, commissionPct)) / 100);
  const netPayableTnd = Math.max(0, roundTnd(cod - fee - commissionTnd));
  return { commissionTnd, netPayableTnd };
}

export type CustomerMetrics = {
  totalOrders: number;
  validOrders: number;
  totalSpentTnd: number;
  cancelledOrReturned: number;
  daysSinceLastOrder: number | null;
};

/** Classifies a customer into PRD §10.2 CRM segments from real order history. */
export function classifyCustomerSegments(
  m: CustomerMetrics,
  r: SegmentRules = DEFAULT_SEGMENT_RULES,
): SegmentCode[] {
  const tags: SegmentCode[] = [];
  const aov = m.validOrders > 0 ? m.totalSpentTnd / m.validOrders : 0;

  const inactive = m.daysSinceLastOrder != null && m.daysSinceLastOrder >= r.inactiveDays;
  if (m.validOrders >= r.vipOrders || m.totalSpentTnd >= r.vipSpentTnd) tags.push("vip");
  if (aov >= r.highBasketTnd) tags.push("high_value");
  if (m.validOrders >= r.loyalOrders) tags.push("returning");
  // "new" and "inactive" never apply together.
  if (!inactive && m.validOrders === 1 && (m.daysSinceLastOrder ?? 0) <= 30) {
    tags.push("new");
  }
  if (!inactive && m.validOrders > 0 && m.daysSinceLastOrder != null) tags.push("active");
  if (inactive) tags.push("inactive");
  if (m.cancelledOrReturned >= 1) tags.push("frequent_returns");

  return tags;
}

export type CarrierCsvRow = {
  order_reference: string;
  customer_name: string;
  customer_phone: string;
  city: string;
  address: string;
  cod_amount_tnd: number;
  tracking_number?: string | null;
  provider_name?: string | null;
};

/** Generates a UTF-8 BOM CSV ready for Tunisian delivery carrier portals (First Delivery / Aramex / Navex). */
export function buildCarrierExportCsv(rows: CarrierCsvRow[]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const headers = [
    "Reference",
    "Destinataire",
    "Telephone",
    "Gouvernorat",
    "Adresse",
    "Montant COD (TND)",
    "Transporteur",
    "Tracking",
  ];
  const lines = [
    headers.map(esc).join(","),
    ...rows.map((r) =>
      [
        r.order_reference,
        r.customer_name,
        r.customer_phone,
        r.city,
        r.address,
        roundTnd(r.cod_amount_tnd).toFixed(3),
        r.provider_name ?? "",
        r.tracking_number ?? "",
      ]
        .map(esc)
        .join(","),
    ),
  ];
  return "\uFEFF" + lines.join("\n");
}
