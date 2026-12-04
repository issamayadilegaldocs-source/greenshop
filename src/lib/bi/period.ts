export type PeriodPreset = "today" | "7" | "30" | "90" | "365" | "month" | "custom" | "all";

/** Start included, end excluded; null means unbounded. */
export type Period = { from: string | null; to: string | null };

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function periodRange(
  preset: PeriodPreset,
  customFrom: string,
  customTo: string,
  now = new Date(),
): Period {
  if (preset === "all") return { from: null, to: null };
  if (preset === "custom") {
    const from = customFrom ? new Date(`${customFrom}T00:00:00`) : null;
    const end = customTo ? new Date(`${customTo}T00:00:00`) : null;
    if (end) end.setDate(end.getDate() + 1);
    return { from: from?.toISOString() ?? null, to: end?.toISOString() ?? null };
  }
  if (preset === "today") return { from: midnight(now).toISOString(), to: null };
  if (preset === "month") {
    return { from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), to: null };
  }
  return { from: new Date(now.getTime() - Number(preset) * DAY).toISOString(), to: null };
}

/** The window of the same length that ends where this one starts. */
export function previousPeriod(p: Period, now = new Date()): Period | null {
  if (!p.from) return null;
  const from = Date.parse(p.from);
  const length = (p.to ? Date.parse(p.to) : now.getTime()) - from;
  if (length <= 0) return null;
  return { from: new Date(from - length).toISOString(), to: p.from };
}

/** Change in percent; null when there is nothing to compare with. */
export function changePct(current: number, previous: number): number | null {
  return previous === 0
    ? null
    : Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
