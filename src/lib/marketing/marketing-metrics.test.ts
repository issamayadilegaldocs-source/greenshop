import { describe, expect, it } from "vitest";
import { computeCampaignKpis } from "./marketing-metrics";

describe("Lot 4 — Meta & Marketing Campaign KPIs", () => {
  it("computes ROAS, CTR, CPC, CPM, CAC, and conversion rate accurately", () => {
    const kpi = computeCampaignKpis({
      spendTnd: 200,
      revenueTnd: 1200,
      impressions: 20000,
      clicks: 500,
      conversions: 20,
    });
    expect(kpi.roas).toBe(6);
    expect(kpi.ctrPct).toBe(2.5);
    expect(kpi.cpcTnd).toBe(0.4);
    expect(kpi.cpmTnd).toBe(10);
    expect(kpi.cacTnd).toBe(10);
    expect(kpi.conversionRatePct).toBe(4);
  });

  it("handles zero spend / zero impressions cleanly without NaN or Infinity", () => {
    const zero = computeCampaignKpis({
      spendTnd: 0,
      revenueTnd: 0,
      impressions: 0,
      clicks: 0,
      conversions: 0,
    });
    expect(zero).toEqual({
      roas: 0,
      ctrPct: 0,
      cpcTnd: 0,
      cpmTnd: 0,
      cacTnd: 0,
      conversionRatePct: 0,
    });
  });
});
