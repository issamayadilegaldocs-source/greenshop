import { describe, expect, it } from "vitest";
import { abandonmentRatePct } from "./abandonment";

const now = Date.parse("2026-12-10T00:00:00Z");
const cart = (phone: string | null, updated = "2026-12-01T00:00:00Z") => ({
  created_at: "2026-12-01T00:00:00Z",
  updated_at: updated,
  status: "abandoned",
  user_id: null,
  customer_phone: phone,
  customer_email: null,
});

describe("abandonmentRatePct", () => {
  it("counts a cart as converted only when the same shopper orders afterwards", () => {
    const orders = [
      { created_at: "2026-12-02T00:00:00Z", user_id: null, phone: "+216 20 111 111", email: null },
      { created_at: "2026-11-01T00:00:00Z", user_id: null, phone: "20222222", email: null },
    ];
    // Anonymous and still-fresh carts are ignored.
    const carts = [
      cart("20111111"),
      cart("20222222"),
      cart(null),
      cart("20333333", "2026-12-09T12:00:00Z"),
    ];
    expect(abandonmentRatePct(carts, orders, now)).toBe(50);
  });
  it("says nothing without identifiable carts", () => {
    expect(abandonmentRatePct([cart(null)], [], now)).toBeNull();
  });
});
