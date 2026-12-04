import { expect, it } from "vitest";
import { classifyCustomerSegments } from "@/lib/ops/delivery-crm";
import { customerMetrics, DEFAULT_SEGMENT_RULES, resolveCustomerKey } from "./segments";

const day = 86_400_000;
const now = Date.parse("2026-12-04T00:00:00Z");
const order = (status: string, total: number, daysAgo = 1) => ({
  status,
  total,
  created_at: new Date(now - daysAgo * day).toISOString(),
});

it("counts delivered orders only and applies the configured rules", () => {
  const m = customerMetrics([order("pending", 900), order("delivered", 100)], now);
  expect([m.validOrders, m.totalSpentTnd]).toEqual([1, 100]);
  expect(classifyCustomerSegments(m)).toEqual(["new", "active"]);
  expect(classifyCustomerSegments(m, { ...DEFAULT_SEGMENT_RULES, vipOrders: 1 })).toContain("vip");
  const old = customerMetrics([order("delivered", 10, 90)], now);
  expect(classifyCustomerSegments(old)).toEqual(["inactive"]);
  expect(classifyCustomerSegments(old, { ...DEFAULT_SEGMENT_RULES, inactiveDays: 20 })).toEqual([
    "inactive",
  ]);
});

it("follows merged customer records", () => {
  const merges = [
    { id: "1", source_key: "a", target_key: "b" },
    { id: "2", source_key: "b", target_key: "c" },
  ];
  expect([resolveCustomerKey("a", merges), resolveCustomerKey("z", merges)]).toEqual(["c", "z"]);
});
