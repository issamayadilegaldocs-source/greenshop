import { afterEach, describe, expect, it } from "vitest";
import {
  APP_SETTING_REGISTRY,
  CONFIG_DOMAINS,
  evaluatePriceFloor,
  getAppConfig,
  hydrateAppConfig,
  resetRuntimeAppConfig,
} from "./config-center";
import { computeCodTrustScore } from "./ops/tunisia-ops";
import { computeEarnedPoints, computeRedeemValueTnd } from "./commerce/conversion";
import { clampQty } from "./cart";
import { findCarrierPreset } from "./ops/carrier-adapters";

describe("F-50: centralized configuration registry & 15 configurable business rules", () => {
  afterEach(() => resetRuntimeAppConfig());

  it("covers all 6 §16.1 domains and all 15 previously hardcoded business rules", () => {
    expect(CONFIG_DOMAINS.map((d) => d.id)).toEqual([
      "commerce",
      "clients",
      "croissance",
      "intelligence",
      "technologie",
      "management",
    ]);
    expect(APP_SETTING_REGISTRY.length).toBeGreaterThanOrEqual(25);
  });

  it("applies runtime overrides to COD trust score, loyalty, cart max qty, and carrier fees", () => {
    // Default COD trust score: 1 return = 75 - 40 = 35 (high_risk)
    expect(
      computeCodTrustScore({
        deliveredCount: 0,
        cancelledCount: 0,
        returnedCount: 1,
        isBlacklisted: false,
      }).score,
    ).toBe(35);

    hydrateAppConfig([
      {
        key: "cod.trust_score",
        value: {
          base: 80,
          return_multiplier: 1,
          failed_penalty: 15,
          high_risk_threshold: 40,
          caution_threshold: 70,
        },
      },
      { key: "cart.max_line_qty", value: 12 },
      {
        key: "loyalty.rules",
        value: { points_per_tnd: 2, redeem_step_points: 50, redeem_value_tnd: 5 },
      },
      { key: "carriers.default_fees", value: { default_tnd: 9, aramex_tn_tnd: 11 } },
    ]);

    // Overridden COD trust score: 80 - 15 = 65 (caution)
    const cod = computeCodTrustScore({
      deliveredCount: 0,
      cancelledCount: 0,
      returnedCount: 1,
      isBlacklisted: false,
    });
    expect(cod.score).toBe(65);
    expect(cod.tier).toBe("caution");

    expect(clampQty(25)).toBe(12);
    expect(computeEarnedPoints(100)).toBe(200);
    expect(computeRedeemValueTnd(100)).toBe(10);
    expect(findCarrierPreset("first_delivery")?.defaultFeeTnd).toBe(9);
    expect(findCarrierPreset("aramex_tn")?.defaultFeeTnd).toBe(11);
  });

  it("evaluates F-31 price floor policy: blocks >= 500 DT in block mode, alerts below 500 DT", () => {
    const policy = { trigger_amount_tnd: 500, min_margin_pct: 20, mode: "block" as const };
    // 600 DT sold with 550 DT cost (< 660 min price) -> blocked
    const high = evaluatePriceFloor({ priceTnd: 600, costTnd: 550, policy });
    expect(high.triggered).toBe(true);
    expect(high.action).toBe("block");

    // 40 DT sold with 38 DT cost (< 45.6 min price) -> alert only (below 500 DT trigger)
    const low = evaluatePriceFloor({ priceTnd: 40, costTnd: 38, policy });
    expect(low.triggered).toBe(true);
    expect(low.action).toBe("alert");

    // Healthy margin -> ok
    const ok = evaluatePriceFloor({ priceTnd: 700, costTnd: 500, policy });
    expect(ok.triggered).toBe(false);
    expect(ok.action).toBe("ok");
  });

  it("restores defaults cleanly", () => {
    hydrateAppConfig([{ key: "inventory.low_stock_threshold", value: 9 }]);
    expect(getAppConfig("inventory.low_stock_threshold")).toBe(9);
    resetRuntimeAppConfig();
    expect(getAppConfig("inventory.low_stock_threshold")).toBe(5);
  });
});
