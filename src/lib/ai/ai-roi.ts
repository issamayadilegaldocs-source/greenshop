export type UsageLogMetricInput = {
  feature: string;
  provider: string;
  tokens_used: number;
  estimated_cost_usd: number;
  latency_ms?: number | null;
  cache_hit?: boolean | null;
  outcome?: string | null;
  created_at: string;
};

export type FeedbackMetricInput = {
  feature: string;
  surface: string;
  rating: "up" | "down" | string;
  edited_before_apply?: boolean | null;
  created_at: string;
};

export type FeatureQualityRow = {
  feature: string;
  requests: number;
  costUsd: number;
  avgLatencyMs: number;
  upCount: number;
  downCount: number;
  acceptancePct: number | null;
  needsReview: boolean;
};

export type AiRoiDashboardSummary = {
  totalRequests: number;
  monthlyCostUsd: number;
  avgLatencyMs: number;
  cacheHitRatePct: number;
  fallbackRatePct: number;
  totalFeedbackCount: number;
  overallAcceptancePct: number | null;
  flaggedFeaturesCount: number;
  byFeature: FeatureQualityRow[];
};

/**
 * Aggregates FinOps cost, latency, cache hit rate, and human 👍/👎 acceptance per AI module.
 * Automatically flags any module whose approval rate drops below 50% (with >= 2 votes) per PRD §10.
 */
export function computeAiRoiAndQualityMetrics(params: {
  usageLogs: readonly UsageLogMetricInput[];
  feedbackRows: readonly FeedbackMetricInput[];
  now?: Date;
}): AiRoiDashboardSummary {
  const now = params.now ?? new Date();
  const monthPrefix = now.toISOString().slice(0, 7); // YYYY-MM

  let monthlyCostUsd = 0;
  let latencySum = 0;
  let latencyCount = 0;
  let cacheHits = 0;
  let fallbacks = 0;

  const map = new Map<
    string,
    {
      requests: number;
      costUsd: number;
      latencySum: number;
      latencyCount: number;
      upCount: number;
      downCount: number;
    }
  >();

  function ensureFeature(feature: string) {
    const key = feature || "unknown";
    let entry = map.get(key);
    if (!entry) {
      entry = {
        requests: 0,
        costUsd: 0,
        latencySum: 0,
        latencyCount: 0,
        upCount: 0,
        downCount: 0,
      };
      map.set(key, entry);
    }
    return entry;
  }

  for (const log of params.usageLogs) {
    const entry = ensureFeature(log.feature);
    entry.requests += 1;
    const cost = Math.max(0, Number(log.estimated_cost_usd || 0));
    entry.costUsd += cost;
    if ((log.created_at || "").startsWith(monthPrefix)) {
      monthlyCostUsd += cost;
    }
    const lat = Number(log.latency_ms ?? 0);
    if (lat > 0) {
      latencySum += lat;
      latencyCount += 1;
      entry.latencySum += lat;
      entry.latencyCount += 1;
    }
    if (log.cache_hit) cacheHits += 1;
    if (log.outcome === "fallback") fallbacks += 1;
  }

  let totalUp = 0;
  let totalDown = 0;

  for (const fb of params.feedbackRows) {
    const entry = ensureFeature(fb.feature);
    if (fb.rating === "up") {
      entry.upCount += 1;
      totalUp += 1;
    } else if (fb.rating === "down") {
      entry.downCount += 1;
      totalDown += 1;
    }
  }

  const totalRequests = params.usageLogs.length;
  const totalFeedbackCount = totalUp + totalDown;

  const byFeature: FeatureQualityRow[] = Array.from(map.entries())
    .map(([feature, v]) => {
      const votes = v.upCount + v.downCount;
      const acceptancePct = votes > 0 ? Math.round((v.upCount / votes) * 1000) / 10 : null;
      const needsReview = votes >= 2 && acceptancePct !== null && acceptancePct < 50;
      return {
        feature,
        requests: v.requests,
        costUsd: Math.round(v.costUsd * 10000) / 10000,
        avgLatencyMs: v.latencyCount > 0 ? Math.round(v.latencySum / v.latencyCount) : 0,
        upCount: v.upCount,
        downCount: v.downCount,
        acceptancePct,
        needsReview,
      };
    })
    .sort((a, b) => {
      if (a.needsReview !== b.needsReview) return a.needsReview ? -1 : 1;
      return b.requests - a.requests || b.downCount - a.downCount;
    });

  return {
    totalRequests,
    monthlyCostUsd: Math.round(monthlyCostUsd * 10000) / 10000,
    avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
    cacheHitRatePct: totalRequests > 0 ? Math.round((cacheHits / totalRequests) * 1000) / 10 : 0,
    fallbackRatePct: totalRequests > 0 ? Math.round((fallbacks / totalRequests) * 1000) / 10 : 0,
    totalFeedbackCount,
    overallAcceptancePct:
      totalFeedbackCount > 0 ? Math.round((totalUp / totalFeedbackCount) * 1000) / 10 : null,
    flaggedFeaturesCount: byFeature.filter((f) => f.needsReview).length,
    byFeature,
  };
}
