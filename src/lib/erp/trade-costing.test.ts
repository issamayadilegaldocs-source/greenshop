import { describe, expect, it } from "vitest";
import {
  computeTradeCost,
  DEFAULT_ASSUMPTIONS,
  estimateShipmentCustoms,
  marginFromPrice,
  normalizeAssumptions,
  type CostAssumptions,
} from "./trade-costing";

const base: CostAssumptions = {
  ...DEFAULT_ASSUMPTIONS,
  supplier_unit_price: 10,
  currency: "USD",
  exchange_rate: 3.1,
  freight_unit_tnd: 2,
  insurance_pct: 1,
  other_fees_unit_tnd: 1.5,
  target_margin_pct: 40,
};
const rates = { customs_duty_pct: 20, consumption_tax_pct: 10, vat_rate_pct: 19 };

describe("computeTradeCost", () => {
  it("IMPORT: CIF, customs duty, consumption tax, recoverable VAT kept out of the cost", () => {
    const r = computeTradeCost("IMPORT", base, rates);
    expect(r.purchase_tnd).toBe(31);
    expect(r.insurance_tnd).toBe(0.31);
    expect(r.cif_tnd).toBe(33.31); // 31 + 2 + 0.31
    expect(r.customs_duty_tnd).toBe(6.662); // 20 % of CIF
    expect(r.consumption_tax_tnd).toBe(3.997); // 10 % of (CIF + DD) = 3.9972
    expect(r.import_vat_tnd).toBe(8.354); // 19 % of (CIF + DD + DC) = 43.969
    expect(r.unit_cost_tnd).toBe(45.469); // 33.31 + 6.662 + 3.997 + 1.5
    expect(r.charges_tnd).toBe(14.469);
    expect(r.sale_vat_pct).toBe(19);
    expect(r.suggested_price_ht).toBe(75.782); // 45.469 / 0.6
    expect(r.suggested_price_ttc).toBe(90.181);
    expect(r.suggested_price_export).toBeNull();
  });

  it("IMPORT: non-recoverable import VAT is added to the cost", () => {
    const r = computeTradeCost("IMPORT", { ...base, vat_recoverable: false }, rates);
    expect(r.unit_cost_tnd).toBe(45.469 + r.import_vat_tnd);
  });

  it("LOCAL: purchase + transport + fees, no customs, no insurance", () => {
    const r = computeTradeCost("LOCAL", { ...base, currency: "TND", exchange_rate: 7 }, rates);
    expect(r.purchase_tnd).toBe(10); // TND ignores the typed rate
    expect(r.customs_duty_tnd).toBe(0);
    expect(r.insurance_tnd).toBe(0);
    expect(r.unit_cost_tnd).toBe(13.5);
    expect(r.sale_vat_pct).toBe(19);
  });

  it("EXPORT: VAT 0 % on the sale and a price in the export currency", () => {
    const r = computeTradeCost(
      "EXPORT",
      { ...base, currency: "TND", export_currency: "EUR", export_rate: 3.4 },
      rates,
    );
    expect(r.customs_duty_tnd).toBe(0);
    expect(r.unit_cost_tnd).toBe(13.6); // 10 + 2 + 0.1 + 1.5
    expect(r.sale_vat_pct).toBe(0);
    expect(r.suggested_price_ht).toBe(22.667);
    expect(r.suggested_price_ttc).toBe(22.667);
    expect(r.suggested_price_export).toBe(6.67);
  });

  it("no suggested price without a cost", () => {
    const r = computeTradeCost("LOCAL", DEFAULT_ASSUMPTIONS, rates);
    expect(r.unit_cost_tnd).toBe(0);
    expect(r.suggested_price_ht).toBeNull();
  });
});

describe("normalizeAssumptions", () => {
  it("cleans bad input and keeps defaults", () => {
    const a = normalizeAssumptions({
      supplier_unit_price: "-4",
      currency: "XYZ",
      target_margin_pct: 150,
    });
    expect(a.supplier_unit_price).toBe(0);
    expect(a.currency).toBe("TND");
    expect(a.exchange_rate).toBe(1);
    expect(a.target_margin_pct).toBe(99.9);
    expect(a.vat_recoverable).toBe(true);
    expect(normalizeAssumptions(null).target_margin_pct).toBe(35);
  });
});

describe("marginFromPrice", () => {
  it("computes the margin on the price excluding VAT", () => {
    expect(marginFromPrice(119, 19, 60)).toBe(40);
    expect(marginFromPrice(0, 19, 60)).toBeNull();
  });
});

describe("estimateShipmentCustoms", () => {
  const line = (id: string, product: string, qty: number, unit: number) => ({
    purchase_order_item_id: id,
    product_id: product,
    variant_id: `v-${id}`,
    sku: id.toUpperCase(),
    product_name: `Produit ${id}`,
    quantity: qty,
    unit_cost_foreign: unit,
    po_exchange_rate: 2,
    unit_weight_grams: 0,
    unit_volume_cm3: 0,
  });

  it("spreads freight by value, applies each product's rates and flags missing rates", () => {
    const profiles = new Map([
      ["p1", { customs_duty_pct: 20, consumption_tax_pct: 0, hs_code: "851671" }],
      ["p2", { customs_duty_pct: 30, consumption_tax_pct: 10 }],
    ]);
    const est = estimateShipmentCustoms(
      [line("a", "p1", 10, 5), line("b", "p2", 5, 10), line("c", "p3", 1, 100)],
      profiles,
      60,
    );
    // values: a 100, b 100, c 200 → freight 15 / 15 / 30
    expect(est.lines.map((l) => l.cif_tnd)).toEqual([115, 115, 230]);
    expect(est.lines[0]!.customs_duty_tnd).toBe(23);
    expect(est.lines[0]!.hs_code).toBe("851671");
    expect(est.lines[1]!.customs_duty_tnd).toBe(34.5);
    expect(est.lines[1]!.consumption_tax_tnd).toBe(14.95);
    expect(est.lines[2]!.missing_rate).toBe(true);
    expect(est.missing_count).toBe(1);
    expect(est.cif_total_tnd).toBe(460);
    expect(est.total_tnd).toBe(72.45);
  });
});
