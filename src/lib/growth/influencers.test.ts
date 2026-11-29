import { describe, expect, it } from "vitest";
import { computeInfluencerMetrics, type InfluencerPartner } from "./influencers-api";

describe("influencer commissions calculation", () => {
  const partner: InfluencerPartner = {
    id: "inf-1",
    name: "Ines Style TN",
    handle: "@inesstyle.tn",
    platform: "instagram",
    promo_code: "INES10",
    commission_pct: 12,
    fixed_fee_tnd: 50,
    paid_commission_tnd: 40,
    phone: "+216 20 111 222",
    notes: null,
    is_active: true,
    source: "influencer_partners",
  };

  it("attributes non-cancelled and non-returned orders by promo_code and calculates net due commission in TND", () => {
    const res = computeInfluencerMetrics(partner, [
      { promo_code: "INES10", status: "delivered", total: 200 },
      { promo_code: "ines10", status: "confirmed", total: 100 },
      { promo_code: "INES10", status: "cancelled", total: 500 },
      { promo_code: "INES10", status: "returned", total: 250 },
      { promo_code: "OTHER", status: "delivered", total: 300 },
    ]);

    expect(res.orders_count).toBe(2);
    expect(res.delivered_orders).toBe(1);
    expect(res.gross_revenue_tnd).toBe(300);
    // 12% of 300 = 36 TND + 50 TND fixed = 86 TND earned; minus 40 paid = 46 TND due
    expect(res.commission_earned_tnd).toBe(86);
    expect(res.commission_due_tnd).toBe(46);
    expect(res.tracking_url).toContain("utm_source=instagram");
    expect(res.tracking_url).toContain("utm_campaign=INES10");
  });
});
