import { describe, expect, it } from "vitest";
import { computePnlReport, evaluateWorkflowConditions } from "./finance-bi";

describe("Lot 6 — Finance P&L & Visual Automation Engine", () => {
  it("computes exact Tunisian P&L (Gross Profit, Net Profit, VAT 19%, Timbre Fiscal)", () => {
    const pnl = computePnlReport({
      grossSalesTnd: 1190,
      discountsTnd: 0,
      returnsAndLossesTnd: 0,
      deliveryIncomeTnd: 0,
      cogsTnd: 590,
      operatingExpensesTnd: 200,
      vatRatePct: 19,
      vatIncludedInPrices: true,
      stampDutyTnd: 1,
      deliveredOrdersCount: 12,
    });
    expect(pnl.netSalesTnd).toBe(1190);
    expect(pnl.revenueExVatTnd).toBe(1000);
    expect(pnl.estimatedVatTnd).toBe(190);
    expect(pnl.grossProfitTnd).toBe(600);
    expect(pnl.estimatedNetProfitTnd).toBe(400);
    expect(pnl.stampDutyTotalTnd).toBe(12);
  });

  it("evaluates workflow trigger conditions accurately", () => {
    expect(
      evaluateWorkflowConditions(
        [
          { field: "subtotal_tnd", op: "gte", value: 50 },
          { field: "city", op: "contains", value: "tunis" },
        ],
        { subtotal_tnd: 120, city: "Grand Tunis" },
      ),
    ).toBe(true);

    expect(
      evaluateWorkflowConditions([{ field: "available", op: "lte", value: 5 }], { available: 12 }),
    ).toBe(false);
  });
});
