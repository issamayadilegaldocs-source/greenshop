import { expect, it } from "vitest";
import { aggregateFinanceEntriesToPnl } from "./finance-ledger";

it("keeps card money out of net cash", () => {
  const r = aggregateFinanceEntriesToPnl({
    entries: [
      { entry_type: "cash_collected", amount: 100 },
      { entry_type: "card_collected", amount: 80 },
      { entry_type: "refund", amount: 10 },
      { entry_type: "card_refund", amount: 30 },
    ],
    operatingExpensesTnd: 0,
    vatRatePct: 19,
    vatIncludedInPrices: true,
    stampDutyTnd: 0,
    deliveredOrdersCount: 1,
  });
  expect([r.cash, r.netCash, r.refund]).toEqual([100, 90, 40]);
});
