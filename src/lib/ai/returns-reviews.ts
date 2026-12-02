export type ReturnCategory =
  "sizing" | "damaged" | "not_as_described" | "delivery_issue" | "changed_mind" | "other";

export type ReturnClassification = {
  category: ReturnCategory;
  labelFr: string;
  labelAr: string;
  recommendExchange: boolean;
};

const SIZING_RE =
  /(?:\b(?:taille|pointure|coupe|petite?|grande?|large|trop\s+court|trop\s+long)\b|serr[eé]|mod[eè]le\s+ne\s+convient)|(مقاس|صغير|كبير|ضيق|واسع|موديل)/i;
const DAMAGED_RE =
  /(?:endommag[eé]|cass[eé]|ab[iî]m[eé]|d[eé]chir[eé]|d[eé]faut|ray[eé]|\btache\b|\binutilisable\b|\bpanne\b|ne\s+marche\s+pas)|(تالف|مكسور|عيب|ممزق|خربان|معطب|لا\s*يعمل)/i;
const NOT_AS_DESCRIBED_RE =
  /(?:non\s+conforme|diff[eé]rent|\bmauvais\b|\berreur\b|couleur\s+diff|pas\s+la\s+bonne|ne\s+correspond\s+pas|\bfaux\b)|(غير\s*مطابق|مختلف|خطأ|لون\s*مختلف)/i;
const DELIVERY_RE =
  /\b(retard|livraison|livreur|colis\s+ouvert|manquant|manque)\b|(تأخير|توصيل|ناقص|طرد)/i;
const CHANGED_MIND_RE =
  /(?:changement\s+d['’]avis|chang[eé]\s+d['’]avis|plus\s+besoin|\bfinalement\b|ne\s+me\s+pla[iî]t\s+pas)|(تغيير\s*الرأي|لم\s*يعد|لا\s*أحتاج)/i;

/** Tier-0 deterministic root-cause classifier for customer returns (FR / AR). */
export function classifyReturnReason(
  reason: string,
  description?: string | null,
): ReturnClassification {
  const hay = `${reason || ""} ${description || ""}`.trim();
  if (DAMAGED_RE.test(hay)) {
    return {
      category: "damaged",
      labelFr: "Article endommagé / défaut",
      labelAr: "منتج تالف / عيب",
      recommendExchange: true,
    };
  }
  if (SIZING_RE.test(hay)) {
    return {
      category: "sizing",
      labelFr: "Taille / Coupe",
      labelAr: "المقاس / القصة",
      recommendExchange: true,
    };
  }
  if (NOT_AS_DESCRIBED_RE.test(hay)) {
    return {
      category: "not_as_described",
      labelFr: "Non conforme / Erreur",
      labelAr: "غير مطابق / خطأ",
      recommendExchange: true,
    };
  }
  if (DELIVERY_RE.test(hay)) {
    return {
      category: "delivery_issue",
      labelFr: "Incident livraison",
      labelAr: "مشكلة توصيل",
      recommendExchange: false,
    };
  }
  if (CHANGED_MIND_RE.test(hay)) {
    return {
      category: "changed_mind",
      labelFr: "Changement d'avis",
      labelAr: "تغيير الرأي",
      recommendExchange: false,
    };
  }
  return {
    category: "other",
    labelFr: "Autre motif",
    labelAr: "سبب آخر",
    recommendExchange: false,
  };
}

export function buildLocalReturnCustomerMessage(input: {
  storeName: string;
  customerName: string;
  returnReference: string;
  orderReference: string;
  status: string;
  resolutionType?: "refund" | "exchange" | null | undefined;
  exchangeNote?: string | null | undefined;
  category: ReturnCategory;
  locale: "fr" | "ar";
}): string {
  const firstName = input.customerName.trim().split(/\s+/)[0] || input.customerName;
  const isExchange = input.resolutionType === "exchange";

  if (input.locale === "ar") {
    if (input.status === "rejected") {
      return `مرحباً ${firstName}،\nبخصوص طلب الإرجاع ${input.returnReference} (الطلب ${input.orderReference}) لدى ${input.storeName}، نأسف لعدم التمكن من قبوله وفق شروط الإرجاع الحالية. فريقنا يبقى على ذمتك لأي استفسار إضافي.`;
    }
    if (input.status === "processed") {
      return `مرحباً ${firstName}،\nنؤكد لك معالجة طلب ${isExchange ? "الاستبدال" : "الإرجاع"} ${input.returnReference} بنجاح لدى ${input.storeName}. شكراً لتفهمك وثقتك بنا!`;
    }
    if (isExchange) {
      return `مرحباً ${firstName}،\nاستلمنا طلب الاستبدال ${input.returnReference} (الطلب ${input.orderReference}) لدى ${input.storeName}${input.exchangeNote ? ` (${input.exchangeNote})` : ""}. سنقوم بتأكيد توفر البديل وإرساله إليك في أقرب وقت.`;
    }
    const exchangeHint =
      input.category === "sizing"
        ? " كما يمكننا استبداله مباشرة بمقاس آخر متوفر إذا رغبت بذلك."
        : "";
    return `مرحباً ${firstName}،\nتم تسجيل طلب الإرجاع ${input.returnReference} (الطلب ${input.orderReference}) لدى ${input.storeName} وفريقنا بصدد معالجته.${exchangeHint} سنتواصل معك لترتيب الاستلام.`;
  }

  // French
  if (input.status === "rejected") {
    return `Bonjour ${firstName},\nSuite à votre demande ${input.returnReference} (commande ${input.orderReference}), nous ne pouvons malheureusement pas la valider au regard de nos conditions de retour. N'hésitez pas à nous répondre si vous souhaitez en discuter avec notre équipe ${input.storeName}.`;
  }
  if (input.status === "processed") {
    return `Bonjour ${firstName},\nBonne nouvelle : votre demande ${isExchange ? "d'échange" : "de retour"} ${input.returnReference} a bien été finalisée par l'équipe ${input.storeName}. Merci pour votre patience et votre confiance !`;
  }
  if (isExchange) {
    return `Bonjour ${firstName},\nNous avons bien pris en charge votre demande d'échange ${input.returnReference} (commande ${input.orderReference})${input.exchangeNote ? ` pour : ${input.exchangeNote}` : ""}. Nous préparons votre colis de remplacement et revenons vers vous dès l'expédition.`;
  }
  const exchangeHint =
    input.category === "sizing"
      ? " Si vous préférez, nous pouvons aussi vous proposer un échange rapide vers une autre taille disponible en stock."
      : "";
  return `Bonjour ${firstName},\nNous avons bien reçu votre demande de retour ${input.returnReference} (commande ${input.orderReference}). Notre équipe ${input.storeName} s'en occupe en priorité.${exchangeHint} Nous revenons vers vous très vite pour organiser la reprise.`;
}

export type ReviewTheme = "quality" | "sizing" | "delivery" | "price" | "service";
export type ReviewModerationFlag = {
  code: "pii_phone" | "pii_email" | "external_url" | "spam_risk" | "profanity";
  labelFr: string;
  labelAr: string;
};

export type ReviewPreModeration = {
  sentiment: "positive" | "mixed" | "negative";
  themes: ReviewTheme[];
  flags: ReviewModerationFlag[];
  riskLevel: "clean" | "review" | "flag";
};

const PHONE_PII_RE = /(?:\+?216[\s.-]?)?\b[24579]\d[\s.-]?\d{3}[\s.-]?\d{3}\b/;
const EMAIL_PII_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|tn|net|org|fr|shop|store)\b/i;
const PROFANITY_RE =
  /\b(arnaque|escroc|voleur|merde|putain|connard|salope|nul\s+a\s+chier|idiot|stupid|scam)\b|(نصاب|سارق|كذاب|زبالة|حمار|تفو)/i;
const SPAM_REPEAT_RE = /(.)\1{6,}/;

/**
 * Tier-0 deterministic review pre-moderator.
 * Flags PII (Tunisian phone / email), external links, profanity/scam terms, and extracts themes & sentiment.
 */
export function analyzeReviewPreModeration(input: {
  rating: number;
  comment: string | null;
  is_verified?: boolean | null;
}): ReviewPreModeration {
  const text = (input.comment ?? "").trim();
  const flags: ReviewModerationFlag[] = [];

  if (text) {
    if (PHONE_PII_RE.test(text)) {
      flags.push({
        code: "pii_phone",
        labelFr: "N° téléphone détecté",
        labelAr: "رقم هاتف في التعليق",
      });
    }
    if (EMAIL_PII_RE.test(text)) {
      flags.push({
        code: "pii_email",
        labelFr: "E-mail personnel détecté",
        labelAr: "بريد إلكتروني شخصي",
      });
    }
    if (URL_RE.test(text)) {
      flags.push({
        code: "external_url",
        labelFr: "Lien externe",
        labelAr: "رابط خارجي",
      });
    }
    if (PROFANITY_RE.test(text)) {
      flags.push({
        code: "profanity",
        labelFr: "Terme sensible / agressif",
        labelAr: "لغة غير لائقة / حساسة",
      });
    }
    if (
      SPAM_REPEAT_RE.test(text) ||
      (text.length >= 25 && text === text.toUpperCase() && /[A-Z]/.test(text))
    ) {
      flags.push({
        code: "spam_risk",
        labelFr: "Format suspect / spam",
        labelAr: "تنسيق مشبوه / سبام",
      });
    }
  }

  const themes: ReviewTheme[] = [];
  if (/(qualit[eé]|tissu|mati[eè]re|finition|couture|جودة|قماش|خامة)/i.test(text)) {
    themes.push("quality");
  }
  if (SIZING_RE.test(text)) {
    themes.push("sizing");
  }
  if (/(livraison|colis|livreur|rapide|retard|توصيل|شحن|طرد|سريع)/i.test(text)) {
    themes.push("delivery");
  }
  if (/(prix|cher|abordable|promo|سعر|ثمن|غالي)/i.test(text)) {
    themes.push("price");
  }
  if (/(service|accueil|equipe|[eé]quipe|sav|whatsapp|خدمة|فريق)/i.test(text)) {
    themes.push("service");
  }

  const sentiment: ReviewPreModeration["sentiment"] =
    input.rating >= 4 ? "positive" : input.rating === 3 ? "mixed" : "negative";

  const hasSevereFlag = flags.some(
    (f) =>
      f.code === "profanity" ||
      f.code === "external_url" ||
      f.code === "pii_phone" ||
      f.code === "pii_email",
  );
  const riskLevel: ReviewPreModeration["riskLevel"] = hasSevereFlag
    ? "flag"
    : flags.length > 0 || (sentiment === "negative" && !input.is_verified)
      ? "review"
      : "clean";

  return { sentiment, themes, flags, riskLevel };
}

export function buildLocalReviewBrandReply(input: {
  storeName: string;
  authorName: string | null;
  productName: string;
  rating: number;
  locale: "fr" | "ar";
}): string {
  const author =
    input.authorName?.trim() || (input.locale === "ar" ? "عزيزنا الحريف" : "cher client");
  if (input.locale === "ar") {
    if (input.rating >= 4) {
      return `شكراً جزيلاً ${author} على تقييمك الإيجابي لـ «${input.productName}»! يسعدنا جداً رضاك عن جودة ${input.storeName} ونتشرف بخدمتك مجدداً قريباً.`;
    }
    return `مرحباً ${author}، نأسف لأن تجربتك مع «${input.productName}» لم تكن عند مستوى توقعاتك. رأيك يهمنا كثيراً: يرجى التواصل مع خدمة حرفاء ${input.storeName} عبر واتساب أو صفحة الاتصال لنجد لك حلاً سريعاً.`;
  }

  if (input.rating >= 4) {
    return `Merci beaucoup ${author} pour votre retour sur « ${input.productName} » ! Toute l'équipe ${input.storeName} est ravie de votre satisfaction et espère vous revoir très bientôt.`;
  }
  return `Bonjour ${author}, nous sommes sincèrement désolés que « ${input.productName} » n'ait pas pleinement répondu à vos attentes. Votre retour est précieux : contactez notre service client ${input.storeName} avec votre numéro de commande afin que nous puissions vous accompagner rapidement.`;
}
