export type CalendarEvent = {
  id: string;
  kind: "promo" | "flash" | "delivery" | "block";
  label: string;
  start: number;
  /** Infinity when no end date is set. */
  end: number;
  /** Which sales it touches: "all", or product and category keys. */
  scope: string[];
};

export const time = (iso: unknown, fallback: number) => {
  const at = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isNaN(at) ? fallback : at;
};

const sharesScope = (a: string[], b: string[]) =>
  a.includes("all") || b.includes("all") || a.some((x) => b.includes(x));

/** Running or upcoming events, soonest first. */
export const upcoming = (events: CalendarEvent[], now: number) =>
  events.filter((e) => e.end > now).sort((a, b) => a.start - b.start);

/**
 * Pairs that act on the same sales at the same moment. Flash sales are store-wide, so they meet any
 * promotion; delivery campaigns only meet each other; home page blocks never conflict.
 */
export function conflicts(events: CalendarEvent[], now: number): [CalendarEvent, CalendarEvent][] {
  const group = { promo: "price", flash: "price", delivery: "delivery", block: null } as const;
  const live = upcoming(events, now).filter((e) => group[e.kind]);
  return live.flatMap((a, i) =>
    live
      .slice(i + 1)
      .filter(
        (b) =>
          group[a.kind] === group[b.kind] &&
          a.start < b.end &&
          b.start < a.end &&
          sharesScope(a.scope, b.scope),
      )
      .map((b): [CalendarEvent, CalendarEvent] => [a, b]),
  );
}
