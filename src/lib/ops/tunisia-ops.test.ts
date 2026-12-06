import { describe, expect, it } from "vitest";
import {
  computeCodTrustScore,
  computeTunisianInvoiceTax,
  normalizeTunisianPhone,
} from "./tunisia-ops";

describe("Pack B — Anti-Fake COD Scoring & Tunisian Invoice Tax", () => {
  it("normalizes Tunisian phone numbers cleanly", () => {
    expect(normalizeTunisianPhone("+216 22 123 456")).toBe("22123456");
    expect(normalizeTunisianPhone("00216 98-111-222")).toBe("98111222");
  });

  it("scores COD trust and blocks blacklisted phones", () => {
    expect(
      computeCodTrustScore({
        deliveredCount: 0,
        cancelledCount: 0,
        returnedCount: 0,
        isBlacklisted: true,
        blacklistLevel: "blocked",
      }).tier,
    ).toBe("blocked");

    expect(
      computeCodTrustScore({
        deliveredCount: 3,
        cancelledCount: 0,
        returnedCount: 0,
        isBlacklisted: false,
      }).tier,
    ).toBe("safe");

    expect(
      computeCodTrustScore({
        deliveredCount: 0,
        cancelledCount: 1,
        returnedCount: 1,
        isBlacklisted: false,
      }).tier,
    ).toBe("high_risk");
  });

  it("computes exact Tunisian Invoice HT, VAT 19%, and Timbre Fiscal", () => {
    const res = computeTunisianInvoiceTax({
      totalTtcTnd: 119,
      vatRatePct: 19,
      stampDutyTnd: 1,
    });
    expect(res.baseHtTnd).toBe(100);
    expect(res.vatAmountTnd).toBe(19);
    expect(res.netToPayTnd).toBe(120);

    // F-23: when stamp duty is already included in order total (e.g. 120 DT = 119 TTC + 1 DT stamp)
    const incl = computeTunisianInvoiceTax({
      totalTtcTnd: 120,
      vatRatePct: 19,
      stampDutyTnd: 1,
      stampIncluded: true,
    });
    expect(incl.baseHtTnd).toBe(100);
    expect(incl.vatAmountTnd).toBe(19);
    expect(incl.stampDutyTnd).toBe(1);
    expect(incl.netToPayTnd).toBe(120);
  });
});
