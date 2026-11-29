import {
  buildCarrierTrackingUrl,
  findCarrierPreset,
  generateSandboxBarcode,
  nextSandboxShipmentStatus,
  normalizeCarrierStatus,
  sandboxCheckpointMessage,
  type CarrierMode,
  type ShipmentStatus,
} from "./carrier-adapters";

export type CarrierProviderConfig = {
  mode?: CarrierMode | undefined;
  api_token?: string | undefined;
  account_number?: string | undefined;
  account_pin?: string | undefined;
  username?: string | undefined;
  tracking_url_template?: string | undefined;
  create_path?: string | undefined;
  track_path?: string | undefined;
  auth_header?: string | undefined;
};

export type CarrierProviderRecord = {
  id: string;
  code: string;
  name: string;
  adapter_type: "api" | "csv" | "manual";
  api_base_url: string | null;
  default_fee_tnd: number;
  cod_commission_pct: number;
  config: CarrierProviderConfig | null;
};

export type CreateParcelInput = {
  provider: CarrierProviderRecord;
  orderReference: string;
  customerName: string;
  phone: string;
  city: string;
  address: string;
  codAmountTnd: number;
  itemCount: number;
  designation: string;
  comment?: string | undefined;
};

export type CreateParcelResult = {
  ok: true;
  mode: CarrierMode;
  trackingNumber: string;
  labelUrl: string | null;
  trackingUrl: string | null;
  status: ShipmentStatus;
  message: string;
  raw?: unknown;
};

export type TrackParcelResult = {
  ok: true;
  mode: CarrierMode;
  trackingNumber: string;
  status: ShipmentStatus;
  rawStatus: string;
  checkpoint: string;
  trackingUrl: string | null;
};

function resolveToken(provider: CarrierProviderRecord): string {
  const fromCfg = provider.config?.api_token?.trim();
  if (fromCfg) return fromCfg;
  const envKey = `CARRIER_${provider.code.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_API_KEY`;
  return process.env[envKey]?.trim() || "";
}

function resolveBaseUrl(provider: CarrierProviderRecord): string {
  return (
    provider.api_base_url?.trim() ||
    findCarrierPreset(provider.code)?.defaultBaseUrl ||
    ""
  ).replace(/\/$/, "");
}

function resolveMode(provider: CarrierProviderRecord): CarrierMode {
  const token = resolveToken(provider);
  const baseUrl = resolveBaseUrl(provider);
  if (provider.config?.mode === "live" && token && baseUrl) {
    return "live";
  }
  return "sandbox";
}

async function fetchJsonWithTimeout(url: string, init: RequestInit, timeoutMs = 12_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text.slice(0, 500) };
    }
    if (!res.ok) {
      throw new Error(
        `HTTP ${res.status}: ${typeof text === "string" ? text.slice(0, 220) : "Erreur API"}`,
      );
    }
    return json as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Creates a parcel on the configured Tunisian carrier API (First Delivery v2, Aramex, Navex,
 * Droppex/JAX/Best/Intigo) or runs realistic Sandbox simulation when no merchant API key is set yet.
 */
export async function createCarrierParcel(input: CreateParcelInput): Promise<CreateParcelResult> {
  const mode = resolveMode(input.provider);
  const token = resolveToken(input.provider);
  const baseUrl = resolveBaseUrl(input.provider);
  const code = input.provider.code.toLowerCase();

  if (mode === "sandbox") {
    const trackingNumber = generateSandboxBarcode(code);
    return {
      ok: true,
      mode: "sandbox",
      trackingNumber,
      labelUrl: null,
      trackingUrl: buildCarrierTrackingUrl({
        providerCode: code,
        trackingNumber,
        template: input.provider.config?.tracking_url_template,
      }),
      status: "created",
      message: `Colis créé en mode Sandbox (${input.provider.name}) — code-barres ${trackingNumber}`,
    };
  }

  // ---------- LIVE MODE ADAPTERS ----------
  if (code === "first_delivery") {
    const data = await fetchJsonWithTimeout(`${baseUrl}/create`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        Client: {
          nom: input.customerName,
          gouvernerat: input.city,
          ville: input.city,
          adresse: input.address,
          telephone: input.phone,
        },
        Produit: {
          prix: Number(input.codAmountTnd.toFixed(3)),
          designation: input.designation.slice(0, 120),
          nombreArticle: Math.max(1, input.itemCount),
          commentaire: input.comment || `Commande ${input.orderReference}`,
          article: input.orderReference,
        },
        reference: input.orderReference,
      }),
    });
    const result = (data["result"] as Record<string, unknown> | undefined) ?? data;
    const trackingNumber = String(
      result["barCode"] ||
        result["barcode"] ||
        result["tracking_number"] ||
        generateSandboxBarcode(code),
    );
    const labelUrl = typeof result["link"] === "string" ? result["link"] : null;
    return {
      ok: true,
      mode: "live",
      trackingNumber,
      labelUrl,
      trackingUrl: buildCarrierTrackingUrl({
        providerCode: code,
        trackingNumber,
        template: input.provider.config?.tracking_url_template,
      }),
      status: "created",
      message: `Colis créé sur First Delivery (${trackingNumber})`,
      raw: data,
    };
  }

  if (code === "navex") {
    const form = new URLSearchParams({
      prix: Number(input.codAmountTnd.toFixed(3)).toString(),
      nom: input.customerName,
      gouvernerat: input.city,
      ville: input.city,
      adresse: input.address,
      tel: input.phone,
      designation: input.designation.slice(0, 120),
      nb_article: String(Math.max(1, input.itemCount)),
      msg: input.comment || input.orderReference,
      echange: "0",
      article: input.orderReference,
    });
    const data = await fetchJsonWithTimeout(`${baseUrl}/${encodeURIComponent(token)}/v1/post.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const trackingNumber = String(
      data["status_message"] || data["code"] || data["barcode"] || generateSandboxBarcode(code),
    );
    const labelUrl = typeof data["lien"] === "string" ? data["lien"] : null;
    return {
      ok: true,
      mode: "live",
      trackingNumber,
      labelUrl,
      trackingUrl: buildCarrierTrackingUrl({
        providerCode: code,
        trackingNumber,
        template: input.provider.config?.tracking_url_template,
      }),
      status: "created",
      message: `Colis créé sur Navex Express (${trackingNumber})`,
      raw: data,
    };
  }

  if (code === "aramex_tn" || code === "aramex") {
    const cfg = input.provider.config ?? {};
    const data = await fetchJsonWithTimeout(
      `${baseUrl}/Shipping/Service_1_0.svc/json/CreateShipments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ClientInfo: {
            UserName: cfg.username || "",
            Password: token,
            Version: "v1.0",
            AccountNumber: cfg.account_number || "",
            AccountPin: cfg.account_pin || "",
            AccountEntity: "TUN",
            AccountCountryCode: "TN",
          },
          Shipments: [
            {
              Reference1: input.orderReference,
              Consignee: {
                Reference1: input.orderReference,
                PartyAddress: { Line1: input.address, City: input.city, CountryCode: "TN" },
                Contact: {
                  PersonName: input.customerName,
                  CompanyName: input.customerName,
                  PhoneNumber1: input.phone,
                },
              },
              Details: {
                NumberOfPieces: Math.max(1, input.itemCount),
                ProductGroup: "DOM",
                ProductType: "ONP",
                PaymentType: "P",
                CashOnDeliveryAmount: {
                  CurrencyCode: "TND",
                  Value: Number(input.codAmountTnd.toFixed(3)),
                },
                DescriptionOfGoods: input.designation.slice(0, 120),
              },
            },
          ],
        }),
      },
    );
    const shipments = Array.isArray(data["Shipments"])
      ? (data["Shipments"] as Record<string, unknown>[])
      : [];
    const first = shipments[0] ?? {};
    const trackingNumber = String(first["ID"] || generateSandboxBarcode(code));
    const labelUrl =
      typeof (first["ShipmentLabel"] as Record<string, unknown> | undefined)?.["LabelURL"] ===
      "string"
        ? String((first["ShipmentLabel"] as Record<string, unknown>)["LabelURL"])
        : null;
    return {
      ok: true,
      mode: "live",
      trackingNumber,
      labelUrl,
      trackingUrl: buildCarrierTrackingUrl({
        providerCode: code,
        trackingNumber,
        template: input.provider.config?.tracking_url_template,
      }),
      status: "created",
      message: `Expédition Aramex Tunisie créée (${trackingNumber})`,
      raw: data,
    };
  }

  // Generic Tunisian REST JSON adapter (Droppex, JAX Delivery, Best Delivery, Intigo, etc.)
  const createPath = input.provider.config?.create_path?.trim() || "/shipments";
  const authHeader = input.provider.config?.auth_header?.trim() || "Authorization";
  const authValue = authHeader.toLowerCase() === "authorization" ? `Bearer ${token}` : token;

  const data = await fetchJsonWithTimeout(
    `${baseUrl}${createPath.startsWith("/") ? createPath : `/${createPath}`}`,
    {
      method: "POST",
      headers: {
        [authHeader]: authValue,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        reference: input.orderReference,
        recipient_name: input.customerName,
        recipient_phone: input.phone,
        governorate: input.city,
        address: input.address,
        cod_amount: Number(input.codAmountTnd.toFixed(3)),
        currency: "TND",
        items_count: Math.max(1, input.itemCount),
        description: input.designation,
        note: input.comment || "",
      }),
    },
  );
  const trackingNumber = String(
    data["tracking_number"] ||
      data["barcode"] ||
      data["barCode"] ||
      data["code"] ||
      generateSandboxBarcode(code),
  );
  const labelUrl =
    typeof data["label_url"] === "string"
      ? data["label_url"]
      : typeof data["pdf_url"] === "string"
        ? data["pdf_url"]
        : null;

  return {
    ok: true,
    mode: "live",
    trackingNumber,
    labelUrl,
    trackingUrl: buildCarrierTrackingUrl({
      providerCode: code,
      trackingNumber,
      template: input.provider.config?.tracking_url_template,
    }),
    status: "created",
    message: `Colis créé via API ${input.provider.name} (${trackingNumber})`,
    raw: data,
  };
}

/**
 * Fetches live tracking status from the configured Tunisian carrier API,
 * or advances one realistic checkpoint in Sandbox mode.
 */
export async function trackCarrierParcel(input: {
  provider: CarrierProviderRecord;
  trackingNumber: string;
  currentStatus: ShipmentStatus;
  city: string;
}): Promise<TrackParcelResult> {
  const mode = resolveMode(input.provider);
  const token = resolveToken(input.provider);
  const baseUrl = resolveBaseUrl(input.provider);
  const code = input.provider.code.toLowerCase();

  const trackingUrl = buildCarrierTrackingUrl({
    providerCode: code,
    trackingNumber: input.trackingNumber,
    template: input.provider.config?.tracking_url_template,
  });

  if (mode === "sandbox") {
    const nextStatus = nextSandboxShipmentStatus(input.currentStatus);
    return {
      ok: true,
      mode: "sandbox",
      trackingNumber: input.trackingNumber,
      status: nextStatus,
      rawStatus: nextStatus,
      checkpoint: sandboxCheckpointMessage(nextStatus, input.city),
      trackingUrl,
    };
  }

  // ---------- LIVE TRACKING ADAPTERS ----------
  if (code === "first_delivery") {
    const data = await fetchJsonWithTimeout(`${baseUrl}/etat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ barCode: input.trackingNumber }),
    });
    const result = (data["result"] as Record<string, unknown> | undefined) ?? data;
    const rawState = String(result["state"] || result["etat"] || result["status"] || "");
    const status = normalizeCarrierStatus(rawState) ?? input.currentStatus;
    return {
      ok: true,
      mode: "live",
      trackingNumber: input.trackingNumber,
      status,
      rawStatus: rawState || status,
      checkpoint: rawState || sandboxCheckpointMessage(status, input.city),
      trackingUrl,
    };
  }

  if (code === "navex") {
    const form = new URLSearchParams({ code: input.trackingNumber });
    const data = await fetchJsonWithTimeout(`${baseUrl}/${encodeURIComponent(token)}/v1/get.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const rawState = String(data["etat"] || data["status"] || "");
    const status = normalizeCarrierStatus(rawState) ?? input.currentStatus;
    return {
      ok: true,
      mode: "live",
      trackingNumber: input.trackingNumber,
      status,
      rawStatus: rawState || status,
      checkpoint: rawState || sandboxCheckpointMessage(status, input.city),
      trackingUrl,
    };
  }

  if (code === "aramex_tn" || code === "aramex") {
    const cfg = input.provider.config ?? {};
    const data = await fetchJsonWithTimeout(
      `${baseUrl}/Tracking/Service_1_0.svc/json/TrackShipments`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ClientInfo: {
            UserName: cfg.username || "",
            Password: token,
            Version: "v1.0",
            AccountNumber: cfg.account_number || "",
            AccountPin: cfg.account_pin || "",
            AccountEntity: "TUN",
            AccountCountryCode: "TN",
          },
          Shipments: [input.trackingNumber],
          GetLastTrackingUpdateOnly: true,
        }),
      },
    );
    const results = Array.isArray(data["TrackingResults"])
      ? (data["TrackingResults"] as Record<string, unknown>[])
      : [];
    const firstVal = Array.isArray(results[0]?.["Value"])
      ? ((results[0]?.["Value"] as Record<string, unknown>[])[0] ?? {})
      : {};
    const rawState = String(firstVal["UpdateDescription"] || firstVal["UpdateCode"] || "");
    const status = normalizeCarrierStatus(rawState) ?? input.currentStatus;
    return {
      ok: true,
      mode: "live",
      trackingNumber: input.trackingNumber,
      status,
      rawStatus: rawState || status,
      checkpoint: rawState || sandboxCheckpointMessage(status, input.city),
      trackingUrl,
    };
  }

  // Generic REST JSON tracking
  const trackTpl = input.provider.config?.track_path?.trim() || "/shipments/{tracking}";
  const trackPath = trackTpl.replace("{tracking}", encodeURIComponent(input.trackingNumber));
  const authHeader = input.provider.config?.auth_header?.trim() || "Authorization";
  const authValue = authHeader.toLowerCase() === "authorization" ? `Bearer ${token}` : token;

  const data = await fetchJsonWithTimeout(
    `${baseUrl}${trackPath.startsWith("/") ? trackPath : `/${trackPath}`}`,
    {
      method: "GET",
      headers: { [authHeader]: authValue, Accept: "application/json" },
    },
  );
  const rawState = String(data["status"] || data["state"] || data["etat"] || "");
  const status = normalizeCarrierStatus(rawState) ?? input.currentStatus;
  return {
    ok: true,
    mode: "live",
    trackingNumber: input.trackingNumber,
    status,
    rawStatus: rawState || status,
    checkpoint: String(data["checkpoint"] || data["message"] || rawState || status),
    trackingUrl,
  };
}
