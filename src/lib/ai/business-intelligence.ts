import { roundTnd } from "@/lib/erp/landed-cost";

export type PricingAnalysisInput = {
  productId: string;
  sku: string;
  name: string;
  sellingPriceTnd: number;
  costTnd: number;
  sold30d: number;
  availableStock: number;
  targetMarginPct?: number;
};

export type PricingRecommendation = {
  productId: string;
  sku: string;
  name: string;
  sellingPriceTnd: number;
  costTnd: number;
  marginTnd: number;
  marginPct: number;
  suggestedPriceTnd: number;
  priceDeltaTnd: number;
  status: "healthy" | "low_margin" | "overpriced_slow";
  rationaleFr: string;
  rationaleAr: string;
};

/**
 * Analyzes real unit cost vs selling price and suggests an optimal TND price.
 * Never mutates prices automatically — must go through the Human Approval Queue.
 */
export function analyzeProductPricing(input: PricingAnalysisInput): PricingRecommendation {
  const targetMargin = input.targetMarginPct ?? 40;
  const price = Math.max(0.001, roundTnd(input.sellingPriceTnd));
  const cost = Math.max(0, roundTnd(input.costTnd));
  const marginTnd = roundTnd(price - cost);
  const marginPct = Math.round((marginTnd / price) * 1000) / 10;

  let suggestedPrice = price;
  let status: PricingRecommendation["status"] = "healthy";
  let rationaleFr = "Marge saine et prix aligné avec la rotation.";
  let rationaleAr = "هامش ربح صحي وسعر متوازن مع سرعة البيع.";

  if (cost > 0 && marginPct < targetMargin) {
    // Target margin formula: price = cost / (1 - targetMargin)
    const rawTarget = cost / (1 - targetMargin / 100);
    suggestedPrice = Math.max(price, Math.ceil(rawTarget));
    status = "low_margin";
    rationaleFr = `Marge actuelle (${marginPct}%) inférieure à l'objectif (${targetMargin}%). Hausse suggérée à ${suggestedPrice} DT pour protéger la rentabilité COD.`;
    rationaleAr = `الهامش الحالي (${marginPct}%) أقل من الهدف (${targetMargin}%). يُقترح التعديل إلى ${suggestedPrice} د.ت لحماية الربحية.`;
  } else if (input.sold30d === 0 && input.availableStock >= 15 && marginPct >= 55) {
    // Dead stock with comfortable margin -> suggest 10% promotional price adjustment
    suggestedPrice = Math.max(Math.ceil(cost * 1.35), Math.round(price * 0.9));
    status = "overpriced_slow";
    rationaleFr = `Rotation nulle sur 30j avec ${input.availableStock} unités en stock et forte marge (${marginPct}%). Baisse tactique de -10% suggérée pour accélérer l'écoulement.`;
    rationaleAr = `مبيعات ضعيفة خلال 30 يوماً مع مخزون ${input.availableStock} وهامش مرتفع (${marginPct}%). يُقترح تخفيض 10% لتسريع البيع.`;
  }

  return {
    productId: input.productId,
    sku: input.sku,
    name: input.name,
    sellingPriceTnd: price,
    costTnd: cost,
    marginTnd,
    marginPct,
    suggestedPriceTnd: roundTnd(suggestedPrice),
    priceDeltaTnd: roundTnd(suggestedPrice - price),
    status,
    rationaleFr,
    rationaleAr,
  };
}

export type DemandForecastInput = {
  productId: string;
  variantId?: string | undefined;
  sku: string;
  name: string;
  sold30d: number;
  sold7d?: number | undefined;
  available: number;
  incomingQty?: number | undefined;
  costTnd?: number | undefined;
  weightGrams?: number | undefined;
  leadTimeDays: number;
};

export type DemandForecastRow = {
  productId: string;
  variantId?: string | undefined;
  sku: string;
  name: string;
  sold30d: number;
  forecastNext30d: number;
  forecastNext60d: number;
  available: number;
  incomingQty: number;
  daysOfCover: number | null;
  effectiveCoverDays: number | null;
  trend: "accelerating" | "steady" | "slowing";
  recommendedPoQty: number;
  costTnd: number;
  weightGrams: number;
  risk: "critical" | "warning" | "healthy" | "dead_stock";
  confidence: "high" | "medium" | "low";
};

export function computeDemandForecast(input: DemandForecastInput): DemandForecastRow {
  const daily30 = input.sold30d / 30;
  const incomingQty = Math.max(0, Math.floor(input.incomingQty ?? 0));
  const daily7 = input.sold7d != null ? input.sold7d / 7 : daily30;

  let trend: DemandForecastRow["trend"] = "steady";
  let multiplier = 1.1;
  if (input.sold7d != null && daily30 > 0) {
    if (daily7 >= daily30 * 1.25) {
      trend = "accelerating";
      multiplier = 1.25;
    } else if (daily7 <= daily30 * 0.7) {
      trend = "slowing";
      multiplier = 0.9;
    }
  }

  const forecastNext30d =
    input.sold30d > 0
      ? Math.ceil(input.sold30d * multiplier)
      : input.sold7d != null && input.sold7d > 0
        ? Math.ceil(input.sold7d * 4)
        : 0;
  const forecastNext60d = forecastNext30d * 2;
  const effectiveDaily = forecastNext30d > 0 ? forecastNext30d / 30 : daily30;
  const daysOfCover = daily30 > 0 ? Math.round((input.available / daily30) * 10) / 10 : null;
  const effectiveCoverDays =
    effectiveDaily > 0
      ? Math.round(((input.available + incomingQty) / effectiveDaily) * 10) / 10
      : null;

  const coverCheck = effectiveCoverDays ?? daysOfCover;

  let risk: DemandForecastRow["risk"] = "healthy";
  if (input.sold30d === 0 && (input.sold7d ?? 0) === 0 && input.available >= 10) {
    risk = "dead_stock";
  } else if (coverCheck != null && coverCheck <= input.leadTimeDays) {
    risk = "critical";
  } else if (coverCheck != null && coverCheck <= input.leadTimeDays * 1.6) {
    risk = "warning";
  } else if (input.available + incomingQty <= 3) {
    risk = "warning";
  }

  const targetBuffer = Math.ceil(forecastNext30d * 1.15);
  const netGap = targetBuffer - (input.available + incomingQty);
  const recommendedPoQty =
    (risk === "critical" || risk === "warning") && netGap > 0 ? Math.max(10, netGap) : 0;

  const confidence: DemandForecastRow["confidence"] =
    input.sold30d >= 10 ? "high" : input.sold30d >= 3 ? "medium" : "low";

  return {
    productId: input.productId,
    ...(input.variantId ? { variantId: input.variantId } : {}),
    sku: input.sku,
    name: input.name,
    sold30d: input.sold30d,
    forecastNext30d,
    forecastNext60d,
    available: input.available,
    incomingQty,
    daysOfCover,
    effectiveCoverDays,
    trend,
    recommendedPoQty,
    costTnd: Math.max(0, roundTnd(input.costTnd ?? 0)),
    weightGrams: Math.max(0, Math.floor(input.weightGrams ?? 400)),
    risk,
    confidence,
  };
}
