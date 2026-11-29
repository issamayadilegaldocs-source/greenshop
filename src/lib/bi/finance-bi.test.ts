import { describe, expect, it } from "vitest";
import { computePnlReport, evaluateWorkflowConditions } from "./finance-bi";
import { aggregateFinanceEntriesToPnl } from "./finance-ledger";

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

  it("handles discounted orders + return reversals cleanly without double-subtracting discounts", () => {
    // Ledger stores revenue net of discount (e.g., 197.100) and discount separately (21.900).
    // Display grossSalesTnd = revenue + discount = 219.000; discountsTnd = 21.900 -> net before return = 197.100.
    // A full return reversal (return_revenue_reversal = 197.100, return_cogs_reversal = 125.000)
    // leaves only deliveryIncomeTnd (8.000) when delivery wasn't reversed, and 0 net COGS.
    const pnl = computePnlReport({
      grossSalesTnd: 197.1 + 21.9,
      discountsTnd: 21.9,
      returnsAndLossesTnd: 197.1,
      deliveryIncomeTnd: 8,
      cogsTnd: Math.max(0, 125 - 125),
      operatingExpensesTnd: 0,
      vatRatePct: 19,
      vatIncludedInPrices: true,
      stampDutyTnd: 1,
      deliveredOrdersCount: 0,
    });
    expect(pnl.netSalesTnd).toBe(8);
    expect(pnl.cogsTnd).toBe(0);
    expect(pnl.grossProfitTnd).toBe(8);
    expect(pnl.estimatedNetProfitTnd).toBe(8);
    expect(pnl.stampDutyTotalTnd).toBe(0);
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

  it("aggregates finance_entries without double-subtracting discounts and applies return reversals", () => {
    const summary = aggregateFinanceEntriesToPnl({
      entries: [
        { entry_type: "revenue", amount: 180 }, // 200 gross - 20 discount
        { entry_type: "discount", amount: 20 },
        { entry_type: "delivery_income", amount: 8 },
        { entry_type: "cogs", amount: 100 },
        { entry_type: "cash_collected", amount: 188 },
        { entry_type: "return_revenue_reversal", amount: 90 },
        { entry_type: "return_cogs_reversal", amount: 50 },
        { entry_type: "return_loss", amount: 15 },
        { entry_type: "refund", amount: 90 },
      ],
      operatingExpensesTnd: 10,
      vatRatePct: 19,
      vatIncludedInPrices: true,
      stampDutyTnd: 1,
      deliveredOrdersCount: 1,
    });
    expect(summary.grossSalesDisplay).toBe(200);
    // Net sales = 200 (gross) + 8 (delivery) - 20 (discount) - 90 (return_revenue_reversal) = 98 (no refund double-subtraction!)
    expect(summary.pnl.netSalesTnd).toBe(98);
    // Net COGS = (100 - 50) + 15 return_loss = 65
    expect(summary.pnl.cogsTnd).toBe(65);
    expect(summary.pnl.grossProfitTnd).toBe(33);
    expect(summary.pnl.estimatedNetProfitTnd).toBe(23);
    expect(summary.netCash).toBe(98);
  });
});
