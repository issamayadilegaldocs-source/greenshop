export type MarginLine = {
  quantity: number;
  line_total: number;
  unit_cost: number;
  delivered: boolean;
  /** Costs of the lot units drawn for this line. */
  lots: { quantity: number; unit_cost_tnd: number }[];
};

const round = (n: number) => Math.round(n * 1000) / 1000;
const pct = (part: number, all: number) => (all ? Math.round((part / all) * 100) : 0);

/**
 * Estimated margin uses the cost frozen on each line; realised margin uses lot costs on delivered
 * lines entirely covered by lots. Lines without the needed cost are left out and counted.
 */
export function marginSummary(lines: MarginLine[]) {
  const priced = lines.filter((l) => Number(l.unit_cost) > 0);
  const delivered = lines.filter((l) => l.delivered);
  const covered = delivered.filter((l) => l.lots.reduce((s, a) => s + a.quantity, 0) >= l.quantity);
  return {
    estimatedTnd: round(
      priced.reduce((s, l) => s + Number(l.line_total) - Number(l.unit_cost) * l.quantity, 0),
    ),
    estimatedCompletenessPct: pct(priced.length, lines.length),
    realisedTnd: round(
      covered.reduce(
        (s, l) =>
          s +
          Number(l.line_total) -
          l.lots.reduce((c, a) => c + Number(a.unit_cost_tnd) * a.quantity, 0),
        0,
      ),
    ),
    realisedCompletenessPct: pct(covered.length, delivered.length),
  };
}
