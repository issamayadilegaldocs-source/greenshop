import { describe, expect, it } from "vitest";
import {
  buildGoogleMerchantFeedXml,
  sanitizeGa4Id,
  sanitizeGtmId,
  sanitizeSiteVerification,
} from "./google-tracking";

describe("google-tracking", () => {
  it("validates GA4, GTM, and Search Console tokens strictly against injection", () => {
    expect(sanitizeGa4Id(" g-ab12cd34ef ")).toBe("G-AB12CD34EF");
    expect(sanitizeGa4Id('G-123"><script>')).toBeNull();
    expect(sanitizeGtmId("gtm-xyz9876")).toBe("GTM-XYZ9876");
    expect(sanitizeGtmId("UA-12345-1")).toBeNull();
    expect(sanitizeSiteVerification("abcDEF_12345-xyz")).toBe("abcDEF_12345-xyz");
    expect(sanitizeSiteVerification("<script>alert(1)</script>")).toBeNull();
  });

  it("generates a valid Google Merchant Center RSS XML feed in TND", () => {
    const xml = buildGoogleMerchantFeedXml("https://greenshop-drab.vercel.app/", [
      {
        id: "p1",
        slug: "machine-espresso",
        sku: "MN-ESP-01",
        barcode: "6191234567890",
        name_fr: "Machine Espresso & Mousseur",
        description_fr: "Café barista à domicile",
        brand: "Maison Noura",
        category_name: "Café & Petit-déjeuner",
        price: 489,
        promo_price: 449,
        images: ["/demo/espresso.jpg", "https://cdn.example.com/2.jpg"],
        in_stock: true,
        delivery_fee_tnd: 7,
      },
    ]);

    expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"');
    expect(xml).toContain("<g:id>MN-ESP-01</g:id>");
    expect(xml).toContain("<g:title>Machine Espresso &amp; Mousseur</g:title>");
    expect(xml).toContain("<g:price>489.000 TND</g:price>");
    expect(xml).toContain("<g:sale_price>449.000 TND</g:sale_price>");
    expect(xml).toContain("<g:gtin>6191234567890</g:gtin>");
    expect(xml).toContain("<g:availability>in_stock</g:availability>");
    expect(xml).toContain("<g:country>TN</g:country>");
    expect(xml).toContain(
      "<g:image_link>https://greenshop-drab.vercel.app/demo/espresso.jpg</g:image_link>",
    );
  });
});
