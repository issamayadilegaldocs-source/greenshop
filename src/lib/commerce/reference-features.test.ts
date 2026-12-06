import { describe, expect, it } from "vitest";
import {
  computeExpressDispatchPromise,
  computeInstallmentSchedule,
  formatPromoBadge,
  resolveB2bPrice,
} from "./reference-features";

describe("Lot 4 reference features (F-53, F-54, F-56, F-61)", () => {
  it("F-53: computes same-day dispatch before cut-off and next working day after cut-off", () => {
    // Monday 2026-12-07 at 10:00 UTC = 11:00 Tunis (< 15h cutoff)
    const before = computeExpressDispatchPromise({
      now: new Date("2026-12-07T10:00:00Z"),
      cutoffHourTunis: 15,
      workingDays: [1, 2, 3, 4, 5, 6],
      mode: "express",
      baseFeeTnd: 7,
      expressSurchargeTnd: 5,
      subtotalTnd: 100,
      expressFreeThresholdTnd: 250,
    });
    expect(before.isSameDayDispatch).toBe(true);
    expect(before.dispatchDateIso).toBe("2026-12-07");
    expect(before.feeTnd).toBe(12);

    // Saturday 2026-12-05 at 16:00 UTC = 17:00 Tunis (> 15h cutoff, Sunday off -> Monday 2026-12-07)
    const after = computeExpressDispatchPromise({
      now: new Date("2026-12-05T16:00:00Z"),
      cutoffHourTunis: 15,
      workingDays: [1, 2, 3, 4, 5, 6],
      mode: "express",
      baseFeeTnd: 7,
      expressSurchargeTnd: 5,
      subtotalTnd: 300,
      expressFreeThresholdTnd: 250,
    });
    expect(after.isSameDayDispatch).toBe(false);
    expect(after.dispatchDateIso).toBe("2026-12-07");
    expect(after.feeTnd).toBe(0); // above express free threshold
  });

  it("F-54: computes exact installment schedule at 0% and non-zero annual rate", () => {
    const zero = computeInstallmentSchedule({ priceTnd: 600, months: 6, annualRatePct: 0 });
    expect(zero.monthlyTnd).toBe(100);
    expect(zero.interestTnd).toBe(0);

    const bank = computeInstallmentSchedule({ priceTnd: 1200, months: 12, annualRatePct: 12 });
    expect(bank.monthlyTnd).toBeGreaterThan(100);
    expect(bank.totalTnd).toBeGreaterThan(1200);
    expect(bank.interestTnd).toBeGreaterThan(0);
  });

  it("F-56: resolves B2B unit price with custom override priority over global discount %", () => {
    expect(resolveB2bPrice({ publicPriceTnd: 200, discountPct: 15 })).toBe(170);
    expect(resolveB2bPrice({ publicPriceTnd: 200, discountPct: 15, customPriceTnd: 155.5 })).toBe(
      155.5,
    );
  });

  it("F-61: formats promo badge as percent or TND amount", () => {
    expect(
      formatPromoBadge({ priceTnd: 200, promoPriceTnd: 150, format: "percent", locale: "fr" }),
    ).toBe("-25%");
    expect(
      formatPromoBadge({ priceTnd: 200, promoPriceTnd: 150, format: "amount", locale: "fr" }),
    ).toBe("-50.000 DT");
    expect(
      formatPromoBadge({ priceTnd: 200, promoPriceTnd: 150, format: "amount", locale: "ar" }),
    ).toBe("-50.000 د.ت");
  });
});
