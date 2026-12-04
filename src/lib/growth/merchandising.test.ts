import { expect, it } from "vitest";
import { availableFirst, rankIds } from "./merchandising";

it("pins first, drops excluded products and demotes unavailable ones", () => {
  const rules = [
    { product_id: "p", action: "pin" },
    { product_id: "b", action: "exclude" },
  ];
  expect(rankIds(["a", "b", "p"], rules, true)).toEqual(["p", "a"]);
  expect(rankIds(["a", "b"], rules, false)).toEqual(["a"]);
  expect(availableFirst([{ in_stock: false }, { in_stock: true }])[0]!.in_stock).toBe(true);
});
