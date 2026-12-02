/**
 * Tier-0 / Tier-1 Tunisian E-Commerce Search Intelligence Engine.
 * Understands French, Modern Standard Arabic, Tunisian Derja & Arabizi,
 * tolerates typos, and extracts structured shopping intents (budget, promo, size, color)
 * in < 5ms with zero LLM cost.
 */

export type SmartSearchIntent = {
  raw: string;
  normalized: string;
  tokens: string[];
  expandedTerms: string[];
  matchedSynonyms: { from: string; to: string }[];
  minPrice: number | null;
  maxPrice: number | null;
  onSale: boolean;
  inStockOnly: boolean;
  sizeHint: string | null;
  colorHints: string[];
  isArabic: boolean;
  hasIntentSignals: boolean;
};

/** Normalize French diacritics, Arabic orthography variants & casing. */
export function normalizeMultilingualText(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u064B-\u065F\u0670]/g, "") // Arabic harakat
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .toLowerCase()
    .trim();
}

export function containsArabicScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

/** Canonical synonym map: Tunisian Derja / Arabizi / Arabic / common typos -> French catalog roots. */
const SYNONYM_GROUPS: ReadonlyArray<{
  triggers: readonly string[];
  targets: readonly string[];
  label: string;
}> = [
  {
    triggers: [
      "sabbat",
      "sebbat",
      "sabat",
      "sobbat",
      "spadri",
      "spadry",
      "baskette",
      "chausure",
      "chausures",
      "صباط",
      "حذاء",
      "احذيه",
      "سبادري",
    ],
    targets: ["chaussure", "basket", "sneaker", "sandale", "botte", "mocassin"],
    label: "chaussures",
  },
  {
    triggers: [
      "kabbout",
      "kabbot",
      "kabout",
      "cabot",
      "manto",
      "blouzon",
      "جاكيت",
      "معطف",
      "كبوط",
      "ستره",
      "ستر",
    ],
    targets: ["veste", "manteau", "blouson", "parka", "sweat"],
    label: "vestes & manteaux",
  },
  {
    triggers: ["roba", "rouba", "rob", "فستان", "فساتين", "قفطان", "كسوه"],
    targets: ["robe"],
    label: "robes",
  },
  {
    triggers: [
      "maryoul",
      "marioul",
      "meryoul",
      "tshirt",
      "t-shirt",
      "ticheurt",
      "camisa",
      "9amis",
      "qamis",
      "souf",
      "trikou",
      "مريول",
      "قميص",
      "تيشيرت",
      "بلوزه",
      "صوف",
      "تريكو",
    ],
    targets: ["t-shirt", "chemise", "blouse", "sweat", "pull", "polo"],
    label: "hauts & chemises",
  },
  {
    triggers: ["serwel", "serwal", "sarwel", "pantalon", "djin", "jeen", "سروال", "بنطلون", "جينز"],
    targets: ["pantalon", "jean", "jogger", "short"],
    label: "pantalons & jeans",
  },
  {
    triggers: [
      "sak",
      "sakk",
      "chanta",
      "shanta",
      "cartable",
      "kartaba",
      "9artaba",
      "حقيبه",
      "شنطه",
      "ساك",
      "قرطبه",
    ],
    targets: ["sac", "pochette", "cabas", "bandouliere"],
    label: "sacs",
  },
  {
    triggers: [
      "lunette",
      "lunettes",
      "chamsia",
      "chamssiya",
      "mdhalla",
      "نظاره",
      "نظارات",
      "شمسيه",
    ],
    targets: ["lunettes", "solaire", "accessoire"],
    label: "lunettes",
  },
  {
    triggers: ["monguela", "mongala", "menguela", "montr", "ساعه", "منقاله"],
    targets: ["montre"],
    label: "montres",
  },
  {
    triggers: ["riha", "ri7a", "parfin", "parfun", "عطر", "عطور", "ريحه", "برفان"],
    targets: ["parfum", "ambre", "brume", "eau"],
    label: "parfums",
  },
  {
    triggers: ["makyaj", "makiyaj", "maquilage", "مكياج", "تجميل", "باليت"],
    targets: ["maquillage", "palette", "beaute", "rouge"],
    label: "maquillage & beauté",
  },
  {
    triggers: [
      "kit",
      "kask",
      "casq",
      "ecouteure",
      "ecouteurs",
      "airpods",
      "earbuds",
      "سماعه",
      "سماعات",
      "اوديو",
      "كيت",
    ],
    targets: ["casque", "ecouteur", "audio", "bluetooth", "enceinte"],
    label: "audio & écouteurs",
  },
  {
    triggers: ["baffle", "bafel", "hautparleur", "speaker", "مكبر", "بافل"],
    targets: ["enceinte", "bluetooth", "audio"],
    label: "enceintes",
  },
  {
    triggers: ["friteuze", "friteuse", "airfryer", "fryer", "قلايه", "مقلاه"],
    targets: ["friteuse", "airpure", "cuisine"],
    label: "friteuses",
  },
  {
    triggers: ["9ahwa", "kahwa", "qahwa", "cafe", "expresso", "قهوه", "اسبريسو"],
    targets: ["espresso", "cafe", "mug", "bouilloire"],
    label: "café & espresso",
  },
  {
    triggers: ["brik", "brikh", "bouiloire", "غلايه", "بريق"],
    targets: ["bouilloire", "cuisine"],
    label: "bouilloires",
  },
  {
    triggers: ["dhaw", "dhaou", "lamba", "veileuse", "مصباح", "ضو", "اضاءه"],
    targets: ["lampe", "luminaire", "halo"],
    label: "luminaires",
  },
  {
    triggers: [
      "frach",
      "farch",
      "mlaya",
      "m5adda",
      "mkhadda",
      "وساده",
      "مخده",
      "فراش",
      "ملايه",
      "ديكور",
    ],
    targets: ["drap", "coussin", "maison", "deco", "mug"],
    label: "maison & déco",
  },
  {
    triggers: ["sghir", "sghar", "bebe", "wlid", "bnaya", "اطفال", "طفل", "رضيع"],
    targets: ["enfant", "combinaison", "junior"],
    label: "enfants",
  },
  {
    triggers: ["kado", "cadeaux", "cadeau", "hdiya", "هديه", "هدايا"],
    targets: ["parfum", "montre", "sac", "lampe", "mug", "casque", "enceinte"],
    label: "idées cadeaux",
  },
];

const COLOR_MAP: ReadonlyArray<{ triggers: readonly string[]; canonical: string }> = [
  {
    triggers: ["noir", "noire", "black", "kahla", "ka7la", "akhal", "ak7el", "اسود", "سوداء"],
    canonical: "noir",
  },
  {
    triggers: ["blanc", "blanche", "white", "bidha", "abyadh", "ابيض", "بيضاء"],
    canonical: "blanc",
  },
  { triggers: ["rouge", "red", "hamra", "7amra", "ahmar", "احمر", "حمراء"], canonical: "rouge" },
  {
    triggers: ["bleu", "bleue", "blue", "zarga", "zar9a", "azraq", "ازرق", "زرقاء"],
    canonical: "bleu",
  },
  { triggers: ["vert", "verte", "green", "khadhra", "akhdar", "اخضر", "خضراء"], canonical: "vert" },
  { triggers: ["beige", "creme", "ecru", "بيج"], canonical: "beige" },
  { triggers: ["rose", "pink", "wardi", "وردي"], canonical: "rose" },
  { triggers: ["marron", "camel", "cuir", "بني"], canonical: "marron" },
];

const STOP_WORDS = new Set([
  "je",
  "tu",
  "il",
  "elle",
  "nous",
  "vous",
  "un",
  "une",
  "des",
  "les",
  "le",
  "la",
  "de",
  "du",
  "pour",
  "avec",
  "sans",
  "dans",
  "sur",
  "est",
  "sont",
  "avez",
  "avoir",
  "cherche",
  "veux",
  "voudrais",
  "besoin",
  "moins",
  "plus",
  "prix",
  "dt",
  "tnd",
  "dinar",
  "dinars",
  "en",
  "et",
  "ou",
  "pas",
  "tres",
  "bon",
  "bonne",
  "meilleur",
  "meilleures",
  "voir",
  "montre",
  "article",
  "articles",
  "produit",
  "produits",
  "nhab",
  "nheb",
  "n7eb",
  "n7ab",
  "bghit",
  "famma",
  "fama",
  "chnowa",
  "chnoua",
  "b9adeh",
  "bkadeh",
  "a9al",
  "men",
  "min",
  "fi",
  "fel",
  "fil",
  "اقل",
  "اكثر",
  "من",
  "في",
  "على",
  "مع",
  "بدون",
  "اريد",
  "نحب",
  "فما",
  "منتج",
  "منتجات",
  "سعر",
  "دينار",
  "د.ت",
  "تونس",
]);

const SIZE_RE = /\b(?:taille|pointure|size|t\.?|مقاس)\s*(xs|s|m|l|xl|xxl|2xl|3xl|[3-4]\d)\b/i;

/**
 * Extracts structured Tunisian shopping intents + Derja/FR/AR synonym expansions.
 */
export function parseSmartSearchQuery(rawQuery: string): SmartSearchIntent {
  const raw = (rawQuery || "").trim();
  const isArabic = containsArabicScript(raw);
  const normalized = normalizeMultilingualText(raw);

  // 1. Budget extraction (FR / AR / Derja)
  let maxPrice: number | null = null;
  let minPrice: number | null = null;

  const maxMatch =
    /(?:moins de|<=?|<|max|budget|jusqu.?a|a9al men|aqal men|اقل من|حدود)\s*(\d{2,5})/.exec(
      normalized,
    ) ||
    /(?:^|\s)(\d{2,5})\s*(?:dt|tnd|dinar|dinars|د\.?ت|دينار)(?:\s*max|\s*au max|\s*maximum)?/.exec(
      normalized,
    );
  if (maxMatch) {
    const val = Number(maxMatch[1]);
    if (Number.isFinite(val) && val >= 5 && val <= 100_000) maxPrice = val;
  }

  const minMatch = /(?:plus de|>=?|>|min|a partir de|اكثر من)\s*(\d{2,5})/.exec(normalized);
  if (minMatch) {
    const val = Number(minMatch[1]);
    if (Number.isFinite(val) && val >= 1 && val <= 100_000) minPrice = val;
  }

  if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
    minPrice = null;
  }

  // 2. Promo & Stock intent
  const onSale =
    /\b(?:promo|promos|promotion|solde|soldes|remise|reduct|rabais|offre|takhfidh|takhfid)\b/.test(
      normalized,
    ) || /(?:تخفيض|تخفيضات|عرض|عروض|خصم|صولد)/.test(normalized);

  const inStockOnly =
    /\b(?:disponible|dispo|en stock|mawjoud|mawjouda)\b/.test(normalized) ||
    /(?:متوفر|موجود)/.test(normalized);

  // 3. Size hint (explicit "taille M" OR standalone apparel token XS/XL/XXL OR uppercase S/M/L OR shoe size 35-46)
  const sizeMatch = SIZE_RE.exec(normalized);
  const standaloneMultiSize = !sizeMatch && /(?:^|\s)(xs|xl|xxl|2xl|3xl)(?:\s|$)/i.exec(normalized);
  const standaloneSingleLetterSize =
    !sizeMatch && !standaloneMultiSize && /(?:^|\s)(S|M|L)(?:\s|$)/.exec(raw);
  const standaloneShoeSize =
    !sizeMatch &&
    !standaloneMultiSize &&
    !standaloneSingleLetterSize &&
    /(?:sabbat|sebbat|chaussure|sandale|basket|spadri|mocassin|botte|صباط|حذاء|سبادري)/i.test(
      normalized,
    ) &&
    /(?:^|\s)(3[5-9]|4[0-6])(?:\s|$)/.exec(normalized);
  const sizeHint = sizeMatch
    ? sizeMatch[1]!.toUpperCase()
    : standaloneMultiSize
      ? standaloneMultiSize[1]!.toUpperCase()
      : standaloneSingleLetterSize
        ? standaloneSingleLetterSize[1]!.toUpperCase()
        : standaloneShoeSize
          ? standaloneShoeSize[1]!
          : null;

  // 4. Tokenize & strip numbers / stop-words
  const rawTokens = normalized
    .split(/[^a-z0-9\u0600-\u06FF-]+/)
    .map((t) => t.replace(/^-+|-+$/g, ""))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));

  // Filter out pure intent tokens (promo/solde/taille) from keyword list
  const intentOnlyTokens = new Set([
    "promo",
    "promos",
    "promotion",
    "solde",
    "soldes",
    "remise",
    "rabais",
    "offre",
    "offres",
    "takhfidh",
    "takhfid",
    "disponible",
    "dispo",
    "stock",
    "mawjoud",
    "taille",
    "pointure",
    "size",
    "تخفيض",
    "تخفيضات",
    "عروض",
    "عرض",
    "خصم",
    "متوفر",
    "مقاس",
  ]);
  const tokens = rawTokens.filter((t) => !intentOnlyTokens.has(t));

  // 5. Synonym & Color expansion
  const expandedSet = new Set<string>(tokens);
  const matchedSynonyms: { from: string; to: string }[] = [];
  const colorHints: string[] = [];

  for (const tok of tokens) {
    for (const group of SYNONYM_GROUPS) {
      if (group.triggers.some((tr) => tr === tok || (tok.length >= 4 && tr.startsWith(tok)))) {
        for (const target of group.targets) expandedSet.add(target);
        if (!matchedSynonyms.some((m) => m.to === group.label)) {
          matchedSynonyms.push({ from: tok, to: group.label });
        }
      }
    }
    for (const col of COLOR_MAP) {
      if (col.triggers.includes(tok)) {
        expandedSet.add(col.canonical);
        if (!colorHints.includes(col.canonical)) colorHints.push(col.canonical);
      }
    }
  }

  const expandedTerms = [...expandedSet];
  const hasIntentSignals =
    maxPrice !== null ||
    minPrice !== null ||
    onSale ||
    inStockOnly ||
    sizeHint !== null ||
    matchedSynonyms.length > 0 ||
    colorHints.length > 0;

  return {
    raw,
    normalized,
    tokens,
    expandedTerms,
    matchedSynonyms,
    minPrice,
    maxPrice,
    onSale,
    inStockOnly,
    sizeHint,
    colorHints,
    isArabic,
    hasIntentSignals,
  };
}

/** Fast bounded Levenshtein distance <= 1 check for typo tolerance on tokens >= 4 chars. */
export function isCloseTypo(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  if (Math.abs(a.length - b.length) > 1) return false;

  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      diffs += 1;
      if (diffs > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  if (i < a.length || j < b.length) diffs += 1;
  return diffs <= 1;
}

export type SearchableCatalogItem = {
  id: string;
  name_fr: string;
  name_ar: string | null;
  sku?: string | null;
  brand: string | null;
  category_fr?: string | null;
  category_ar?: string | null;
  description_fr?: string | null;
  description_ar?: string | null;
  price: number;
  promo_price: number | null;
  in_stock: boolean;
  is_featured?: boolean;
};

/**
 * Deterministic relevance scorer combining exact match, Derja/AR/FR synonym hits,
 * Levenshtein-1 typo tolerance, price/promo alignment, and stock priority.
 */
export function scoreCatalogItem(intent: SmartSearchIntent, item: SearchableCatalogItem): number {
  const titleHay = normalizeMultilingualText(
    `${item.name_fr} ${item.name_ar ?? ""} ${item.brand ?? ""} ${item.sku ?? ""}`,
  );
  const fullHay = normalizeMultilingualText(
    `${titleHay} ${item.category_fr ?? ""} ${item.category_ar ?? ""} ${item.description_fr ?? ""} ${item.description_ar ?? ""}`,
  );
  const hayWords = fullHay.split(/[^a-z0-9\u0600-\u06FF]+/).filter((w) => w.length >= 3);

  let score = 0;

  // Exact full phrase boost
  if (intent.normalized.length >= 3 && titleHay.includes(intent.normalized)) {
    score += 18;
  }

  // Primary user tokens (highest weight)
  for (const tok of intent.tokens) {
    if (titleHay.includes(tok)) {
      score += 10;
    } else if (fullHay.includes(tok)) {
      score += 5;
    } else if (tok.length >= 4 && hayWords.some((w) => isCloseTypo(tok, w))) {
      score += 4;
    }
  }

  // Expanded Derja/AR/FR synonym terms
  const originalSet = new Set(intent.tokens);
  for (const term of intent.expandedTerms) {
    if (originalSet.has(term)) continue;
    if (titleHay.includes(term)) score += 7;
    else if (fullHay.includes(term)) score += 4;
  }

  const effective =
    item.promo_price != null && item.promo_price < item.price ? item.promo_price : item.price;

  // Intent filters alignment
  if (intent.maxPrice != null) {
    if (effective <= intent.maxPrice) score += intent.tokens.length === 0 ? 6 : 3;
    else score -= 30;
  }
  if (intent.minPrice != null) {
    if (effective >= intent.minPrice) score += intent.tokens.length === 0 ? 4 : 2;
    else score -= 30;
  }
  if (intent.onSale) {
    if (item.promo_price != null && item.promo_price < item.price) {
      score += intent.tokens.length === 0 ? 8 : 5;
    } else {
      score -= 12;
    }
  }

  if (score > 0 && item.in_stock) score += 2;
  if (score > 0 && item.is_featured) score += 1;

  return score;
}

/** Builds clean bilingual pills explaining what the smart search understood. */
export function buildUnderstoodSummary(intent: SmartSearchIntent): {
  fr: string | null;
  ar: string | null;
} {
  const partsFr: string[] = [];
  const partsAr: string[] = [];

  for (const syn of intent.matchedSynonyms.slice(0, 2)) {
    partsFr.push(`${syn.from} → ${syn.to}`);
    partsAr.push(`${syn.from} ← ${syn.to}`);
  }
  if (intent.maxPrice != null) {
    partsFr.push(`≤ ${intent.maxPrice} DT`);
    partsAr.push(`≤ ${intent.maxPrice} د.ت`);
  }
  if (intent.minPrice != null) {
    partsFr.push(`≥ ${intent.minPrice} DT`);
    partsAr.push(`≥ ${intent.minPrice} د.ت`);
  }
  if (intent.onSale) {
    partsFr.push("En promotion");
    partsAr.push("عروض وتخفيضات");
  }
  if (intent.sizeHint) {
    partsFr.push(`Taille ${intent.sizeHint}`);
    partsAr.push(`مقاس ${intent.sizeHint}`);
  }

  if (partsFr.length === 0) return { fr: null, ar: null };
  return {
    fr: partsFr.join(" · "),
    ar: partsAr.join(" · "),
  };
}
