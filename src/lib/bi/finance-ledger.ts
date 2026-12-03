import { computePnlReport, type PnlReport } from "@/lib/bi/finance-bi";
import { roundTnd } from "@/lib/erp/landed-cost";

export type LedgerEntryLike = {
  entry_type: string;
  amount: number | string;
};

export type LedgerPnlSummary = {
  revenue: number;
  grossSalesDisplay: number;
  cogs: number;
  netCogs: number;
  discount: number;
  delivery: number;
  cash: number;
  netCash: number;
  refund: number;
  returnRevenueReversal: number;
  returnCogsReversal: number;
  losses: number;
  opex: number;
  pnl: PnlReport;
};

/**
 * Aggregates raw `finance_entries` rows into a consistent P&L summary.
 * - `revenue` in DB is already net of promo discounts (`line_total - discount_amount`),
 *   so display gross sales is `revenue + discount` (preventing double-subtraction in `computePnlReport`).
 * - Return reversals (`return_revenue_reversal`, `return_cogs_reversal`) reduce net sales and net COGS.
 * - Physical write-offs (`return_loss`, `damage_loss`) add to cost/losses without double-counting `refund`.
 */
export function aggregateFinanceEntriesToPnl(params: {
  entries: LedgerEntryLike[];
  operatingExpensesTnd: number;
  vatRatePct: number;
  vatIncludedInPrices: boolean;
  stampDutyTnd: number;
  deliveredOrdersCount: number;
}): LedgerPnlSummary {
  const map = new Map<string, number>();
  for (const e of params.entries) {
    map.set(e.entry_type, (map.get(e.entry_type) ?? 0) + Number(e.amount || 0));
  }

  const revenue = roundTnd(map.get("revenue") ?? 0);
  const cogs = roundTnd(map.get("cogs") ?? 0);
  const discount = roundTnd(map.get("discount") ?? 0);
  const delivery = roundTnd(map.get("delivery_income") ?? 0);
  const cash = roundTnd(map.get("cash_collected") ?? 0);
  // Card refunds count as refunds but never leave the cash drawer.
  const cashRefund = map.get("refund") ?? 0;
  const refund = roundTnd(cashRefund + (map.get("card_refund") ?? 0));
  const returnRevenueReversal = roundTnd(map.get("return_revenue_reversal") ?? 0);
  const returnCogsReversal = roundTnd(map.get("return_cogs_reversal") ?? 0);
  const losses = roundTnd((map.get("return_loss") ?? 0) + (map.get("damage_loss") ?? 0));

  const grossSalesDisplay = roundTnd(revenue + discount);
  const netCogs = roundTnd(Math.max(0, cogs - returnCogsReversal) + losses);
  const netCash = roundTnd(Math.max(0, cash - cashRefund));
  const opex = roundTnd(params.operatingExpensesTnd);

  const pnl = computePnlReport({
    grossSalesTnd: grossSalesDisplay,
    discountsTnd: discount,
    returnsAndLossesTnd: returnRevenueReversal,
    deliveryIncomeTnd: delivery,
    cogsTnd: netCogs,
    operatingExpensesTnd: opex,
    vatRatePct: params.vatRatePct,
    vatIncludedInPrices: params.vatIncludedInPrices,
    stampDutyTnd: params.stampDutyTnd,
    deliveredOrdersCount: params.deliveredOrdersCount,
  });

  return {
    revenue,
    grossSalesDisplay,
    cogs,
    netCogs,
    discount,
    delivery,
    cash,
    netCash,
    refund,
    returnRevenueReversal,
    returnCogsReversal,
    losses,
    opex,
    pnl,
  };
}
