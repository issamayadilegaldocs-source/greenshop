const GA4_RE = /^G-[A-Z0-9]{4,20}$/;
const GTM_RE = /^GTM-[A-Z0-9]{4,20}$/;
const GSC_RE = /^[A-Za-z0-9_.-]{8,128}$/;

export function sanitizeGa4Id(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim().toUpperCase();
  return GA4_RE.test(v) ? v : null;
}

export function sanitizeGtmId(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim().toUpperCase();
  return GTM_RE.test(v) ? v : null;
}

export function sanitizeSiteVerification(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  return GSC_RE.test(v) ? v : null;
}

export function trackGoogleEvent(eventName: string, params: Record<string, unknown> = {}): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: Record<string, unknown>[];
  };
  if (typeof w.gtag === "function") {
    w.gtag("event", eventName, params);
  } else if (Array.isArray(w.dataLayer)) {
    w.dataLayer.push({ event: eventName, ...params });
  }
}

export type MerchantProductItem = {
  id: string;
  slug: string;
  sku: string | null;
  barcode?: string | null;
  name_fr: string;
  description_fr: string | null;
  brand: string | null;
  category_name?: string | null;
  price: number;
  promo_price: number | null;
  images: string[];
  in_stock: boolean;
  delivery_fee_tnd?: number;
};

function escXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Generates a Google Merchant Center RSS 2.0 XML product feed (TND / Tunisia).
 * Compatible with Google Merchant Center -> Data Sources -> Scheduled fetch.
 */
export function buildGoogleMerchantFeedXml(
  origin: string,
  items: MerchantProductItem[],
  storeName = "Maison Noura",
): string {
  const safeOrigin = origin.replace(/\/+$/, "");

  const itemsXml = items.map((p) => {
    const absImages = p.images
      .filter(Boolean)
      .map((u) => (u.startsWith("http") ? u : `${safeOrigin}${u.startsWith("/") ? u : `/${u}`}`));
    const primaryImg = absImages[0] ?? "";
    const extraImgs = absImages.slice(1, 6);
    const desc = (p.description_fr || p.name_fr).replace(/\s+/g, " ").trim().slice(0, 4000);
    const hasPromo = p.promo_price != null && Number(p.promo_price) < Number(p.price);
    const gtin = (p.barcode ?? "").replace(/\D/g, "");
    const hasValidGtin =
      gtin.length === 8 || gtin.length === 12 || gtin.length === 13 || gtin.length === 14;
    const shipFee = Number.isFinite(p.delivery_fee_tnd) ? Number(p.delivery_fee_tnd) : 7;

    return [
      "    <item>",
      `      <g:id>${escXml(p.sku || p.id)}</g:id>`,
      `      <g:title>${escXml(p.name_fr.slice(0, 150))}</g:title>`,
      `      <g:description>${escXml(desc)}</g:description>`,
      `      <g:link>${escXml(`${safeOrigin}/product/${p.slug}`)}</g:link>`,
      ...(primaryImg ? [`      <g:image_link>${escXml(primaryImg)}</g:image_link>`] : []),
      ...extraImgs.map(
        (img) => `      <g:additional_image_link>${escXml(img)}</g:additional_image_link>`,
      ),
      `      <g:availability>${p.in_stock ? "in_stock" : "out_of_stock"}</g:availability>`,
      `      <g:price>${Number(p.price).toFixed(3)} TND</g:price>`,
      ...(hasPromo
        ? [`      <g:sale_price>${Number(p.promo_price).toFixed(3)} TND</g:sale_price>`]
        : []),
      `      <g:brand>${escXml(p.brand || storeName)}</g:brand>`,
      ...(p.sku ? [`      <g:mpn>${escXml(p.sku)}</g:mpn>`] : []),
      ...(hasValidGtin
        ? [`      <g:gtin>${escXml(gtin)}</g:gtin>`]
        : [`      <g:identifier_exists>${p.sku ? "yes" : "no"}</g:identifier_exists>`]),
      `      <g:condition>new</g:condition>`,
      ...(p.category_name
        ? [`      <g:product_type>${escXml(p.category_name)}</g:product_type>`]
        : []),
      "      <g:shipping>",
      "        <g:country>TN</g:country>",
      "        <g:service>Livraison Tunisie</g:service>",
      `        <g:price>${shipFee.toFixed(3)} TND</g:price>`,
      "      </g:shipping>",
      "    </item>",
    ].join("\n");
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">',
    "  <channel>",
    `    <title>${escXml(storeName)} — Google Merchant Center (Tunisie TND)</title>`,
    `    <link>${escXml(safeOrigin)}</link>`,
    "    <description>Flux produits Google Shopping / Google Merchant Center (TND)</description>",
    ...itemsXml,
    "  </channel>",
    "</rss>",
  ].join("\n");
}
