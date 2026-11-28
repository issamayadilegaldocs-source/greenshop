import { describe, expect, it } from "vitest";
import {
  buildWhatsappExpressUrl,
  computeBundleSavings,
  computeEarnedPoints,
  computeRedeemValueTnd,
} from "./conversion";

describe("Pack A — Conversion, Loyalty, Bundles & WhatsApp Express", () => {
  it("computes loyalty points and TND redemption vouchers accurately", () => {
    expect(computeEarnedPoints(145.75)).toBe(145);
    expect(computeRedeemValueTnd(99)).toBe(0);
    expect(computeRedeemValueTnd(250)).toBe(20);
  });

  it("calculates bundle savings in TND and percentage", () => {
    expect(computeBundleSavings(200, 160)).toEqual({ savingsTnd: 40, savingsPct: 20 });
  });

  it("builds a properly formatted Tunisian WhatsApp express checkout URL", () => {
    const url = buildWhatsappExpressUrl({
      supportPhone: "22 123 456",
      productName: "Friteuse AirPure",
      variantLabel: "Noir",
      qty: 2,
      unitPriceTnd: 269,
      productUrl: "https://greenshop-drab.vercel.app/product/friteuse-airpure",
      locale: "fr",
    });
    expect(url).toContain("https://wa.me/21622123456?text=");
    expect(decodeURIComponent(url)).toContain("538.000 DT");
  });
});
