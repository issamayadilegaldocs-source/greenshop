import { roundTnd } from "@/lib/erp/landed-cost";

export type AdPerformanceInput = {
  spendTnd: number;
  revenueTnd: number;
  impressions: number;
  clicks: number;
  conversions: number;
};

export function computeCampaignKpis(input: AdPerformanceInput) {
  const spend = Math.max(0, input.spendTnd);
  const rev = Math.max(0, input.revenueTnd);
  const imp = Math.max(0, input.impressions);
  const clicks = Math.max(0, input.clicks);
  const conv = Math.max(0, input.conversions);

  return {
    roas: spend > 0 ? Math.round((rev / spend) * 100) / 100 : 0,
    ctrPct: imp > 0 ? Math.round((clicks / imp) * 10000) / 100 : 0,
    cpcTnd: clicks > 0 ? roundTnd(spend / clicks) : 0,
    cpmTnd: imp > 0 ? roundTnd((spend / imp) * 1000) : 0,
    cacTnd: conv > 0 ? roundTnd(spend / conv) : 0,
    conversionRatePct: clicks > 0 ? Math.round((conv / clicks) * 10000) / 100 : 0,
  };
}
