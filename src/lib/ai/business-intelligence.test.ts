import { describe, expect, it } from "vitest";
import { analyzeProductPricing, computeDemandForecast } from "./business-intelligence";

describe("Lot 5 — AI Pricing Assistant & Demand Forecasting", () => {
  it("flags low margin products and suggests target-margin TND price", () => {
    const rec = analyzeProductPricing({
      productId: "p-1",
      sku: "SKU-1",
      name: "Produit A",
      sellingPriceTnd: 100,
      costTnd: 75, // 25% margin < 40% target -> 75 / 0.6 = 125 DT
      sold30d: 8,
      availableStock: 10,
      targetMarginPct: 40,
    });
    expect(rec.marginPct).toBe(25);
    expect(rec.status).toBe("low_margin");
    expect(rec.suggestedPriceTnd).toBe(125);
  });

  it("flags high-margin slow-moving stock for tactical 10% markdown", () => {
    const rec = analyzeProductPricing({
      productId: "p-2",
      sku: "SKU-2",
      name: "Produit B",
      sellingPriceTnd: 200,
      costTnd: 60, // 70% margin, 0 sales, 25 stock
      sold30d: 0,
      availableStock: 25,
    });
    expect(rec.status).toBe("overpriced_slow");
    expect(rec.suggestedPriceTnd).toBe(180);
  });

  it("computes demand forecast and identifies stockout risk vs dead stock", () => {
    const crit = computeDemandForecast({
      productId: "p-1",
      sku: "SKU-1",
      name: "Best Seller",
      sold30d: 30, // 1/day
      available: 12, // 12 days cover < 25d lead time
      leadTimeDays: 25,
    });
    expect(crit.risk).toBe("critical");
    expect(crit.confidence).toBe("high");
    expect(crit.forecastNext30d).toBe(33);

    const dead = computeDemandForecast({
      productId: "p-2",
      sku: "SKU-2",
      name: "Dormant",
      sold30d: 0,
      available: 20,
      leadTimeDays: 25,
    });
    expect(dead.risk).toBe("dead_stock");
  });
});
