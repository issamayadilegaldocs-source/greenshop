import type { SocialGoal } from "../ai-social.schema";

export type SocialCandidateInput = {
  productId: string;
  slug: string;
  nameFr: string;
  nameAr: string | null;
  priceTnd: number;
  promoPriceTnd: number | null;
  costTnd: number;
  availableStock: number;
  sold30d: number;
  daysSinceCreated: number;
  hasImage: boolean;
};

/**
 * Safe public/staff DTO returned to the UI — NEVER contains raw purchase cost or exact COGS!
 */
export type SocialProductRecommendation = {
  productId: string;
  slug: string;
  nameFr: string;
  nameAr: string | null;
  availableStock: number;
  sold30d: number;
  recommendedGoal: SocialGoal;
  badgeFr: string;
  badgeAr: string;
  reasonFr: string;
  reasonAr: string;
  score: number;
};

export type SocialAbHook = {
  id: "A" | "B" | "C";
  angleFr: string;
  angleAr: string;
  hookText: string;
  videoHeadline: string;
};

/**
 * Ranks catalog products for weekly social media promotion based on:
 * 1) Real available stock (never recommend out-of-stock or < 3 units items for ad spend!)
 * 2) Healthy gross margin (avoids burning ad budget on razor-thin margins)
 * 3) Velocity profile: best-sellers to scale vs high-stock slow movers to clear vs fresh launches
 * Zero cost numbers are leaked in the output DTO.
 */
export function rankProductsForSocialPromotion(
  candidates: readonly SocialCandidateInput[],
  limit = 4,
): SocialProductRecommendation[] {
  const results: SocialProductRecommendation[] = [];

  for (const c of candidates) {
    // Never spend ad money on out-of-stock or nearly exhausted SKUs
    if (c.availableStock < 3) continue;

    const effPrice =
      c.promoPriceTnd != null && c.promoPriceTnd > 0 && c.promoPriceTnd < c.priceTnd
        ? c.promoPriceTnd
        : c.priceTnd;
    if (effPrice <= 0) continue;

    const hasKnownCost = c.costTnd > 0;
    const marginPct = hasKnownCost ? ((effPrice - c.costTnd) / effPrice) * 100 : 42;
    // Skip negative or ultra-low margin products (< 18%) so marketing doesn't lose money
    if (hasKnownCost && marginPct < 18) continue;

    let score = 0;
    let recommendedGoal: SocialGoal = "storytelling";
    let badgeFr = "Fort potentiel";
    let badgeAr = "إمكانيات عالية";
    let reasonFr = `${c.availableStock} en stock · marge saine pour sponsoriser`;
    let reasonAr = `${c.availableStock} في المخزون · مناسب للإعلانات الممولة`;

    if (c.sold30d >= 5 && c.availableStock >= 8) {
      // Proven winner in stock -> scale Meta Ads
      score = 75 + Math.min(20, c.sold30d * 2) + (marginPct >= 40 ? 10 : 0);
      recommendedGoal = "storytelling";
      badgeFr = "Best-seller rentable";
      badgeAr = "الأكثر مبيعاً";
      reasonFr = `${c.sold30d} ventes/30j · ${c.availableStock} en stock prêt à scaler`;
      reasonAr = `${c.sold30d} مبيعات/30ي · ${c.availableStock} قطعة جاهزة للتوسيع`;
    } else if (c.availableStock >= 15 && c.sold30d <= 2 && marginPct >= 35) {
      // High stock + slow rotation + strong margin cushion -> tactical flash promo
      score = 70 + Math.min(20, c.availableStock / 2);
      recommendedGoal = "flash_sale";
      badgeFr = "Déstockage tactique";
      badgeAr = "تنشيط المخزون";
      reasonFr = `Stock élevé (${c.availableStock} u.) à rotation lente · idéal vente flash`;
      reasonAr = `مخزون مرتفع (${c.availableStock}) · مثالي لعرض سريع`;
    } else if (c.daysSinceCreated <= 21 && c.availableStock >= 5) {
      // New arrival with stock
      score = 65 + (c.hasImage ? 10 : 0);
      recommendedGoal = "launch";
      badgeFr = "Nouveauté à lancer";
      badgeAr = "وصل حديثاً";
      reasonFr = `Ajouté récemment · ${c.availableStock} pièces disponibles`;
      reasonAr = `مضاف حديثاً · ${c.availableStock} قطعة متوفرة`;
    } else {
      score = 45 + Math.min(15, c.availableStock) + (marginPct >= 40 ? 10 : 0);
      recommendedGoal = c.availableStock <= 6 ? "retargeting" : "flash_sale";
      badgeFr = c.availableStock <= 6 ? "Dernières pièces" : "À pousser";
      badgeAr = c.availableStock <= 6 ? "آخر القطع" : "مقترح للترويج";
    }

    if (c.hasImage) score += 8;

    results.push({
      productId: c.productId,
      slug: c.slug,
      nameFr: c.nameFr,
      nameAr: c.nameAr,
      availableStock: c.availableStock,
      sold30d: c.sold30d,
      recommendedGoal,
      badgeFr,
      badgeAr,
      reasonFr,
      reasonAr,
      score: Math.round(score),
    });
  }

  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Generates 3 A/B ad hooks (FR direct, Derja tunisienne chic, Modern Arabic) for split-testing Meta Ads & Reels.
 */
export function buildSocialAbHooks(params: {
  productNameFr: string;
  productNameAr?: string | null;
  priceTnd: number;
  promoPriceTnd?: number | null;
}): SocialAbHook[] {
  const effPrice =
    params.promoPriceTnd != null &&
    params.promoPriceTnd > 0 &&
    params.promoPriceTnd < params.priceTnd
      ? params.promoPriceTnd
      : params.priceTnd;
  const priceStr = `${effPrice.toFixed(effPrice % 1 === 0 ? 0 : 3).replace(".", ",")} DT`;
  const pct =
    params.promoPriceTnd != null &&
    params.promoPriceTnd > 0 &&
    params.promoPriceTnd < params.priceTnd &&
    params.priceTnd > 0
      ? Math.round(((params.priceTnd - params.promoPriceTnd) / params.priceTnd) * 100)
      : null;
  const nameAr = params.productNameAr?.trim() || params.productNameFr;

  return [
    {
      id: "A",
      angleFr: "Hook A — Offre directe & COD (FR)",
      angleAr: "الخطاف A — عرض مباشر والدفع عند الاستلام (FR)",
      hookText: pct
        ? `⚡ -${pct}% sur ${params.productNameFr} (${priceStr}) — Livraison 24 gouvernorats & paiement à la réception !`
        : `🔥 ${params.productNameFr} à ${priceStr} — Commandez sans carte, payez à la livraison partout en Tunisie !`,
      videoHeadline: pct
        ? `-${pct}% • ${params.productNameFr}`.slice(0, 52)
        : `${params.productNameFr} • ${priceStr}`.slice(0, 52),
    },
    {
      id: "B",
      angleFr: "Hook B — Proximité Derja tunisienne",
      angleAr: "الخطاف B — دارجة تونسية قريبة ومقنعة",
      hookText: pct
        ? `✨ الكاليتي الي تلوج عليها في ${params.productNameFr} اليوم بـ ${priceStr} برك (-${pct}%)! التوصيل لباب الدار والخلاص كي تستلم 📦`
        : `🌿 ${params.productNameFr} متوفر توا بـ ${priceStr}! كاليتي مضمونة، توصيل لـ 24 ولاية والخلاص عند الاستلام 🤝`,
      videoHeadline: `${params.productNameFr} بـ ${priceStr}`.slice(0, 52),
    },
    {
      id: "C",
      angleFr: "Hook C — Élégance & Rareté (Arabe)",
      angleAr: "الخطاف C — أناقة وكمية محدودة (عربي)",
      hookText: `✨ اختاري التميز مع ${nameAr} بسعر ${effPrice} د.ت — كمية محدودة في المخزون وتوصيل سريع لكامل تراب الجمهورية.`,
      videoHeadline: `كمية محدودة: ${nameAr}`.slice(0, 52),
    },
  ];
}
