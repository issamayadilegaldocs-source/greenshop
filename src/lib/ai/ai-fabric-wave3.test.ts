import { describe, expect, it } from "vitest";
import { computeDemandForecast } from "./business-intelligence";
import { buildAuditExecutivePlan, detectFinancialAnomalies } from "./finance-audit";
import {
  evaluateLandedCostMargins,
  parseSupplierInvoiceTextLocal,
  verifyExtractedInvoiceMath,
} from "./erp-ai";
import { computeCrmNextBestAction, extractCartItemsSummaryText } from "./crm-ai";

describe("Wave 3 — Forecast v2 (IN_TRANSIT + Trend + PO Draft Recommendation)", () => {
  it("factors incoming PO/transit stock into effective cover and reduces false critical alerts", () => {
    const withoutTransit = computeDemandForecast({
      productId: "p1",
      variantId: "v1",
      sku: "ROBE-01",
      name: "Robe Lin",
      sold30d: 30,
      sold7d: 10,
      available: 5,
      incomingQty: 0,
      leadTimeDays: 18,
    });
    expect(withoutTransit.risk).toBe("critical");
    expect(withoutTransit.trend).toBe("accelerating");
    expect(withoutTransit.recommendedPoQty).toBeGreaterThanOrEqual(10);

    const withTransit = computeDemandForecast({
      productId: "p1",
      variantId: "v1",
      sku: "ROBE-01",
      name: "Robe Lin",
      sold30d: 30,
      sold7d: 7,
      available: 5,
      incomingQty: 40,
      leadTimeDays: 18,
    });
    expect(withTransit.risk).toBe("healthy");
    expect(withTransit.recommendedPoQty).toBe(0);
  });
});

describe("Wave 3 — Financial Anomalies & Audit Total Executive Plan", () => {
  it("flags unpaid COD, overdue payables, high return losses, and margin compression", () => {
    const anomalies = detectFinancialAnomalies({
      netSalesTnd: 2000,
      grossMarginPct: 18,
      returnLossTnd: 150,
      damageLossTnd: 40,
      operatingExpensesTnd: 300,
      expensesCount: 2,
      unpaidDeliveredCount: 4,
      unpaidDeliveredTnd: 620,
      overduePayablesCount: 1,
      overduePayablesTnd: 1400,
    });
    const ids = anomalies.map((a) => a.id);
    expect(ids).toContain("cod_unpaid");
    expect(ids).toContain("overdue_payables");
    expect(ids).toContain("return_damage_spike");
    expect(ids).toContain("low_gross_margin");
  });

  it("ranks unresolved audit findings by severity and maps domains to admin routes", () => {
    const plan = buildAuditExecutivePlan([
      {
        id: "1",
        domain: "seo",
        title_fr: "Meta courte",
        title_ar: "وصف قصير",
        status: "A_SURVEILLER",
        severity: "mineur",
        recommended_action: "Compléter meta",
        resolution_status: "open",
      },
      {
        id: "2",
        domain: "inventory",
        title_fr: "Stock négatif",
        title_ar: "مخزون سلبي",
        status: "ERREUR",
        severity: "critique",
        recommended_action: "Corriger stock",
        resolution_status: "open",
      },
      {
        id: "3",
        domain: "orders",
        title_fr: "Déjà résolu",
        title_ar: "محلول",
        status: "ERREUR",
        severity: "critique",
        recommended_action: null,
        resolution_status: "resolved",
      },
    ]);
    expect(plan).toHaveLength(2);
    expect(plan[0]!.domain).toBe("inventory");
    expect(plan[0]!.to).toBe("/admin/inventory");
    expect(plan[1]!.to).toBe("/admin/blog");
  });
});

describe("Wave 3 — ERP Chine OCR & Landed Cost Margin Reaction", () => {
  it("parses supplier invoice lines + fees and verifies line sum math", () => {
    const parsed = parseSupplierInvoiceTextLocal(
      [
        "Currency: USD",
        "SKU-100; Sac Cuir; 20; 15.50; 600",
        "SKU-200; Ceinture; 10; 6.00; 200",
        "Freight maritime: 180 USD",
        "Total: 370.00",
      ].join("\n"),
      [
        {
          id: "var-1",
          product_id: "prod-1",
          sku: "SKU-100",
          name_fr: "Sac Cuir Noir",
          weight_grams: 600,
        },
      ],
    );

    expect(parsed.currency).toBe("USD");
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.lines[0]!.matchedVariantId).toBe("var-1");
    expect(parsed.expenses).toHaveLength(1);
    expect(parsed.expenses[0]!.expenseType).toBe("shipping");
    expect(parsed.mathVerified).toBe(true);

    const badMath = verifyExtractedInvoiceMath(parsed.lines, 999);
    expect(badMath.mathVerified).toBe(false);
  });

  it("detects margin erosion after Landed Cost update and computes target price", () => {
    const alerts = evaluateLandedCostMargins(
      [
        {
          productId: "p1",
          sku: "SKU-100",
          productName: "Sac Cuir",
          landedUnitCostTnd: 78,
          sellingPriceTnd: 95,
        },
        {
          productId: "p2",
          sku: "SKU-200",
          productName: "Ceinture",
          landedUnitCostTnd: 20,
          sellingPriceTnd: 55,
        },
      ],
      35,
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.productId).toBe("p1");
    expect(alerts[0]!.suggestedPriceTnd).toBeGreaterThanOrEqual(120);
  });
});

describe("Wave 3 — CRM 360° Consent Gate & Abandoned Cart Summary", () => {
  it("blocks marketing message draft when customer has no opt-in or frequent returns", () => {
    const noConsent = computeCrmNextBestAction({
      name: "Yassine Trabelsi",
      validOrders: 5,
      totalSpentTnd: 950,
      aovTnd: 190,
      cancelledOrReturned: 0,
      daysSinceLastOrder: 75,
      segments: ["vip", "inactive"],
      consent: { whatsapp_opt_in: false, sms_opt_in: false, email_opt_in: false },
    });
    expect(noConsent.churnRisk).toBe("high");
    expect(noConsent.allowedChannel).toBe("none");
    expect(noConsent.draftMessageFr).toBeNull();

    const withConsent = computeCrmNextBestAction({
      name: "Amira Ben Ali",
      validOrders: 4,
      totalSpentTnd: 800,
      aovTnd: 200,
      cancelledOrReturned: 0,
      daysSinceLastOrder: 70,
      segments: ["vip", "inactive"],
      consent: { whatsapp_opt_in: true, sms_opt_in: false, email_opt_in: true },
    });
    expect(withConsent.allowedChannel).toBe("whatsapp");
    expect(withConsent.draftMessageFr).toContain("Amira");
  });

  it("formats real cart items for abandoned cart emails", () => {
    const text = extractCartItemsSummaryText([
      { name_fr: "Robe Lin", qty: 2 },
      { name_fr: "Sac Osier", qty: 1 },
    ]);
    expect(text).toBe("2× Robe Lin, Sac Osier");
    expect(extractCartItemsSummaryText([])).toBe("Vos articles sélectionnés");
  });
});
