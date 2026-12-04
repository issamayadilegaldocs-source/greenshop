import { describe, expect, it } from "vitest";
import {
  buildCarrierExportCsv,
  classifyCustomerSegments,
  computeCodSettlement,
} from "./delivery-crm";

describe("Lot 3 — Delivery COD Settlement, Carrier CSV & CRM Segmentation", () => {
  it("computes COD carrier commission and net payable in TND millimes", () => {
    const res = computeCodSettlement(150, 7, 1.5);
    expect(res.commissionTnd).toBe(2.25);
    expect(res.netPayableTnd).toBe(140.75);

    const floor = computeCodSettlement(5, 8, 2);
    expect(floor.netPayableTnd).toBe(0);
  });

  it("classifies CRM customer segments accurately", () => {
    expect(
      classifyCustomerSegments({
        totalOrders: 4,
        validOrders: 4,
        totalSpentTnd: 920,
        cancelledOrReturned: 0,
        daysSinceLastOrder: 5,
      }),
    ).toEqual(["vip", "high_value", "returning", "active"]);

    expect(
      classifyCustomerSegments({
        totalOrders: 2,
        validOrders: 1,
        totalSpentTnd: 90,
        cancelledOrReturned: 1,
        daysSinceLastOrder: 75,
      }),
    ).toEqual(["inactive", "frequent_returns"]);
  });

  it("builds UTF-8 BOM CSV compatible with Tunisian carrier portals", () => {
    const csv = buildCarrierExportCsv([
      {
        order_reference: "WS2611-001010",
        customer_name: 'Amira "Ben Ali"',
        customer_phone: "22123456",
        city: "Tunis",
        address: "12 Rue de la Liberté",
        cod_amount_tnd: 62,
        provider_name: "First Delivery",
        tracking_number: "FD-8891",
      },
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("WS2611-001010");
    expect(csv).toContain('""Ben Ali""');
    expect(csv).toContain("62.000");
  });
});
