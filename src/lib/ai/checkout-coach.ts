import { normalizeMultilingualText } from "./tunisian-search";

export type GovernorateAliasEntry = {
  governorate: string;
  aliases: readonly string[];
};

/**
 * Delegation & neighborhood -> official Tunisian governorate map (FR / AR / Arabizi).
 * Pure isomorphic module: usable directly in client checkout AND server COD risk / paste-order engines.
 */
export const TUNISIA_GOVERNORATE_ALIASES: readonly GovernorateAliasEntry[] = [
  {
    governorate: "Tunis",
    aliases: [
      "tunis",
      "تونس",
      "la marsa",
      "marsa",
      "المرسى",
      "les berges du lac",
      "berges du lac",
      "lac 1",
      "lac 2",
      "carthage",
      "قرطاج",
      "el menzah",
      "menzah",
      "المنزه",
      "bardo",
      "باردو",
      "mutuelleville",
      "el manar",
      "manar",
      "المنار",
      "kram",
      "le kram",
      "الكرم",
      "goulette",
      "la goulette",
      "حلق الوادي",
      "aouina",
      "l'aouina",
      "العوينة",
      "ain zaghouan",
      "centre urbain",
      "bab bhar",
      "bab souika",
      "montplaisir",
      "lafayette",
      "sidi bou said",
      "gammarth",
    ],
  },
  {
    governorate: "Ariana",
    aliases: [
      "ariana",
      "اريانة",
      "أريانة",
      "la soukra",
      "soukra",
      "سكرة",
      "raoued",
      "رواد",
      "ennasr",
      "النصر",
      "el ghazela",
      "ghazela",
      "الغزالة",
      "mnihla",
      "المنيهلة",
      "chotrana",
      "شطرانة",
      "borj louzir",
      "برج الوزير",
      "sidi thabet",
    ],
  },
  {
    governorate: "Ben Arous",
    aliases: [
      "ben arous",
      "بن عروس",
      "el mourouj",
      "mourouj",
      "المروج",
      "rades",
      "رادس",
      "ezzahra",
      "الزهراء",
      "hammam lif",
      "حمام الانف",
      "حمام الأنف",
      "hammam chatt",
      "megrine",
      "مقرين",
      "boumhel",
      "بومهل",
      "fouchana",
      "فوشانة",
      "mornag",
      "مرناق",
      "borj cedria",
      "برج السدرية",
      "mohamedia",
      "المحمدية",
    ],
  },
  {
    governorate: "Manouba",
    aliases: [
      "manouba",
      "منوبة",
      "denden",
      "الدندان",
      "douar hicher",
      "دوار هيشر",
      "oued ellil",
      "وادي الليل",
      "tebourba",
      "طبربة",
      "mornaguia",
      "المرناقية",
    ],
  },
  {
    governorate: "Sousse",
    aliases: [
      "sousse",
      "سوسة",
      "sahloul",
      "سهلول",
      "hammam sousse",
      "حمام سوسة",
      "kantaoui",
      "القنطاوي",
      "khzema",
      "khezama",
      "خزامة",
      "msaken",
      "مساكن",
      "kalaa kebira",
      "kalaa sghira",
      "akouda",
      "أكودة",
      "bouhsina",
      "jawhara",
    ],
  },
  {
    governorate: "Sfax",
    aliases: [
      "sfax",
      "صفاقس",
      "sakiet ezzit",
      "ساقية الزيت",
      "sakiet eddaier",
      "ساقية الداير",
      "gremda",
      "قرمدة",
      "el ain",
      "thyna",
      "طينة",
      "route tunis",
      "route gremda",
      "route lafrane",
      "route teniour",
      "route mahdia",
      "route gabes",
    ],
  },
  {
    governorate: "Nabeul",
    aliases: [
      "nabeul",
      "نابل",
      "hammamet",
      "الحمامات",
      "kelibia",
      "قليبية",
      "korba",
      "قربة",
      "grombalia",
      "قرمبالية",
      "menzel temime",
      "منزل تميم",
      "dar chaabane",
      "دار شعبان",
      "soliman",
      "سليمان",
      "beni khiar",
      "بني خيار",
    ],
  },
  {
    governorate: "Monastir",
    aliases: [
      "monastir",
      "المنستير",
      "منستير",
      "moknine",
      "مكنين",
      "ksar hellal",
      "قصر هلال",
      "jemmal",
      "جمال",
      "teboulba",
      "طبلبة",
      "sahline",
      "الساحلين",
      "khniss",
      "sayada",
    ],
  },
  {
    governorate: "Bizerte",
    aliases: [
      "bizerte",
      "بنزرت",
      "menzel bourguiba",
      "منزل بورقيبة",
      "ras jebel",
      "راس الجبل",
      "mateur",
      "ماطر",
      "zarzouna",
      "جرزونة",
      "menzel jemil",
    ],
  },
  {
    governorate: "Mahdia",
    aliases: [
      "mahdia",
      "المهدية",
      "مهدية",
      "ksour essef",
      "قصور الساف",
      "el jem",
      "الجم",
      "chebba",
      "الشابة",
    ],
  },
  {
    governorate: "Kairouan",
    aliases: ["kairouan", "القيروان", "قيروان", "haffouz", "حفوز", "sbikha", "bouhajla"],
  },
  {
    governorate: "Gabès",
    aliases: ["gabes", "gabès", "قابس", "mareth", "مارث", "el hamma", "الحامة", "ghannouch"],
  },
  {
    governorate: "Médenine",
    aliases: [
      "medenine",
      "médenine",
      "مدنين",
      "djerba",
      "jerba",
      "جربة",
      "houmt souk",
      "حومة السوق",
      "midoun",
      "ميدون",
      "zarzis",
      "جرجيس",
      "ben guerdane",
      "بن قردان",
    ],
  },
  {
    governorate: "Gafsa",
    aliases: ["gafsa", "قفصة", "metlaoui", "المتلوي", "redeyef"],
  },
  {
    governorate: "Kasserine",
    aliases: ["kasserine", "القصرين", "قصرين", "sbeitla", "سبيطلة", "feriana"],
  },
  {
    governorate: "Béja",
    aliases: ["beja", "béja", "باجة", "medjez el bab", "مجاز الباب", "testour", "تستور"],
  },
  {
    governorate: "Jendouba",
    aliases: ["jendouba", "جندوبة", "tabarka", "طبرقة", "ain draham", "عين دراهم", "bousalem"],
  },
  {
    governorate: "Le Kef",
    aliases: ["le kef", "kef", "الكاف", "dahmani", "tajerouine"],
  },
  {
    governorate: "Siliana",
    aliases: ["siliana", "سليانة", "makthar", "bou arada"],
  },
  {
    governorate: "Zaghouan",
    aliases: ["zaghouan", "زغوان", "el fahs", "الفحص", "nadhour"],
  },
  {
    governorate: "Sidi Bouzid",
    aliases: ["sidi bouzid", "سيدي بوزيد", "regueb", "الرقاب", "meknassy"],
  },
  {
    governorate: "Tozeur",
    aliases: ["tozeur", "توزر", "nefta", "نفطة", "degache"],
  },
  {
    governorate: "Kébili",
    aliases: ["kebili", "kébili", "قبلي", "douz", "دوز", "souk lahad"],
  },
  {
    governorate: "Tataouine",
    aliases: ["tataouine", "تطاوين", "ghomrassen", "remada"],
  },
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholePhrase(normalizedHaystack: string, normalizedAlias: string): boolean {
  if (!normalizedAlias) return false;
  // Use unicode-aware boundaries (space/start/end/punctuation) so "lac" doesn't match "place"
  const re = new RegExp(
    `(?:^|[\\s,.;:/\\-()'"])${escapeRegExp(normalizedAlias)}(?:$|[\\s,.;:/\\-()'"])`,
  );
  return re.test(normalizedHaystack);
}

/**
 * Detects a Tunisian governorate mentioned explicitly or via a known delegation/neighborhood.
 * Matches longest aliases first to avoid ambiguity (e.g., "route tunis" -> Sfax before "tunis" -> Tunis).
 */
export function detectTunisianGovernorateFromText(
  text: string,
  allowedCities?: readonly string[],
): { governorate: string; matchedAlias: string } | null {
  const normText = normalizeMultilingualText(text);
  if (!normText || normText.length < 3) return null;

  const flat: { governorate: string; alias: string; normAlias: string }[] = [];
  for (const entry of TUNISIA_GOVERNORATE_ALIASES) {
    for (const alias of entry.aliases) {
      const normAlias = normalizeMultilingualText(alias);
      if (normAlias.length >= 3) {
        flat.push({ governorate: entry.governorate, alias, normAlias });
      }
    }
  }
  flat.sort((a, b) => b.normAlias.length - a.normAlias.length);

  for (const candidate of flat) {
    if (containsWholePhrase(normText, candidate.normAlias)) {
      const resolved =
        allowedCities?.find(
          (c) => normalizeMultilingualText(c) === normalizeMultilingualText(candidate.governorate),
        ) ?? candidate.governorate;
      return { governorate: resolved, matchedAlias: candidate.alias };
    }
  }
  return null;
}

export type AddressIssue = {
  code: "city_mismatch" | "too_short" | "missing_landmark" | "generic_only";
  messageFr: string;
  messageAr: string;
};

export type AddressQualityCheck = {
  status: "ok" | "city_mismatch" | "too_vague";
  score: number;
  suggestedCity: string | null;
  matchedAlias: string | null;
  issues: AddressIssue[];
};

const STREET_OR_LANDMARK_RE =
  /\b(rue|avenue|av\.?|boulevard|bd\.?|cit[eé]|r[eé]sidence|res\.?|immeuble|imm\.?|apt|appartement|bloc|lot|route|rte|impasse|place|zone|centre|ecole|lyc[eé]e|mosqu[eé]e|pharmacie|h[oô]pital|clinique|banque|poste|caf[eé]|carrefour|monoprix|aziza|mg|magasin|rond[\s-]?point|face|pr[eè]s|derri[eè]re|n°|num|etage|[eé]tage|\d{1,4})\b|(شارع|نهج|حي|إقامة|عمارة|شقة|طريق|قرب|مقابل|مفترق|بجانب|عدد|طابق)/i;

const GENERIC_ONLY_RE =
  /^(centre[\s-]?ville|cv|tunisie|tunis|chez\s+moi|maison|bureau|ici|appeler|appelez|appelle|تونس|وسط\s*المدينة|الدار|المكتب|اتصل)$/i;

/**
 * Pure Tier-0 real-time Tunisian address quality & governorate consistency analyzer.
 * Never blocks submission — returns structured suggestions to cut failed COD deliveries.
 */
export function analyzeTunisianAddress(input: {
  address: string;
  selectedCity: string;
  allowedCities?: readonly string[];
}): AddressQualityCheck {
  const raw = (input.address ?? "").trim();
  const city = (input.selectedCity ?? "").trim();

  if (raw.startsWith("Click & Collect")) {
    return { status: "ok", score: 100, suggestedCity: null, matchedAlias: null, issues: [] };
  }

  const issues: AddressIssue[] = [];
  let score = 95;
  let suggestedCity: string | null = null;
  let matchedAlias: string | null = null;

  const detected = detectTunisianGovernorateFromText(raw, input.allowedCities);
  if (
    detected &&
    city &&
    normalizeMultilingualText(detected.governorate) !== normalizeMultilingualText(city)
  ) {
    suggestedCity = detected.governorate;
    matchedAlias = detected.matchedAlias;
    score -= 35;
    issues.push({
      code: "city_mismatch",
      messageFr: `Votre adresse mentionne « ${detected.matchedAlias} » (${detected.governorate}), mais le gouvernorat sélectionné est ${city}.`,
      messageAr: `عنوانك يذكر «${detected.matchedAlias}» (${detected.governorate}) بينما الولاية المختارة هي ${city}.`,
    });
  }

  const normRaw = normalizeMultilingualText(raw);
  const normCity = normalizeMultilingualText(city);
  const wordCount = normRaw.split(/\s+/).filter(Boolean).length;

  if (
    raw.length > 0 &&
    (raw.length < 10 || GENERIC_ONLY_RE.test(normRaw) || normRaw === normCity)
  ) {
    score -= 40;
    issues.push({
      code: GENERIC_ONLY_RE.test(normRaw) || normRaw === normCity ? "generic_only" : "too_short",
      messageFr:
        "Adresse très courte : ajoutez la rue, la cité ou un point de repère pour faciliter la livraison.",
      messageAr: "العنوان قصير جداً: أضف النهج أو الحي أو نقطة دالة قريبة لتسهيل التوصيل.",
    });
  } else if (
    raw.length >= 10 &&
    raw.length < 22 &&
    wordCount < 3 &&
    !STREET_OR_LANDMARK_RE.test(raw)
  ) {
    score -= 20;
    issues.push({
      code: "missing_landmark",
      messageFr:
        "Pensez à préciser un repère (numéro, rue, résidence ou commerce proche) pour le livreur.",
      messageAr: "يُنصح بتوضيح معلم قريب (رقم، نهج، إقامة أو متجر) لمساعدة الموصل.",
    });
  }

  const clampedScore = Math.max(10, Math.min(100, score));
  const status: AddressQualityCheck["status"] = suggestedCity
    ? "city_mismatch"
    : issues.length > 0
      ? "too_vague"
      : "ok";

  return {
    status,
    score: clampedScore,
    suggestedCity,
    matchedAlias,
    issues,
  };
}
