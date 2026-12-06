import { describe, expect, it } from "vitest";
import {
  buildAramexShipmentPayload,
  createAramexShipment,
  type AramexConfig,
} from "./aramex-adapter.server";

const mockCfg: AramexConfig = {
  endpointUrl:
    "https://ws.sbx.aramex.net/ShippingAPI.V2/Shipping/Service_1_0.svc/json/CreateShipments",
  username: "sandbox@noura.tn",
  password: "secret",
  accountNumber: "20016",
  accountPin: "331421",
  accountEntity: "TUN",
  countryCode: "TN",
};

describe("F-24: Aramex Tunisia Sandbox Adapter", () => {
  it("builds a valid Aramex JSON payload with TND COD amount", () => {
    const payload = buildAramexShipmentPayload(mockCfg, {
      reference: "WS2612-000010",
      consigneeName: "Amira Ben Ali",
      consigneePhone: "+21620111222",
      consigneeCity: "Tunis",
      consigneeAddress: "12 Rue de Marseille",
      codAmountTnd: 145.5,
      weightKg: 1.2,
      pieces: 1,
    });
    expect(payload.ClientInfo.AccountEntity).toBe("TUN");
    expect(payload.Shipments[0]?.Details.CashOnDeliveryAmount).toEqual({
      CurrencyCode: "TND",
      Value: 145.5,
    });
  });

  it("returns trackingNumber and labelUrl on sandbox 200 success", async () => {
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({
          HasErrors: false,
          Shipments: [
            { ID: "ARX-99887766", ShipmentLabel: { LabelURL: "https://sbx.aramex.net/label.pdf" } },
          ],
        }),
        { status: 200 },
      )) as unknown as typeof fetch;

    const res = await createAramexShipment(
      mockCfg,
      {
        reference: "WS2612-000010",
        consigneeName: "Amira",
        consigneePhone: "+21620111222",
        consigneeCity: "Tunis",
        consigneeAddress: "12 Rue de Marseille",
        codAmountTnd: 100,
        weightKg: 1,
        pieces: 1,
      },
      fakeFetch,
    );
    expect(res).toEqual({
      ok: true,
      trackingNumber: "ARX-99887766",
      labelUrl: "https://sbx.aramex.net/label.pdf",
    });
  });

  it("marks 5xx errors as retryable for the carrier failure queue", async () => {
    const fakeFetch = (async () =>
      new Response("Service Unavailable", { status: 503 })) as unknown as typeof fetch;
    const res = await createAramexShipment(
      mockCfg,
      {
        reference: "WS2612-000011",
        consigneeName: "Amira",
        consigneePhone: "+21620111222",
        consigneeCity: "Tunis",
        consigneeAddress: "12 Rue de Marseille",
        codAmountTnd: 0,
        weightKg: 0.5,
        pieces: 1,
      },
      fakeFetch,
    );
    expect(res).toEqual({ ok: false, error: "http_503", retryable: true });
  });
});
