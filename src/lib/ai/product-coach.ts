/**
 * Tier-0 Real-time Product Quality & Margin Coach (Admin-only).
 * Runs synchronously at 0ms / 0 USD as the merchant edits ProductForm,
 * and proposes targeted generative quick-fixes only where real gaps exist.
 */

export type ProductCoachInput = {
  nameFr: string;
  nameAr: string;
  categoryId: string;
  brand: string;
  descFr: string;
  descAr: string;
  seoTitleFr: string;
  seoTitleAr: string;
  seoDescFr: string;
  seoDescAr: string;
  weightGrams: number | null;
  imagesCount: number;
  purchaseCostTnd: number | null;
  variants: {
    price: number | null;
    promoPrice: number | null;
    cost: number | null;
    isActive: boolean;
  }[];
};

export type ProductCoachQuickFix = "complete_arabic" | "generate_seo" | "open_writer";

export type ProductCoachIssue = {
  id: string;
  severity: "critical" | "warning" | "tip";
  titleFr: string;
  titleAr: string;
  detailFr: string;
  detailAr: string;
  quickFix?: ProductCoachQuickFix;
};

export type ProductMarginSummary = {
  status: "healthy" | "low" | "critical" | "missing_cost" | "invalid_promo" | "missing_price";
  effectivePriceTnd: number | null;
  costTnd: number | null;
  marginTnd: number | null;
  marginPct: number | null;
};

export type ProductCoachReport = {
  score: number;
  grade: "excellent" | "good" | "needs_work";
  margin: ProductMarginSummary;
  issues: ProductCoachIssue[];
};

function wordCount(s: string): number {
  return (s || "").trim().split(/\s+/).filter(Boolean).length;
}

export function evaluateProductQuality(input: ProductCoachInput): ProductCoachReport {
  let score = 100;
  const issues: ProductCoachIssue[] = [];

  const activeVars = input.variants.filter((v) => v.isActive);
  const sampleVar = activeVars[0] ?? input.variants[0];

  // 1. Price & Promo integrity + Real Margin calculation
  let invalidPromo = false;
  let lowestPrice: number | null = null;
  let refCost: number | null = input.purchaseCostTnd;

  for (const v of activeVars.length ? activeVars : input.variants) {
    if (v.price != null && v.promoPrice != null && v.promoPrice >= v.price) {
      invalidPromo = true;
    }
    const eff =
      v.promoPrice != null && v.price != null && v.promoPrice < v.price ? v.promoPrice : v.price;
    if (eff != null && eff > 0 && (lowestPrice == null || eff < lowestPrice)) {
      lowestPrice = eff;
      if (v.cost != null && v.cost > 0) refCost = v.cost;
    }
  }
  if ((refCost == null || refCost <= 0) && sampleVar?.cost != null && sampleVar.cost > 0) {
    refCost = sampleVar.cost;
  }

  let margin: ProductMarginSummary;
  if (invalidPromo) {
    score -= 25;
    margin = {
      status: "invalid_promo",
      effectivePriceTnd: lowestPrice,
      costTnd: refCost,
      marginTnd: null,
      marginPct: null,
    };
    issues.push({
      id: "invalid_promo",
      severity: "critical",
      titleFr: "Prix promo incohérent",
      titleAr: "سعر ترويجي غير متناسق",
      detailFr: "Le prix promotionnel doit être strictement inférieur au prix normal.",
      detailAr: "يجب أن يكون السعر الترويجي أقل من السعر الأصلي.",
    });
  } else if (lowestPrice == null || lowestPrice <= 0) {
    score -= 20;
    margin = {
      status: "missing_price",
      effectivePriceTnd: null,
      costTnd: refCost,
      marginTnd: null,
      marginPct: null,
    };
  } else if (refCost == null || refCost <= 0) {
    score -= 5;
    margin = {
      status: "missing_cost",
      effectivePriceTnd: lowestPrice,
      costTnd: null,
      marginTnd: null,
      marginPct: null,
    };
    issues.push({
      id: "missing_cost",
      severity: "tip",
      titleFr: "Coût d'achat non renseigné",
      titleAr: "تكلفة الشراء غير مدخلة",
      detailFr: "Renseignez le prix d'achat (privé) pour suivre vos marges et le P&L réel.",
      detailAr: "أدخل سعر الشراء (خاص بالإدارة) لمتابعة الهامش والأرباح الحقيقية.",
    });
  } else {
    const marginTnd = Math.round((lowestPrice - refCost) * 1000) / 1000;
    const marginPct = Math.round((marginTnd / lowestPrice) * 1000) / 10;
    if (marginPct < 20) {
      score -= 22;
      margin = {
        status: "critical",
        effectivePriceTnd: lowestPrice,
        costTnd: refCost,
        marginTnd,
        marginPct,
      };
      issues.push({
        id: "margin_critical",
        severity: "critical",
        titleFr: `Marge critique (${marginPct}%)`,
        titleAr: `هامش ربح حرج (${marginPct}%)`,
        detailFr:
          "En dessous de 20%, les frais COD et retours risquent d'absorber tout le bénéfice.",
        detailAr: "أقل من 20% قد تستهلك مصاريف التوصيل والإرجاع كامل الربح.",
      });
    } else if (marginPct < 35) {
      score -= 10;
      margin = {
        status: "low",
        effectivePriceTnd: lowestPrice,
        costTnd: refCost,
        marginTnd,
        marginPct,
      };
      issues.push({
        id: "margin_low",
        severity: "warning",
        titleFr: `Marge serrée (${marginPct}%)`,
        titleAr: `هامش ربح ضيق (${marginPct}%)`,
        detailFr: "Objectif recommandé : ≥ 35% pour couvrir acquisition Meta Ads et COD.",
        detailAr: "المستهدف الموصى به ≥ 35% لتغطية التسويق والتوصيل.",
      });
    } else {
      margin = {
        status: "healthy",
        effectivePriceTnd: lowestPrice,
        costTnd: refCost,
        marginTnd,
        marginPct,
      };
    }
  }

  // 2. Images check
  if (input.imagesCount === 0) {
    score -= 22;
    issues.push({
      id: "missing_images",
      severity: "critical",
      titleFr: "Aucune photo produit",
      titleAr: "لا توجد صور للمنتج",
      detailFr: "Ajoutez au moins 1 visuel ou utilisez le Studio Photo IA ci-dessus.",
      detailAr: "أضف صورة واحدة على الأقل أو استخدم استوديو الصور الذكي.",
    });
  } else if (input.imagesCount === 1) {
    score -= 4;
    issues.push({
      id: "single_image",
      severity: "tip",
      titleFr: "Une seule photo",
      titleAr: "صورة واحدة فقط",
      detailFr: "Ajouter une vue portée/lifestyle augmente généralement la conversion.",
      detailAr: "إضافة صورة ثانية ترفع نسبة التحويل والمبيعات.",
    });
  }

  // 3. Bilingual FR/AR parity
  const hasFrName = input.nameFr.trim().length >= 2;
  const hasArName = input.nameAr.trim().length >= 2;
  const frWords = wordCount(input.descFr);
  const arWords = wordCount(input.descAr);

  if (hasFrName && (!hasArName || (frWords >= 12 && arWords < 8))) {
    score -= 14;
    issues.push({
      id: "missing_arabic",
      severity: "warning",
      titleFr: "Version arabe (RTL) incomplète",
      titleAr: "النسخة العربية غير مكتملة",
      detailFr: "Complétez le nom et la description arabe pour les clients arabophones et le SEO.",
      detailAr: "أكمل الاسم والوصف بالعربية لتجربة أفضل للحرفاء.",
      quickFix: "complete_arabic",
    });
  }

  // 4. Description richness
  if (frWords < 25) {
    score -= 14;
    issues.push({
      id: "short_desc_fr",
      severity: "warning",
      titleFr: frWords === 0 ? "Description FR absente" : `Description FR courte (${frWords} mots)`,
      titleAr: frWords === 0 ? "الوصف الفرنسي مفقود" : `الوصف الفرنسي قصير (${frWords} كلمة)`,
      detailFr: "Visez 60–160 mots avec caractéristiques concrètes pour réduire les retours.",
      detailAr: "استهدف 60–160 كلمة بخصائص واضحة لتقليل الإرجاع.",
      quickFix: "open_writer",
    });
  }

  // 5. SEO completeness
  if (!input.seoTitleFr.trim() || !input.seoDescFr.trim()) {
    score -= 8;
    issues.push({
      id: "missing_seo",
      severity: "tip",
      titleFr: "Métadonnées SEO manquantes",
      titleAr: "بيانات SEO غير مكتملة",
      detailFr: "Ajoutez Meta Title & Meta Description FR/AR pour améliorer le trafic Google.",
      detailAr: "أضف عنوان ووصف SEO لتحسين الظهور على Google.",
      quickFix: "generate_seo",
    });
  }

  // 6. Weight for China landed cost
  if (input.weightGrams == null || input.weightGrams <= 0) {
    score -= 3;
    issues.push({
      id: "missing_weight",
      severity: "tip",
      titleFr: "Poids unitaire non renseigné",
      titleAr: "الوزن غير محدد",
      detailFr: "Utile pour répartir le fret aérien/maritime dans Imports & Landed Cost.",
      detailAr: "مفيد لتوزيع تكاليف الشحن في الاستيراد.",
    });
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const grade: ProductCoachReport["grade"] =
    finalScore >= 85 ? "excellent" : finalScore >= 60 ? "good" : "needs_work";

  return {
    score: finalScore,
    grade,
    margin,
    issues,
  };
}
