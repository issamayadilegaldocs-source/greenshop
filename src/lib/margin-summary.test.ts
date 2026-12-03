import { describe, expect, it } from "vitest";
import { marginSummary } from "./margin-summary";

describe("marginSummary", () => {
  it("leaves out lines without cost or lots and says how complete each figure is", () => {
    const line = (unit_cost: number, delivered: boolean, lotQty: number) => ({
      quantity: 2,
      line_total: 100,
      unit_cost,
      delivered,
      lots: lotQty ? [{ quantity: lotQty, unit_cost_tnd: 20 }] : [],
    });
    expect(marginSummary([line(30, true, 2), line(0, true, 1), line(30, false, 0)])).toEqual({
      estimatedTnd: 80,
      estimatedCompletenessPct: 67,
      realisedTnd: 60,
      realisedCompletenessPct: 50,
    });
  });
});
