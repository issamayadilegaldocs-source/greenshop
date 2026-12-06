import { getAppConfig } from "@/lib/config-center";

export type ShipmentStatus =
  | "created"
  | "picked_up"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "failed_delivery"
  | "returned_to_origin"
  | "lost"
  | "damaged";

export type CarrierMode = "sandbox" | "live";

export type CarrierPreset = {
  code: string;
  name: string;
  defaultBaseUrl: string;
  trackingUrlTemplate: string;
  defaultFeeTnd: number;
  authHint: string;
  docsNote: string;
};

export const TUNISIAN_CARRIER_PRESETS: readonly CarrierPreset[] = [
  {
    code: "first_delivery",
    name: "First Delivery Tunisie",
    defaultBaseUrl: "https://www.firstdeliverygroup.com/api/v2",
    trackingUrlTemplate: "https://www.firstdeliverygroup.com/tracking?code={tracking}",
    defaultFeeTnd: 7,
    authHint: "Bearer Token (Clé API First Delivery)",
    docsNote: "Endpoints : POST /create (création colis) & POST /etat (suivi statut)",
  },
  {
    code: "aramex_tn",
    name: "Aramex Tunisie",
    defaultBaseUrl: "https://ws.aramex.net/ShippingAPI.V2",
    trackingUrlTemplate: "https://www.aramex.com/tn/fr/track/results?ShipmentNumber={tracking}",
    defaultFeeTnd: 8,
    authHint: "AccountNumber + UserName / Password / Pin",
    docsNote: "ShippingAPI.V2 JSON (CreateShipments & TrackShipments)",
  },
  {
    code: "navex",
    name: "Navex Express",
    defaultBaseUrl: "https://app.navex.tn/api",
    trackingUrlTemplate: "https://app.navex.tn/track/{tracking}",
    defaultFeeTnd: 7,
    authHint: "Token API Navex (fourni par votre commercial Navex)",
    docsNote: "Endpoints : POST /{token}/v1/post.php & POST /{token}/v1/get.php",
  },
  {
    code: "droppex",
    name: "Droppex Tunisie",
    defaultBaseUrl: "https://api.droppex.tn/v1",
    trackingUrlTemplate: "https://droppex.tn/track/{tracking}",
    defaultFeeTnd: 7,
    authHint: "Bearer Token API Droppex",
    docsNote: "REST JSON (/shipments & /shipments/{tracking})",
  },
  {
    code: "jax_delivery",
    name: "JAX Delivery Tunisie",
    defaultBaseUrl: "https://core.jax-delivery.com/api/user",
    trackingUrlTemplate: "https://jax-delivery.com/tracking/{tracking}",
    defaultFeeTnd: 7,
    authHint: "Bearer Token JAX Delivery",
    docsNote: "REST JSON (/colis/create & /colis/track/{tracking})",
  },
  {
    code: "best_delivery",
    name: "Best Delivery Tunisie",
    defaultBaseUrl: "https://api.bestdelivery.tn/v1",
    trackingUrlTemplate: "https://bestdelivery.tn/tracking/{tracking}",
    defaultFeeTnd: 7,
    authHint: "Bearer Token Best Delivery",
    docsNote: "REST JSON (/shipments & /shipments/{tracking})",
  },
  {
    code: "intigo",
    name: "Intigo Livraison",
    defaultBaseUrl: "https://api.intigo.tn/v1",
    trackingUrlTemplate: "https://intigo.tn/track/{tracking}",
    defaultFeeTnd: 7,
    authHint: "API Key Intigo",
    docsNote: "REST JSON (/deliveries & /deliveries/{tracking})",
  },
];

export function findCarrierPreset(code: string): CarrierPreset | undefined {
  const norm = code.trim().toLowerCase();
  const preset = TUNISIAN_CARRIER_PRESETS.find((p) => p.code === norm);
  if (!preset) return undefined;
  const fees = getAppConfig("carriers.default_fees");
  const defaultFeeTnd = norm === "aramex_tn" ? fees.aramex_tn_tnd : fees.default_tnd;
  return { ...preset, defaultFeeTnd };
}

/**
 * Normalizes French, Arabic, or English status strings returned by Tunisian carriers
 * (First Delivery, Aramex, Navex, Droppex, JAX, Best Delivery, Intigo) into canonical ShipmentStatus.
 */
export function normalizeCarrierStatus(raw: string | null | undefined): ShipmentStatus | null {
  if (!raw) return null;
  const s = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  if (!s) return null;

  // First: "perdu en transit" must not read as "en transit".
  if (s === "lost" || s.includes("perdu") || s.includes("مفقود")) return "lost";
  if (s === "damaged" || s.includes("endommag") || s.includes("متضرر")) return "damaged";

  if (
    s === "created" ||
    s.includes("en attente") ||
    s.includes("cree") ||
    s.includes("nouveau") ||
    s === "pending"
  ) {
    return "created";
  }
  if (
    s === "returned_to_origin" ||
    s.includes("retour") ||
    s.includes("return") ||
    s.includes("rto") ||
    s.includes("annul") ||
    s.includes("مرتجع") ||
    s.includes("مرجع")
  ) {
    return "returned_to_origin";
  }
  if (
    s === "failed_delivery" ||
    s.includes("echec") ||
    s.includes("injoignable") ||
    s.includes("refus") ||
    s.includes("failed") ||
    s.includes("tentative") ||
    s.includes("فشل")
  ) {
    return "failed_delivery";
  }
  if (
    s === "out_for_delivery" ||
    s.includes("en livraison") ||
    s.includes("en cours de livraison") ||
    s.includes("out for delivery") ||
    s.includes("avec livreur") ||
    s.includes("قيد التوصيل")
  ) {
    return "out_for_delivery";
  }
  if (
    s === "in_transit" ||
    s.includes("transit") ||
    s.includes("au depot") ||
    s.includes("en cours") ||
    s.includes("hub") ||
    s.includes("tri") ||
    s.includes("في الطريق")
  ) {
    return "in_transit";
  }
  if (
    s === "picked_up" ||
    s.includes("ramass") ||
    /\benlevee?s?\b/.test(s) ||
    s.includes("collecte") ||
    s.includes("picked") ||
    s.includes("تم الاستلام")
  ) {
    return "picked_up";
  }
  if (
    s === "delivered" ||
    /\blivree?s?\b/.test(s) ||
    s.includes("delivered") ||
    s.includes("تم التوصيل") ||
    s.includes("مسلم")
  ) {
    return "delivered";
  }

  return null;
}

const SANDBOX_PROGRESSION: readonly ShipmentStatus[] = [
  "created",
  "picked_up",
  "in_transit",
  "out_for_delivery",
  "delivered",
];

/** Advances a sandbox shipment one realistic step forward along the Tunisian delivery lifecycle. */
export function nextSandboxShipmentStatus(current: ShipmentStatus): ShipmentStatus {
  const idx = SANDBOX_PROGRESSION.indexOf(current);
  if (idx === -1) return current;
  return SANDBOX_PROGRESSION[Math.min(idx + 1, SANDBOX_PROGRESSION.length - 1)] ?? current;
}

export function sandboxCheckpointMessage(status: ShipmentStatus, city: string): string {
  switch (status) {
    case "created":
      return "Colis enregistré sur le portail transporteur (bordereau généré)";
    case "picked_up":
      return "Colis ramassé à l'entrepôt Maison Noura — Tunis";
    case "in_transit":
      return `En transit vers l'agence régionale ${city}`;
    case "out_for_delivery":
      return `En cours de livraison par le coursier (${city})`;
    case "delivered":
      return `Livré au destinataire à ${city} — COD collecté`;
    case "failed_delivery":
      return `Tentative de livraison infructueuse (${city}) — client injoignable`;
    case "returned_to_origin":
      return "Colis retourné à l'expéditeur";
    case "lost":
      return "Colis déclaré perdu par le transporteur";
    case "damaged":
      return "Colis déclaré endommagé";
  }
}

export function buildCarrierTrackingUrl(input: {
  providerCode?: string | null | undefined;
  trackingNumber?: string | null | undefined;
  template?: string | null | undefined;
}): string | null {
  const tracking = input.trackingNumber?.trim();
  if (!tracking) return null;
  const tpl =
    input.template?.trim() ||
    (input.providerCode ? findCarrierPreset(input.providerCode)?.trackingUrlTemplate : null);
  if (!tpl) return null;
  return tpl.replace("{tracking}", encodeURIComponent(tracking));
}

export function mapShipmentStatusToOrderTarget(
  shipmentStatus: ShipmentStatus,
): "shipped" | "delivered" | "return_in_progress" | null {
  if (
    shipmentStatus === "picked_up" ||
    shipmentStatus === "in_transit" ||
    shipmentStatus === "out_for_delivery"
  ) {
    return "shipped";
  }
  if (shipmentStatus === "delivered") {
    return "delivered";
  }
  // Parcel sent back to the shipper: "retour en cours" until staff checks it in (returned).
  // A single failed attempt (failed_delivery) leaves the order as is: the carrier may retry.
  if (shipmentStatus === "returned_to_origin") {
    return "return_in_progress";
  }
  return null;
}

export function generateSandboxBarcode(providerCode: string): string {
  const prefixMap: Record<string, string> = {
    first_delivery: "FD",
    aramex_tn: "ARX",
    navex: "NVX",
    droppex: "DRP",
    jax_delivery: "JAX",
    best_delivery: "BST",
    intigo: "INT",
  };
  const prefix = prefixMap[providerCode.toLowerCase()] ?? "TN";
  const digits = `${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;
  return `${prefix}-${digits}`;
}
