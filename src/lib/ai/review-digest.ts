export type DigestibleReview = {
  rating: number;
  comment: string | null;
  is_verified?: boolean | null;
};

export type ReviewDigest = {
  source: "openai" | "local_extractor";
  reviewCount: number;
  verifiedCount: number;
  averageRating: number;
  headlineFr: string;
  headlineAr: string;
  prosFr: string[];
  prosAr: string[];
  watchoutsFr: string[];
  watchoutsAr: string[];
  sizingHintFr: string | null;
  sizingHintAr: string | null;
};

type ThemeRule = {
  key: string;
  patterns: RegExp[];
  proFr: string;
  proAr: string;
  conFr: string;
  conAr: string;
};

const THEME_RULES: readonly ThemeRule[] = [
  {
    key: "quality",
    patterns: [
      /\b(qualit[eé]|tissu|mati[eè]re|finition|couture|solide|impeccable|top|parfait|magnifique|superbe|beau|belle)\b/i,
      /(جودة|قماش|خامة|ممتاز|رائع|جميل|متقن|هايل|مزيان|طيارة)/,
    ],
    proFr: "Qualité et finitions appréciées par les clients",
    proAr: "جودة وتشطيب نالا استحسان الحرفاء",
    conFr: "Quelques remarques sur la matière ou les finitions",
    conAr: "بعض الملاحظات حول الخامة أو التشطيب",
  },
  {
    key: "delivery",
    patterns: [
      /\b(livraison|rapide|colis|re[çc]u|exp[eé]dition|livreur|emballage|d[eé]lai)\b/i,
      /(توصيل|سريع|طرد|استلام|تغليف|تأخير|وصل)/,
    ],
    proFr: "Livraison jugée rapide et colis soigné",
    proAr: "توصيل سريع وتغليف جيد",
    conFr: "Délai de livraison ou emballage perfectible sur certains avis",
    conAr: "بعض الملاحظات حول مدة التوصيل أو التغليف",
  },
  {
    key: "comfort",
    patterns: [
      /\b(confort|confortable|l[eé]ger|agr[eé]able|doux|pratique|facile)\b/i,
      /(مريح|خفيف|ناعم|عملي|سهل)/,
    ],
    proFr: "Confortable et agréable à utiliser au quotidien",
    proAr: "مريح وعملي للاستعمال اليومي",
    conFr: "Confort jugé moyen par quelques clients",
    conAr: "ملاحظات متباينة حول الراحة",
  },
  {
    key: "conformity",
    patterns: [
      /\b(conforme|photo|couleur|identique|exactement|comme sur)\b/i,
      /(مطابق|نفس الصورة|اللون|تماما|مختلف)/,
    ],
    proFr: "Fidèle aux photos et à la description",
    proAr: "مطابق للصور والوصف",
    conFr: "Légère différence perçue sur la teinte ou le rendu",
    conAr: "اختلاف بسيط ملحوظ في اللون أو الشكل",
  },
  {
    key: "value",
    patterns: [
      /\b(prix|rapport qualit[eé]|abordable|cher|ch[eè]re|promo|vaut)\b/i,
      /(سعر|ثمن|غالي|مناسب|يستاهل)/,
    ],
    proFr: "Bon rapport qualité-prix mentionné",
    proAr: "قيمة جيدة مقابل السعر",
    conFr: "Prix jugé un peu élevé par certains acheteurs",
    conAr: "اعتبر بعض الحرفاء السعر مرتفعاً قليلاً",
  },
];

const SIZE_SMALL_RE =
  /\b(taille(?:nt)?\s+(?:un\s+peu\s+)?petit|trop\s+petit|serr[eé]|prendre\s+(?:une\s+)?taille\s+au[\s-]dessus)\b|(مقاس\s*صغير|ضيق|أصغر\s*من)/i;
const SIZE_LARGE_RE =
  /\b(taille(?:nt)?\s+(?:un\s+peu\s+)?grand|trop\s+grand|large|prendre\s+(?:une\s+)?taille\s+en[\s-]dessous)\b|(مقاس\s*كبير|واسع|أكبر\s*من)/i;
const SIZE_TRUE_RE =
  /\b(taille\s+(?:bien|normalement|parfaitement|correctement)|bonne\s+taille|exacte)\b|(مقاس\s*مضبوط|مناسب\s*تماما|قد\s*القد)/i;

/**
 * Deterministic Tier-0 bilingual review digest.
 * Only activates with >= 3 reviews so we never over-generalize 1-2 opinions.
 */
export function buildLocalReviewDigest(reviews: readonly DigestibleReview[]): ReviewDigest | null {
  if (reviews.length < 3) return null;

  const reviewCount = reviews.length;
  const verifiedCount = reviews.filter((r) => Boolean(r.is_verified)).length;
  const sum = reviews.reduce((acc, r) => acc + Math.max(1, Math.min(5, Number(r.rating) || 0)), 0);
  const averageRating = Math.round((sum / reviewCount) * 10) / 10;

  const posScores = new Map<string, number>();
  const negScores = new Map<string, number>();
  let smallHits = 0;
  let largeHits = 0;
  let trueHits = 0;

  for (const r of reviews) {
    const text = (r.comment ?? "").trim();
    if (!text) continue;
    const isPositive = r.rating >= 4;
    const isNegative = r.rating <= 3;

    if (SIZE_SMALL_RE.test(text)) smallHits += 1;
    if (SIZE_LARGE_RE.test(text)) largeHits += 1;
    if (SIZE_TRUE_RE.test(text)) trueHits += 1;

    for (const rule of THEME_RULES) {
      if (rule.patterns.some((re) => re.test(text))) {
        if (isPositive) posScores.set(rule.key, (posScores.get(rule.key) ?? 0) + 1);
        if (isNegative) negScores.set(rule.key, (negScores.get(rule.key) ?? 0) + 1);
      }
    }
  }

  const topPos = [...posScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => THEME_RULES.find((r) => r.key === k)!)
    .filter(Boolean);

  const topNeg = [...negScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k]) => THEME_RULES.find((r) => r.key === k)!)
    .filter(Boolean);

  const prosFr = topPos.map((r) => r.proFr);
  const prosAr = topPos.map((r) => r.proAr);
  const watchoutsFr = topNeg.map((r) => r.conFr);
  const watchoutsAr = topNeg.map((r) => r.conAr);

  const highCount = reviews.filter((r) => r.rating >= 4).length;
  const lowCount = reviews.filter((r) => r.rating <= 2).length;
  const satisfactionPct = Math.round((highCount / reviewCount) * 100);

  if (prosFr.length === 0 && highCount > 0) {
    prosFr.push(`${satisfactionPct}% des clients recommandent cet article (4★ et 5★)`);
    prosAr.push(`${satisfactionPct}% من الحرفاء يوصون بهذا المنتج (4★ و5★)`);
  }
  if (watchoutsFr.length === 0 && lowCount > 0) {
    watchoutsFr.push(
      `${lowCount} avis plus réservé${lowCount > 1 ? "s" : ""} — consultez les commentaires détaillés ci-dessous`,
    );
    watchoutsAr.push(`يوجد ${lowCount} تقييم متحفّظ — راجع التعليقات المفصلة أدناه`);
  }

  let sizingHintFr: string | null = null;
  let sizingHintAr: string | null = null;
  if (smallHits > largeHits && smallHits >= 1) {
    sizingHintFr =
      "Plusieurs clients indiquent qu'il taille petit : envisagez la taille au-dessus.";
    sizingHintAr = "أشار عدة حرفاء أن المقاس صغير قليلاً: يُنصح باختيار مقاس أكبر.";
  } else if (largeHits > smallHits && largeHits >= 1) {
    sizingHintFr =
      "Plusieurs clients indiquent qu'il taille grand : envisagez une taille en dessous.";
    sizingHintAr = "أشار عدة حرفاء أن المقاس كبير قليلاً: يُنصح باختيار مقاس أصغر.";
  } else if (trueHits >= 1) {
    sizingHintFr = "Taille conforme selon les retours clients.";
    sizingHintAr = "المقاس مضبوط ومطابق حسب آراء الحرفاء.";
  }

  const headlineFr =
    averageRating >= 4.5
      ? `Très apprécié (${averageRating.toFixed(1)}/5 sur ${reviewCount} avis)`
      : averageRating >= 3.8
        ? `Retours globalement positifs (${averageRating.toFixed(1)}/5 sur ${reviewCount} avis)`
        : `Avis partagés (${averageRating.toFixed(1)}/5 sur ${reviewCount} avis)`;

  const headlineAr =
    averageRating >= 4.5
      ? `تقييم ممتاز (${averageRating.toFixed(1)}/5 من ${reviewCount} تقييمات)`
      : averageRating >= 3.8
        ? `انطباعات إيجابية عموماً (${averageRating.toFixed(1)}/5 من ${reviewCount} تقييمات)`
        : `آراء متباينة (${averageRating.toFixed(1)}/5 من ${reviewCount} تقييمات)`;

  return {
    source: "local_extractor",
    reviewCount,
    verifiedCount,
    averageRating,
    headlineFr,
    headlineAr,
    prosFr,
    prosAr,
    watchoutsFr,
    watchoutsAr,
    sizingHintFr,
    sizingHintAr,
  };
}
