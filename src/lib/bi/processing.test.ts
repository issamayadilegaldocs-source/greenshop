import { describe, expect, it } from "vitest";
import { processingKpis } from "./processing";

describe("processingKpis", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 1, h)).toISOString();
  it("counts confirmations even after cancellation and averages time to first shipment", () => {
    const orders = ["a", "b", "c", "d"].map((id, i) => ({
      id,
      status: ["delivered", "cancelled", "pending", "shipped"][i]!,
      created_at: at(0),
    }));
    expect(
      processingKpis(orders, [
        { order_id: "a", to_status: "shipped", created_at: at(10) },
        { order_id: "a", to_status: "shipped", created_at: at(20) },
        { order_id: "b", to_status: "confirmed", created_at: at(1) },
        { order_id: "d", to_status: "shipped", created_at: at(20) },
      ]),
    ).toEqual({ confirmationRatePct: 75, avgProcessingHours: 15 });
  });
  it("treats refused and returned orders as confirmed", () => {
    const orders = ["refused", "return_in_progress", "returned", "unreachable"].map((status) => ({
      id: status,
      status,
      created_at: at(0),
    }));
    expect(processingKpis(orders, []).confirmationRatePct).toBe(75);
  });
  it("reports no duration when nothing shipped", () => {
    expect(processingKpis([], [])).toEqual({ confirmationRatePct: 0, avgProcessingHours: null });
  });
});
