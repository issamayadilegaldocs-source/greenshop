import { describe, expect, it } from "vitest";
import { lotMargins } from "./lot-margin";

describe("lotMargins", () => {
  it("shares a sold line between its batches and ignores unallocated rows", () => {
    const line = { quantity: 4, line_total: 100 };
    const row = (batch_id: string | null, quantity: number, unit_cost_tnd: number) => ({
      batch_id,
      quantity,
      unit_cost_tnd,
      order_items: line,
      stock_batches: batch_id ? { batch_code: batch_id, origin_type: "LOCAL" } : null,
    });
    expect(lotMargins([row("A", 3, 10), row("B", 1, 30), row(null, 2, 1)])).toEqual([
      { batch: "A", origin: "LOCAL", quantity: 3, revenueTnd: 75, costTnd: 30, marginTnd: 45 },
      { batch: "B", origin: "LOCAL", quantity: 1, revenueTnd: 25, costTnd: 30, marginTnd: -5 },
    ]);
  });
});
