import { expect, it } from "vitest";
import { classifyCustomerSegments } from "./ops/delivery-crm";
import { maskRef } from "./access-journal";

it("masks the customer reference and tells active from inactive", () => {
  expect(maskRef("+21620111222")).toBe("+21…222");
  const m = { totalOrders: 1, validOrders: 1, totalSpentTnd: 10, cancelledOrReturned: 0 };
  expect(classifyCustomerSegments({ ...m, daysSinceLastOrder: 40 })).toEqual(["active"]);
  expect(classifyCustomerSegments({ ...m, daysSinceLastOrder: 90 })).toEqual(["inactive"]);
});
