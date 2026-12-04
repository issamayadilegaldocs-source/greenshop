import { expect, it } from "vitest";
import { orderFunnel } from "./funnel";

const order = (status: string, ...history: string[]) => ({
  status,
  order_status_history: history.map((to_status) => ({ to_status })),
});

it("counts every step an order reached, even if it went back", () => {
  const f = orderFunnel([
    order("pending"),
    order("cancelled", "confirmed"),
    order("returned", "confirmed", "shipped", "delivered"),
    order("shipped"),
    order("ready_to_ship"),
    order("refused"),
  ]);
  expect(f.map((s) => s.count)).toEqual([6, 5, 3, 1]);
  expect(orderFunnel([])[0]!.pct).toBe(0);
});
