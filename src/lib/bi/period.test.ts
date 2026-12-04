import { expect, it } from "vitest";
import { changePct, periodRange, previousPeriod } from "./period";

const now = new Date(2026, 11, 4, 15, 0);

it("builds periods and the one before", () => {
  const custom = periodRange("custom", "2026-11-01", "2026-11-10", now);
  expect(custom.to).toBe(new Date(2026, 10, 11).toISOString());
  const before = previousPeriod(custom, now)!;
  expect(before.to).toBe(custom.from);
  expect(Date.parse(custom.from!) - Date.parse(before.from!)).toBe(
    Date.parse(custom.to!) - Date.parse(custom.from!),
  );
  expect(periodRange("month", "", "", now).from).toBe(new Date(2026, 11, 1).toISOString());
  expect(previousPeriod(periodRange("all", "", "", now), now)).toBeNull();
  expect([changePct(150, 100), changePct(5, 0)]).toEqual([50, null]);
});
