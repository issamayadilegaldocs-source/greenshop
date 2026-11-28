import { roundTnd } from "@/lib/erp/landed-cost";

export type PnlInput = {
  grossSalesTnd: number;
  discountsTnd: number;
  returnsAndLossesTnd: number;
  deliveryIncomeTnd: number;
  cogsTnd: number;
  operatingExpensesTnd: number;
  vatRatePct: number;
  vatIncludedInPrices: boolean;
  stampDutyTnd: number;
  deliveredOrdersCount: number;
};

export type PnlReport = {
  netSalesTnd: number;
  estimatedVatTnd: number;
  revenueExVatTnd: number;
  stampDutyTotalTnd: number;
  cogsTnd: number;
  grossProfitTnd: number;
  grossMarginPct: number;
  operatingExpensesTnd: number;
  estimatedNetProfitTnd: number;
  netMarginPct: number;
};

/**
 * Pure Tunisian P&L statement engine (PRD §14):
 * - Net Sales = Gross Sales + Delivery Income - Discounts - Returns/Losses
 * - Gross Profit = Net Sales - COGS
 * - Estimated Net Profit = Gross Profit - Operating Expenses
 * - VAT is derived from configurable Tunisian rate (never hardcoded).
 */
export function computePnlReport(input: PnlInput): PnlReport {
  const netSalesTnd = roundTnd(
    Math.max(
      0,
      input.grossSalesTnd +
        input.deliveryIncomeTnd -
        input.discountsTnd -
        input.returnsAndLossesTnd,
    ),
  );
  const vatRate = Math.max(0, input.vatRatePct) / 100;
  const revenueExVatTnd = input.vatIncludedInPrices
    ? roundTnd(netSalesTnd / (1 + vatRate))
    : netSalesTnd;
  const estimatedVatTnd = input.vatIncludedInPrices
    ? roundTnd(netSalesTnd - revenueExVatTnd)
    : roundTnd(netSalesTnd * vatRate);

  const stampDutyTotalTnd = roundTnd(
    Math.max(0, input.deliveredOrdersCount) * Math.max(0, input.stampDutyTnd),
  );
  const cogsTnd = roundTnd(Math.max(0, input.cogsTnd));
  const grossProfitTnd = roundTnd(netSalesTnd - cogsTnd);
  const grossMarginPct =
    netSalesTnd > 0 ? Math.round((grossProfitTnd / netSalesTnd) * 1000) / 10 : 0;

  const operatingExpensesTnd = roundTnd(Math.max(0, input.operatingExpensesTnd));
  const estimatedNetProfitTnd = roundTnd(grossProfitTnd - operatingExpensesTnd);
  const netMarginPct =
    netSalesTnd > 0 ? Math.round((estimatedNetProfitTnd / netSalesTnd) * 1000) / 10 : 0;

  return {
    netSalesTnd,
    estimatedVatTnd,
    revenueExVatTnd,
    stampDutyTotalTnd,
    cogsTnd,
    grossProfitTnd,
    grossMarginPct,
    operatingExpensesTnd,
    estimatedNetProfitTnd,
    netMarginPct,
  };
}

export type WorkflowCondition = {
  field: string;
  op: "eq" | "neq" | "gte" | "lte" | "contains";
  value: string | number | boolean;
};

/**
 * Pure condition evaluator for the Visual Automation Engine (PRD §13).
 * Returns true if all conditions match the trigger payload.
 */
export function evaluateWorkflowConditions(
  conditions: WorkflowCondition[],
  payload: Record<string, unknown>,
): boolean {
  for (const cond of conditions) {
    const raw = payload[cond.field];
    if (cond.op === "eq") {
      if (String(raw ?? "") !== String(cond.value)) return false;
    } else if (cond.op === "neq") {
      if (String(raw ?? "") === String(cond.value)) return false;
    } else if (cond.op === "gte") {
      if (Number(raw ?? NaN) < Number(cond.value)) return false;
    } else if (cond.op === "lte") {
      if (Number(raw ?? NaN) > Number(cond.value)) return false;
    } else if (cond.op === "contains") {
      if (
        !String(raw ?? "")
          .toLowerCase()
          .includes(String(cond.value).toLowerCase())
      ) {
        return false;
      }
    }
  }
  return true;
}
