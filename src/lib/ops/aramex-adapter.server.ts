/**
 * F-24: Aramex Tunisia Sandbox / Production Shipping API Adapter.
 * Uses env credentials (ARAMEX_API_URL, ARAMEX_USERNAME, ARAMEX_PASSWORD, ARAMEX_ACCOUNT_NUMBER).
 * Never calls production endpoints unless explicitly configured; supports custom fetch for unit tests.
 */

export type AramexConfig = {
  endpointUrl: string;
  username: string;
  password: string;
  accountNumber: string;
  accountPin: string;
  accountEntity: string;
  countryCode: string;
};

export type AramexShipmentInput = {
  reference: string;
  consigneeName: string;
  consigneePhone: string;
  consigneeCity: string;
  consigneeAddress: string;
  codAmountTnd: number;
  weightKg: number;
  pieces: number;
};

export type AramexShipmentResult =
  | { ok: true; trackingNumber: string; labelUrl: string | null }
  | { ok: false; error: string; retryable: boolean };

export function resolveAramexConfig(): AramexConfig | null {
  const endpointUrl =
    process.env["ARAMEX_API_URL"] ||
    "https://ws.sbx.aramex.net/ShippingAPI.V2/Shipping/Service_1_0.svc/json/CreateShipments";
  const username = process.env["ARAMEX_USERNAME"];
  const password = process.env["ARAMEX_PASSWORD"];
  const accountNumber = process.env["ARAMEX_ACCOUNT_NUMBER"];
  if (!username || !password || !accountNumber) return null;
  return {
    endpointUrl,
    username,
    password,
    accountNumber,
    accountPin: process.env["ARAMEX_ACCOUNT_PIN"] || "",
    accountEntity: process.env["ARAMEX_ACCOUNT_ENTITY"] || "TUN",
    countryCode: process.env["ARAMEX_COUNTRY_CODE"] || "TN",
  };
}

export function buildAramexShipmentPayload(cfg: AramexConfig, input: AramexShipmentInput) {
  return {
    ClientInfo: {
      UserName: cfg.username,
      Password: cfg.password,
      Version: "v1.0",
      AccountNumber: cfg.accountNumber,
      AccountPin: cfg.accountPin,
      AccountEntity: cfg.accountEntity,
      AccountCountryCode: cfg.countryCode,
    },
    LabelInfo: {
      ReportID: 9201,
      ReportType: "URL",
    },
    Shipments: [
      {
        Reference1: input.reference,
        Consignee: {
          PartyAddress: {
            Line1: input.consigneeAddress.slice(0, 100),
            City: input.consigneeCity,
            CountryCode: cfg.countryCode,
          },
          Contact: {
            PersonName: input.consigneeName,
            PhoneNumber1: input.consigneePhone,
          },
        },
        Details: {
          ActualWeight: { Unit: "KG", Value: Math.max(0.1, input.weightKg) },
          NumberOfPieces: Math.max(1, input.pieces),
          ProductGroup: "DOM",
          ProductType: "ONP",
          PaymentType: "P",
          CashOnDeliveryAmount:
            input.codAmountTnd > 0
              ? { CurrencyCode: "TND", Value: Number(input.codAmountTnd.toFixed(3)) }
              : undefined,
        },
      },
    ],
  };
}

export async function createAramexShipment(
  cfg: AramexConfig,
  input: AramexShipmentInput,
  fetchImpl: typeof fetch = fetch,
): Promise<AramexShipmentResult> {
  try {
    const res = await fetchImpl(cfg.endpointUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildAramexShipmentPayload(cfg, input)),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `http_${res.status}`,
        retryable: res.status >= 500 || res.status === 429,
      };
    }
    const json = (await res.json()) as {
      HasErrors?: boolean;
      Shipments?: Array<{ ID?: string; ShipmentLabel?: { LabelURL?: string } }>;
      Notifications?: Array<{ Message?: string }>;
    };
    if (json.HasErrors || !json.Shipments?.[0]?.ID) {
      const msg = json.Notifications?.[0]?.Message || "aramex_rejected";
      return { ok: false, error: msg, retryable: false };
    }
    return {
      ok: true,
      trackingNumber: json.Shipments[0].ID,
      labelUrl: json.Shipments[0].ShipmentLabel?.LabelURL ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "network_error",
      retryable: true,
    };
  }
}
