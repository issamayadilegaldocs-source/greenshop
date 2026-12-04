import { expect, it } from "vitest";
import { simulateDiscount } from "./discount-simulation";

it("flags what falls under the floor and ignores unknown costs", () => {
  const r = simulateDiscount(
    [
      { sku: "ok", price: 100, cost: 40 },
      { sku: "thin", price: 100, cost: 75 },
      { sku: "loss", price: 100, cost: 90 },
      { sku: "nocost", price: 100, cost: 0 },
    ],
    20,
    10,
  );
  expect(r.belowFloor.map((v) => v.sku)).toEqual(["loss", "thin"]);
  expect([r.counted, r.unknownCost, r.atLoss]).toEqual([3, 1, 1]);
  expect(r.marginBefore).toBeCloseTo(31.67, 1);
});
