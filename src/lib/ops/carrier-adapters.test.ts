import { describe, expect, it } from "vitest";
import {
  buildCarrierTrackingUrl,
  generateSandboxBarcode,
  mapShipmentStatusToOrderTarget,
  nextSandboxShipmentStatus,
  normalizeCarrierStatus,
} from "./carrier-adapters";

describe("Tunisian carrier API adapters helpers", () => {
  it("normalizes French, Arabic, and English carrier statuses accurately", () => {
    expect(normalizeCarrierStatus("En attente d'enlèvement")).toBe("created");
    expect(normalizeCarrierStatus("Ramassé par le livreur")).toBe("picked_up");
    expect(normalizeCarrierStatus("Au dépôt régional Sousse")).toBe("in_transit");
    expect(normalizeCarrierStatus("En cours de livraison")).toBe("out_for_delivery");
    expect(normalizeCarrierStatus("Livré au client")).toBe("delivered");
    expect(normalizeCarrierStatus("تم التوصيل")).toBe("delivered");
    expect(normalizeCarrierStatus("Client injoignable - Échec")).toBe("failed_delivery");
    expect(normalizeCarrierStatus("Retour expéditeur")).toBe("returned_to_origin");
  });

  it("advances sandbox tracking statuses along the delivery lifecycle", () => {
    expect(nextSandboxShipmentStatus("created")).toBe("picked_up");
    expect(nextSandboxShipmentStatus("picked_up")).toBe("in_transit");
    expect(nextSandboxShipmentStatus("in_transit")).toBe("out_for_delivery");
    expect(nextSandboxShipmentStatus("out_for_delivery")).toBe("delivered");
    expect(nextSandboxShipmentStatus("delivered")).toBe("delivered");
  });

  it("builds official carrier tracking URLs and order status targets", () => {
    expect(
      buildCarrierTrackingUrl({
        providerCode: "first_delivery",
        trackingNumber: "FD-123456789",
      }),
    ).toBe("https://www.firstdeliverygroup.com/tracking?code=FD-123456789");

    expect(mapShipmentStatusToOrderTarget("in_transit")).toBe("shipped");
    expect(mapShipmentStatusToOrderTarget("delivered")).toBe("delivered");
    expect(mapShipmentStatusToOrderTarget("created")).toBeNull();
    expect(mapShipmentStatusToOrderTarget("returned_to_origin")).toBe("return_in_progress");
    expect(mapShipmentStatusToOrderTarget("failed_delivery")).toBeNull();
    expect(generateSandboxBarcode("first_delivery")).toMatch(/^FD-\d{9}$/);
  });
});
