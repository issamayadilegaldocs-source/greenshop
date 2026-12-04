export type SimVariant = { sku: string; price: number; cost: number };

/**
 * What a percentage off would leave on each variant with a known cost. The floor is the cost plus the
 * minimum margin, as in the price governance rule.
 */
export function simulateDiscount(variants: SimVariant[], pct: number, floorPct: number) {
  const rows = variants
    .filter((v) => v.cost > 0 && v.price > 0)
    .map((v) => {
      const sale = Math.round(v.price * (1 - pct / 100) * 1000) / 1000;
      return { ...v, sale, margin: sale - v.cost, floor: v.cost * (1 + floorPct / 100) };
    });
  const average = (of: (r: (typeof rows)[number]) => number) =>
    rows.length ? rows.reduce((s, r) => s + of(r), 0) / rows.length : 0;
  return {
    counted: rows.length,
    unknownCost: variants.length - rows.length,
    marginBefore: average((r) => ((r.price - r.cost) / r.price) * 100),
    marginAfter: average((r) => (r.sale > 0 ? (r.margin / r.sale) * 100 : -100)),
    belowFloor: rows.filter((r) => r.sale < r.floor).sort((a, b) => a.margin - b.margin),
    atLoss: rows.filter((r) => r.margin < 0).length,
  };
}
