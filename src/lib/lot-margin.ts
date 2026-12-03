export type LotAllocation = {
  batch_id: string | null;
  quantity: number;
  unit_cost_tnd: number;
  order_items: { quantity: number; line_total: number } | null;
  stock_batches: { batch_code: string; origin_type: string } | null;
};

export type LotMargin = {
  batch: string;
  origin: string;
  quantity: number;
  revenueTnd: number;
  costTnd: number;
  marginTnd: number;
};

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Realised margin per stock batch: each allocation takes its share of the sold line. */
export function lotMargins(rows: LotAllocation[]): LotMargin[] {
  const map = new Map<string, LotMargin>();
  for (const r of rows) {
    if (!r.batch_id || !r.stock_batches || !r.order_items?.quantity) continue;
    const m = map.get(r.batch_id) ?? {
      batch: r.stock_batches.batch_code,
      origin: r.stock_batches.origin_type,
      quantity: 0,
      revenueTnd: 0,
      costTnd: 0,
      marginTnd: 0,
    };
    m.quantity += r.quantity;
    m.revenueTnd = round(
      m.revenueTnd + (Number(r.order_items.line_total) * r.quantity) / r.order_items.quantity,
    );
    m.costTnd = round(m.costTnd + Number(r.unit_cost_tnd) * r.quantity);
    m.marginTnd = round(m.revenueTnd - m.costTnd);
    map.set(r.batch_id, m);
  }
  return [...map.values()].sort((a, b) => b.revenueTnd - a.revenueTnd);
}
