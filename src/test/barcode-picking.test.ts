import { describe, expect, it } from "vitest";
import {
  buildBatchThermalLabelsHtml,
  buildCode39Svg,
  buildPickingSlipHtml,
  buildThermalLabelHtml,
} from "@/lib/ops/tunisia-ops";

describe("Code-39 SVG barcode, thermal labels & picking slip", () => {
  it("generates a real ISO Code-39 SVG barcode with bars and human-readable text", () => {
    const svg = buildCode39Svg("WS2612-000123");
    expect(svg).toContain("<svg");
    expect(svg).toContain("<rect ");
    expect(svg).toContain("WS2612-000123");
    expect(svg).not.toContain("||||");
  });

  it("embeds real SVG barcode in single and batch thermal labels", () => {
    const html = buildThermalLabelHtml({
      storeName: "Maison Noura",
      orderReference: "WS2612-000123",
      trackingNumber: "FD-998877",
      carrierName: "First Delivery",
      customerName: "Amira Ben Ali",
      phone: "+21622112233",
      city: "Tunis",
      address: "12 Rue Habib Bourguiba",
      codAmountTnd: 129.5,
      itemCount: 2,
    });
    expect(html).toContain("<svg");
    expect(html).toContain("FD-998877");
    expect(html).toContain("129.500 DT");
    expect(html).not.toContain("||||");

    const batch = buildBatchThermalLabelsHtml([
      {
        storeName: "Maison Noura",
        orderReference: "WS2612-000123",
        customerName: "Client 1",
        phone: "22112233",
        city: "Sousse",
        address: "Rue 1",
        codAmountTnd: 89,
      },
      {
        storeName: "Maison Noura",
        orderReference: "WS2612-000124",
        customerName: "Client 2",
        phone: "22112244",
        city: "Sfax",
        address: "Rue 2",
        codAmountTnd: 145,
      },
    ]);
    expect(batch).toContain("WS2612-000123");
    expect(batch).toContain("WS2612-000124");
  });

  it("builds printable warehouse picking slip with SKU checklist and barcode", () => {
    const slip = buildPickingSlipHtml({
      storeName: "Maison Noura",
      orderReference: "WS2612-000125",
      orderDate: "02/12/2026",
      channel: "web",
      customerName: "Youssef Trabelsi",
      phone: "+21655123456",
      city: "Ariana",
      address: "Cité Ennasr 2",
      instructions: "Appeler 15 min avant",
      items: [
        { sku: "MN-BASK-38", name: "Baskets Strass", variant: "38 / Noir", qty: 2 },
        { sku: "MN-SAC-01", name: "Sac Cabas", variant: null, qty: 1 },
      ],
    });
    expect(slip).toContain("BON DE PRÉPARATION");
    expect(slip).toContain("MN-BASK-38");
    expect(slip).toContain("Total pièces : <strong>3</strong>");
    expect(slip).toContain("<svg");
    expect(slip).toContain("Appeler 15 min avant");
  });
});

describe("Arabic documents", () => {
  it("prints the invoice and the picking slip right to left", async () => {
    const { buildPickingSlipHtml, buildTunisianInvoiceHtml } =
      await import("@/lib/ops/tunisia-ops");
    const base = {
      orderReference: "MN-1",
      orderDate: "04/12/2026",
      customerName: "Ali",
      phone: "20111222",
      city: "Tunis",
      address: "rue 1",
      storeName: "Maison Noura",
    };
    const invoice = buildTunisianInvoiceHtml({
      ...base,
      lang: "ar",
      mode: "invoice",
      fiscalId: "",
      supportPhone: "",
      items: [{ name: "Montre", qty: 1, unitPrice: 10, lineTotal: 10 }],
      deliveryFee: 7,
      discountTotal: 0,
      totalTtc: 17,
      vatRatePct: 19,
      stampDutyTnd: 1,
    });
    const slip = buildPickingSlipHtml({ ...base, lang: "ar", items: [{ name: "Montre", qty: 1 }] });
    for (const html of [invoice, slip]) {
      expect(html).toContain('dir="rtl"');
      expect(html).not.toMatch(/Client :|Désignation|Préparé par/);
    }
    expect(invoice).toMatch(/<bdi dir="ltr">1[78].000 DT</);
  });
});

describe("Arabic parcel label", () => {
  it("prints right to left", async () => {
    const { buildThermalLabelHtml } = await import("@/lib/ops/tunisia-ops");
    const html = buildThermalLabelHtml({
      lang: "ar",
      storeName: "MN",
      orderReference: "MN-2",
      customerName: "Ali",
      phone: "20111222",
      city: "Tunis",
      address: "rue 1",
      codAmountTnd: 12,
    });
    expect(html).toContain('class="lbl" dir="rtl"');
    expect(html).not.toMatch(/DESTINATAIRE|Réf\. commande/);
  });
});
