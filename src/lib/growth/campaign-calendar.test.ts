import { expect, it } from "vitest";
import { conflicts, upcoming, type CalendarEvent } from "./campaign-calendar";

const ev = (
  id: string,
  kind: CalendarEvent["kind"],
  start: number,
  end: number,
  scope = ["all"],
): CalendarEvent => ({ id, kind, label: id, start, end, scope });

it("flags overlapping price rules on the same products only", () => {
  const events = [
    ev("shoes", "promo", 0, 100, ["c:shoes"]),
    ev("bags", "promo", 0, 100, ["c:bags"]),
    ev("flash", "flash", 50, 60),
    ev("free-ship", "delivery", 0, 100),
    ev("banner", "block", 0, 100),
    ev("old", "flash", -20, -10),
  ];
  expect(conflicts(events, 0).map(([a, b]) => `${a.id}+${b.id}`)).toEqual([
    "shoes+flash",
    "bags+flash",
  ]);
  expect(upcoming(events, 0).map((e) => e.id)).not.toContain("old");
});
