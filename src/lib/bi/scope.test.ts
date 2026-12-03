import { describe, expect, it } from "vitest";
import { biScope } from "./scope";

describe("biScope", () => {
  it("keeps everything without filters", () => {
    expect(biScope(null, null).line("a", "1")).toBe(true);
  });
  it("intersects carrier and supplier, and narrows lines to the supplier's", () => {
    const s = biScope(
      [{ order_id: "a" }, { order_id: "b" }],
      [{ order_id: "a", order_item_id: "1" }],
    );
    expect([s.order("a"), s.order("b"), s.line("a", "1"), s.line("a", "2")]).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });
  it("matches nothing when the filter selects no row", () => {
    expect(biScope([], null).order("a")).toBe(false);
  });
});
