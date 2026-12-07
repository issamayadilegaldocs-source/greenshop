import { calculateLandedCost, roundTnd, type LandedCostLineInput } from "@/lib/erp/landed-cost";

/** Trade regime of an article: imported, bought in Tunisia, or sold for export. */
export type TradeType = "IMPORT" | "LOCAL" | "EXPORT";

export const TRADE_TYPES: {
  value: TradeType;
  fr: string;
  ar: string;
  hintFr: string;
  hintAr: string;
}[] = [
  {
    value: "LOCAL",
    fr: "Achat local",
    ar: "شراء محلي",
    hintFr: "Acheté en Tunisie : prix d'achat HT + transport + frais.",
    hintAr: "مشترى من تونس: سعر الشراء دون ضريبة + النقل + المصاريف.",
  },
  {
    value: "IMPORT",
    fr: "Import",
    ar: "استيراد",
    hintFr: "Acheté à l'étranger : valeur CIF + droits de douane + droit de consommation + frais.",
    hintAr: "مشترى من الخارج: القيمة CIF + المعاليم الديوانية + معلوم الاستهلاك + المصاريف.",
  },
  {
    value: "EXPORT",
    fr: "Export",
    ar: "تصدير",
    hintFr: "Vendu à l'étranger : TVA 0 % (exonération export) + frais d'export.",
    hintAr: "يباع في الخارج: أداء على القيمة المضافة 0 % + مصاريف التصدير.",
  },
];

/** Common Tunisian VAT rates, offered as presets (any rate 0–50 % stays allowed). */
export const VAT_PRESETS = [19, 13, 7, 0] as const;

/** Simulator inputs, stored on the product's trade profile (`cost_assumptions`). */
export type CostAssumptions = {
  /** Supplier unit price in `currency` (HT / FOB for an import). */
  supplier_unit_price: number;
  currency: "TND" | "CNY" | "USD" | "EUR";
  /** Rate to TND of `currency` (1 for TND). */
  exchange_rate: number;
  /** Freight / transport per unit, TND. */
  freight_unit_tnd: number;
  /** Insurance, % of the purchase value (import and export). */
  insurance_pct: number;
  /** Other fees per unit, TND: transit, port, bank (import) · transport (local) · documents (export). */
  other_fees_unit_tnd: number;
  /** Import VAT is recovered by a VAT-registered company, so it is not part of the cost. */
  vat_recoverable: boolean;
  /** Target margin on the selling price excluding VAT, %. */
  target_margin_pct: number;
  /** Export sale currency and its rate to TND. */
  export_currency: "TND" | "EUR" | "USD";
  export_rate: number;
};

export const DEFAULT_ASSUMPTIONS: CostAssumptions = {
  supplier_unit_price: 0,
  currency: "TND",
  exchange_rate: 1,
  freight_unit_tnd: 0,
  insurance_pct: 0,
  other_fees_unit_tnd: 0,
  vat_recoverable: true,
  target_margin_pct: 35,
  export_currency: "EUR",
  export_rate: 3.4,
};

export type TradeRates = {
  customs_duty_pct: number;
  consumption_tax_pct: number;
  /** Product VAT rate (store rate when the product has none). */
  vat_rate_pct: number;
};

export type CostBreakdown = {
  purchase_tnd: number;
  freight_tnd: number;
  insurance_tnd: number;
  /** Customs value (CIF) — import only, 0 otherwise. */
  cif_tnd: number;
  customs_duty_tnd: number;
  consumption_tax_tnd: number;
  /** VAT paid at customs (import only). */
  import_vat_tnd: number;
  other_fees_tnd: number;
  /** Unit landed cost excluding recoverable VAT. */
  unit_cost_tnd: number;
  /** Everything above the purchase price. */
  charges_tnd: number;
  charges_pct: number;
  /** VAT applied on the sale (0 for export). */
  sale_vat_pct: number;
  /** Suggested selling price for the target margin; null when the margin is ≥ 100 %. */
  suggested_price_ht: number | null;
  suggested_price_ttc: number | null;
  /** Suggested export price in the export currency (export only). */
  suggested_price_export: number | null;
};

const pos = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/** Normalizes stored or typed assumptions (bad numbers become 0, missing ones take the default). */
export function normalizeAssumptions(raw: unknown): CostAssumptions {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof CostAssumptions, unknown>
  >;
  const currency = ["TND", "CNY", "USD", "EUR"].includes(String(r.currency))
    ? (String(r.currency) as CostAssumptions["currency"])
    : DEFAULT_ASSUMPTIONS.currency;
  const exportCurrency = ["TND", "EUR", "USD"].includes(String(r.export_currency))
    ? (String(r.export_currency) as CostAssumptions["export_currency"])
    : DEFAULT_ASSUMPTIONS.export_currency;
  const margin =
    r.target_margin_pct == null ? DEFAULT_ASSUMPTIONS.target_margin_pct : pos(r.target_margin_pct);
  return {
    supplier_unit_price: pos(r.supplier_unit_price),
    currency,
    exchange_rate: currency === "TND" ? 1 : pos(r.exchange_rate) || 1,
    freight_unit_tnd: pos(r.freight_unit_tnd),
    insurance_pct: Math.min(100, pos(r.insurance_pct)),
    other_fees_unit_tnd: pos(r.other_fees_unit_tnd),
    vat_recoverable: r.vat_recoverable == null ? true : Boolean(r.vat_recoverable),
    target_margin_pct: Math.min(99.9, margin),
    export_currency: exportCurrency,
    export_rate:
      exportCurrency === "TND" ? 1 : pos(r.export_rate) || DEFAULT_ASSUMPTIONS.export_rate,
  };
}

/**
 * Unit cost price of an article according to its trade regime (TND, millimes).
 *
 * - LOCAL:  purchase + transport + fees (purchase VAT is deductible).
 * - IMPORT: CIF = purchase × rate + freight + insurance; customs duty = CIF × DD;
 *           consumption tax = (CIF + DD) × DC; import VAT = (CIF + DD + DC) × VAT, added to the cost
 *           only when it is not recoverable; then transit / port / bank fees.
 * - EXPORT: purchase + transport + insurance + export fees; the sale is VAT-exempt (0 %).
 *
 * Suggested price HT = cost / (1 − margin); TTC = HT × (1 + sale VAT).
 */
export function computeTradeCost(
  type: TradeType,
  assumptions: CostAssumptions,
  rates: TradeRates,
): CostBreakdown {
  const a = normalizeAssumptions(assumptions);
  const purchase = roundTnd(a.supplier_unit_price * a.exchange_rate);
  const freight = roundTnd(a.freight_unit_tnd);
  const insurance = type === "LOCAL" ? 0 : roundTnd((purchase * a.insurance_pct) / 100);
  const fees = roundTnd(a.other_fees_unit_tnd);
  const vatPct = pos(rates.vat_rate_pct);

  let cif = 0;
  let duty = 0;
  let dc = 0;
  let importVat = 0;
  let unitCost: number;

  if (type === "IMPORT") {
    cif = roundTnd(purchase + freight + insurance);
    duty = roundTnd((cif * pos(rates.customs_duty_pct)) / 100);
    dc = roundTnd(((cif + duty) * pos(rates.consumption_tax_pct)) / 100);
    importVat = roundTnd(((cif + duty + dc) * vatPct) / 100);
    unitCost = roundTnd(cif + duty + dc + fees + (a.vat_recoverable ? 0 : importVat));
  } else {
    unitCost = roundTnd(purchase + freight + insurance + fees);
  }

  const saleVat = type === "EXPORT" ? 0 : vatPct;
  const m = a.target_margin_pct / 100;
  const ht = m < 1 && unitCost > 0 ? roundTnd(unitCost / (1 - m)) : null;
  const ttc = ht == null ? null : roundTnd(ht * (1 + saleVat / 100));
  const exportPrice =
    type === "EXPORT" && ht != null && a.export_rate > 0
      ? Math.round((ht / a.export_rate) * 100) / 100
      : null;
  const charges = roundTnd(unitCost - purchase);

  return {
    purchase_tnd: purchase,
    freight_tnd: freight,
    insurance_tnd: insurance,
    cif_tnd: cif,
    customs_duty_tnd: duty,
    consumption_tax_tnd: dc,
    import_vat_tnd: importVat,
    other_fees_tnd: fees,
    unit_cost_tnd: unitCost,
    charges_tnd: charges,
    charges_pct: purchase > 0 ? Math.round((charges / purchase) * 1000) / 10 : 0,
    sale_vat_pct: saleVat,
    suggested_price_ht: ht,
    suggested_price_ttc: ttc,
    suggested_price_export: exportPrice,
  };
}

/** Margin on the selling price excluding VAT, %, for a price including VAT; null without a price. */
export function marginFromPrice(
  priceTtc: number,
  salesVatPct: number,
  unitCost: number,
): number | null {
  const ttc = pos(priceTtc);
  if (!ttc) return null;
  const ht = ttc / (1 + pos(salesVatPct) / 100);
  return Math.round(((ht - pos(unitCost)) / ht) * 1000) / 10;
}

export type CustomsLineInput = Omit<LandedCostLineInput, "manual_expense_tnd">;

export type CustomsProfile = {
  customs_duty_pct: number;
  consumption_tax_pct: number;
  hs_code?: string | null;
};

export type CustomsLineEstimate = {
  purchase_order_item_id: string;
  product_id: string;
  sku: string;
  product_name: string;
  hs_code: string | null;
  value_tnd: number;
  cif_tnd: number;
  customs_duty_pct: number;
  customs_duty_tnd: number;
  consumption_tax_tnd: number;
  /** No trade profile (or no rate) on this product: counted at 0 %. */
  missing_rate: boolean;
};

export type CustomsEstimate = {
  lines: CustomsLineEstimate[];
  cif_total_tnd: number;
  customs_duty_total_tnd: number;
  consumption_tax_total_tnd: number;
  total_tnd: number;
  missing_count: number;
};

/**
 * Estimates the customs of an import shipment from each product's rates.
 * Freight and insurance already entered on the shipment are spread on the lines by value to get
 * each line's customs value (CIF), exactly to the millime.
 */
export function estimateShipmentCustoms(
  lines: CustomsLineInput[],
  profiles: Map<string, CustomsProfile>,
  freightAndInsuranceTnd: number,
): CustomsEstimate {
  const allocated = calculateLandedCost(lines, pos(freightAndInsuranceTnd), "value");
  const out: CustomsLineEstimate[] = allocated.map((l) => {
    const p = profiles.get(l.product_id);
    const ddPct = pos(p?.customs_duty_pct);
    const dcPct = pos(p?.consumption_tax_pct);
    const cif = l.total_landed_tnd;
    const duty = roundTnd((cif * ddPct) / 100);
    const dc = roundTnd(((cif + duty) * dcPct) / 100);
    return {
      purchase_order_item_id: l.purchase_order_item_id,
      product_id: l.product_id,
      sku: l.sku,
      product_name: l.product_name,
      hs_code: p?.hs_code ?? null,
      value_tnd: l.base_purchase_tnd,
      cif_tnd: cif,
      customs_duty_pct: ddPct,
      customs_duty_tnd: duty,
      consumption_tax_tnd: dc,
      missing_rate: !p || (ddPct === 0 && dcPct === 0),
    };
  });
  const sum = (f: (l: CustomsLineEstimate) => number) =>
    roundTnd(out.reduce((s, l) => s + f(l), 0));
  const duty = sum((l) => l.customs_duty_tnd);
  const dc = sum((l) => l.consumption_tax_tnd);
  return {
    lines: out,
    cif_total_tnd: sum((l) => l.cif_tnd),
    customs_duty_total_tnd: duty,
    consumption_tax_total_tnd: dc,
    total_tnd: roundTnd(duty + dc),
    missing_count: out.filter((l) => l.missing_rate).length,
  };
}
