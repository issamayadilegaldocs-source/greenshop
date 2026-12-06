import { describe, expect, it } from "vitest";
import {
  buildAbandonedCartEmail,
  buildInvoiceEmail,
  buildOrderConfirmationEmail,
} from "./templates";

describe("transactional email templates", () => {
  const sampleOrder = {
    storeName: "Maison Noura",
    siteUrl: "https://greenshop-drab.vercel.app",
    supportPhone: "+216 70 000 021",
    orderReference: "MN-2026-0099",
    customerName: "Amira Ben Ali",
    city: "Tunis",
    address: "Lac 2, Immeuble Jasmin",
    items: [
      {
        name: "Casque sans fil Aura ANC",
        variantLabel: "Noir mat",
        qty: 1,
        unitPriceTnd: 219,
        lineTotalTnd: 219,
      },
    ],
    subtotalTnd: 219,
    discountTnd: 0,
    deliveryFeeTnd: 8,
    totalTnd: 227,
  };

  it("renders order confirmation email in TND with tracking link", () => {
    const mail = buildOrderConfirmationEmail(sampleOrder);
    expect(mail.subject).toContain("MN-2026-0099");
    expect(mail.html).toContain("227.000 TND");
    expect(mail.html).toContain("/track-order");
    expect(mail.text).toContain("227.000 TND");
  });

  it("renders Tunisian invoice email with HT, 19% VAT, and 1.000 TND stamp duty", () => {
    const mail = buildInvoiceEmail({ ...sampleOrder, vatRatePct: 19, stampDutyTnd: 1 });
    expect(mail.subject).toContain("Facture TTC MN-2026-0099");
    expect(mail.html).toContain("TVA (19%)");
    expect(mail.html).toContain("1.000 TND");
    expect(mail.html).toContain("228.000 TND");
  });

  it("renders invoice with stampIncludedInTotal so net matches COD total exactly (F-23)", () => {
    const mail = buildInvoiceEmail({
      ...sampleOrder,
      totalTnd: 206.1,
      vatRatePct: 19,
      stampDutyTnd: 1,
      stampIncludedInTotal: true,
      locale: "ar",
    });
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.html).toContain("1.000 TND");
    expect(mail.html).toContain("206.100 TND");
    expect(mail.html).not.toContain("207.100 TND");
  });

  it("renders abandoned cart recovery email with promo code", () => {
    const mail = buildAbandonedCartEmail({
      storeName: "Maison Noura",
      siteUrl: "https://greenshop-drab.vercel.app",
      customerName: "Mehdi",
      itemsSummary: "Friteuse sans huile AirPure",
      cartTotalTnd: 269,
      promoCode: "RETOUR10",
    });
    expect(mail.html).toContain("RETOUR10");
    expect(mail.html).toContain("269.000 TND");
    expect(mail.html).toContain("/cart");
  });
});
