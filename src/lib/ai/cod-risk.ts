import { computeCodTrustScore } from "@/lib/ops/tunisia-ops";
import { analyzeTunisianAddress, type AddressQualityCheck } from "./checkout-coach";

export type CodRiskReason = {
  severity: "high" | "medium" | "positive";
  fr: string;
  ar: string;
};

export type EnhancedCodRisk = {
  score: number;
  tier: "blocked" | "high_risk" | "caution" | "safe";
  labelFr: string;
  labelAr: string;
  reasons: CodRiskReason[];
  recommendedActionFr: string;
  recommendedActionAr: string;
  addressCheck: AddressQualityCheck;
};

/**
 * Multi-signal deterministic COD Risk Evaluator for Tunisian e-commerce.
 * Combines phone delivery history, COD blacklist, Tunisian address consistency,
 * first-time high ticket value, and late-night placement heuristics.
 */
export function evaluateEnhancedCodRisk(input: {
  deliveredCount: number;
  cancelledCount: number;
  returnedCount: number;
  isBlacklisted: boolean;
  blacklistLevel?: "blocked" | "caution" | undefined;
  address: string;
  city: string;
  totalTnd: number;
  createdAt?: string | null | undefined;
  paymentMethod?: string | null | undefined;
}): EnhancedCodRisk {
  const base = computeCodTrustScore({
    deliveredCount: input.deliveredCount,
    cancelledCount: input.cancelledCount,
    returnedCount: input.returnedCount,
    isBlacklisted: input.isBlacklisted,
    ...(input.blacklistLevel ? { blacklistLevel: input.blacklistLevel } : {}),
  });

  const addressCheck = analyzeTunisianAddress({
    address: input.address,
    selectedCity: input.city,
  });

  const reasons: CodRiskReason[] = [];

  if (base.tier === "blocked") {
    return {
      score: 0,
      tier: "blocked",
      labelFr: base.labelFr,
      labelAr: base.labelAr,
      reasons: [
        {
          severity: "high",
          fr: "Numéro présent sur la liste noire COD.",
          ar: "الرقم مدرج في القائمة السوداء للدفع عند الاستلام.",
        },
      ],
      recommendedActionFr: "Ne pas expédier sans règlement préalable ou validation responsable.",
      recommendedActionAr: "يُمنع الشحن دون دفع مسبق أو موافقة المسؤول.",
      addressCheck,
    };
  }

  let score = base.score;

  if (input.isBlacklisted) {
    reasons.push({
      severity: "high",
      fr: "Numéro marqué « À surveiller » dans la liste COD.",
      ar: "الرقم مُعلّم للمراقبة في قائمة COD.",
    });
  }

  if (input.deliveredCount >= 2) {
    reasons.push({
      severity: "positive",
      fr: `Client fidèle (${input.deliveredCount} commandes livrées avec succès).`,
      ar: `حريف موثوق (${input.deliveredCount} طلبات مسلّمة بنجاح).`,
    });
  } else if (input.deliveredCount === 1) {
    reasons.push({
      severity: "positive",
      fr: "Déjà 1 commande livrée sur ce numéro.",
      ar: "لديه طلب مسلّم سابقاً بهذا الرقم.",
    });
  }

  if (input.returnedCount > 0) {
    reasons.push({
      severity: "high",
      fr: `${input.returnedCount} retour(s) enregistré(s) sur l'historique du numéro.`,
      ar: `${input.returnedCount} إرجاع(ات) مسجلة سابقاً على هذا الرقم.`,
    });
  }
  if (input.cancelledCount > 0) {
    reasons.push({
      severity: input.cancelledCount >= 2 ? "high" : "medium",
      fr: `${input.cancelledCount} annulation(s) précédente(s) sur ce numéro.`,
      ar: `${input.cancelledCount} إلغاء(ات) سابقة على هذا الرقم.`,
    });
  }

  if (addressCheck.status === "city_mismatch" && addressCheck.suggestedCity) {
    score -= 15;
    reasons.push({
      severity: "high",
      fr: `Incohérence adresse/ville : « ${addressCheck.matchedAlias} » appartient à ${addressCheck.suggestedCity} (ville saisie : ${input.city}).`,
      ar: `تعارض في العنوان: «${addressCheck.matchedAlias}» تتبع ولاية ${addressCheck.suggestedCity} (الولاية المختارة: ${input.city}).`,
    });
  } else if (addressCheck.status === "too_vague") {
    score -= 12;
    reasons.push({
      severity: "medium",
      fr: "Adresse peu précise : demander la rue ou un repère proche avant expédition.",
      ar: "العنوان غير دقيق: يُنصح بطلب اسم النهج أو معلم قريب قبل الشحن.",
    });
  }

  const isCod = !input.paymentMethod || input.paymentMethod.toLowerCase() === "cod";
  if (isCod && input.deliveredCount === 0 && input.totalTnd >= 250) {
    const penalty = input.totalTnd >= 450 ? 18 : 12;
    score -= penalty;
    reasons.push({
      severity: input.totalTnd >= 450 ? "high" : "medium",
      fr: `Première commande COD d'un montant élevé (${input.totalTnd.toFixed(3)} DT).`,
      ar: `أول طلب COD بمبلغ مرتفع (${input.totalTnd.toFixed(3)} د.ت).`,
    });
  }

  if (input.createdAt) {
    const dt = new Date(input.createdAt);
    if (!Number.isNaN(dt.getTime())) {
      // Tunisia UTC+1 hour approximation
      const tunisiaHour = (dt.getUTCHours() + 1) % 24;
      if (tunisiaHour >= 0 && tunisiaHour < 6 && input.deliveredCount === 0) {
        score -= 6;
        reasons.push({
          severity: "medium",
          fr: `Commande passée tard dans la nuit (${String(tunisiaHour).padStart(2, "0")}h) — confirmation téléphonique recommandée.`,
          ar: `طلب مسجّل في وقت متأخر من الليل (${String(tunisiaHour).padStart(2, "0")}:00) — يُنصح بالتأكيد الهاتفي.`,
        });
      }
    }
  }

  const finalScore = Math.max(5, Math.min(100, score));
  const tier: EnhancedCodRisk["tier"] =
    finalScore < 40 ? "high_risk" : finalScore < 70 ? "caution" : "safe";

  const labelFr =
    tier === "high_risk"
      ? "Risque élevé — Appel obligatoire"
      : tier === "caution"
        ? "À vérifier avant expédition"
        : "Client fiable";
  const labelAr =
    tier === "high_risk"
      ? "خطر مرتفع — اتصال هاتفي إلزامي"
      : tier === "caution"
        ? "يحتاج تحققاً قبل الشحن"
        : "حريف موثوق";

  const recommendedActionFr =
    addressCheck.status === "city_mismatch" && addressCheck.suggestedCity
      ? `Appeler le client pour confirmer le gouvernorat (${addressCheck.suggestedCity} vs ${input.city}) avant d'imprimer le bordereau.`
      : tier === "high_risk"
        ? "Appeler impérativement le client (double confirmation adresse + montant COD) avant d'expédier."
        : tier === "caution"
          ? "Envoyer un message WhatsApp de confirmation rapide pour valider l'adresse et le créneau."
          : "Profil fiable : vous pouvez confirmer et préparer la commande directement.";

  const recommendedActionAr =
    addressCheck.status === "city_mismatch" && addressCheck.suggestedCity
      ? `اتصل بالحريف لتأكيد الولاية (${addressCheck.suggestedCity} مقابل ${input.city}) قبل طباعة الملصق.`
      : tier === "high_risk"
        ? "اتصل بالحريف إلزامياً لتأكيد العنوان والمبلغ قبل الشحن."
        : tier === "caution"
          ? "أرسل رسالة واتساب سريعة لتأكيد العنوان وموعد الاستلام."
          : "حريف موثوق: يمكنك تأكيد الطلب وتحضيره مباشرة.";

  return {
    score: finalScore,
    tier,
    labelFr,
    labelAr,
    reasons: reasons.slice(0, 4),
    recommendedActionFr,
    recommendedActionAr,
    addressCheck,
  };
}

export type ScriptTone = "fr" | "ar" | "derja";
export type ScriptChannel = "whatsapp" | "call";

/**
 * Deterministic localized confirmation script generator (FR / AR / Tunisian Derja).
 */
export function buildLocalOrderScript(input: {
  storeName: string;
  reference: string;
  customerName: string;
  city: string;
  address: string;
  totalTnd: number;
  itemsSummary: string;
  tone: ScriptTone;
  channel: ScriptChannel;
  addressNeedsClarification: boolean;
  suggestedCity?: string | null | undefined;
}): string {
  const firstName = input.customerName.trim().split(/\s+/)[0] || input.customerName;
  const totalStr = `${input.totalTnd.toFixed(3).replace(".", ",")} DT`;

  if (input.tone === "derja") {
    const addrQ = input.suggestedCity
      ? `Brabbi t2akdelna el wilaya (${input.suggestedCity} walla ${input.city}) w chwaya tafassil 3al 3onwen?`
      : input.addressNeedsClarification
        ? `Brabbi ta3tina noqta dalla walla ism ennahj 9rib mel 3onwen bach el livreur yousallek b souhoula?`
        : `El 3onwen mte3ek (${input.address}, ${input.city}) s7i7?`;

    if (input.channel === "call") {
      return `Script d'appel (Derja) :\n1. "Asslema ${firstName}, m3ak ${input.storeName}. Nkalmek 3al commande mte3ek ${input.reference} (${input.itemsSummary}) b ${totalStr}."\n2. "${addrQ}"\n3. "Inshallah nab3thouhelek fi a9rab wa9t, el khlas 3and el livreur. Ya3tik essa7a!"`;
    }
    return `Asslema ${firstName} 🌿\nMerci 3al commande mte3ek men ${input.storeName} (${input.reference}) :\n• ${input.itemsSummary}\n• Total à la livraison : ${totalStr}\n\n${addrQ}\nRaja3elna "OK" bach nab3thoulek el colis fi a9rab wa9t 🙏`;
  }

  if (input.tone === "ar") {
    const addrQ = input.suggestedCity
      ? `هل يمكنك تأكيد الولاية (${input.suggestedCity} أم ${input.city}) وتفاصيل العنوان؟`
      : input.addressNeedsClarification
        ? `يرجى توضيح اسم النهج أو نقطة دالة قريبة لتسهيل التوصيل.`
        : `هل العنوان المسجّل (${input.address}، ${input.city}) صحيح؟`;

    if (input.channel === "call") {
      return `نص المكالمة (العربية):\n1. "مرحباً ${firstName}، معك فريق ${input.storeName}. نتصل بك لتأكيد طلبك رقم ${input.reference} (${input.itemsSummary}) بقيمة ${totalStr}."\n2. "${addrQ}"\n3. "سيتم شحن الطرد قريباً والدفع نقداً عند الاستلام. شكراً لثقتك!"`;
    }
    return `مرحباً ${firstName} 🌿\nشكراً لطلبك من ${input.storeName} (المرجع ${input.reference}):\n• ${input.itemsSummary}\n• المبلغ عند الاستلام: ${totalStr}\n\n${addrQ}\nأرسل لنا «موافق» لتأكيد الشحن فوراً.`;
  }

  // Default: French
  const addrQ = input.suggestedCity
    ? `Pouvez-vous nous confirmer le gouvernorat (${input.suggestedCity} ou ${input.city}) ainsi que l'adresse exacte ?`
    : input.addressNeedsClarification
      ? `Pourriez-vous nous préciser la rue ou un point de repère proche pour faciliter le passage du livreur ?`
      : `Confirmez-vous l'adresse : ${input.address}, ${input.city} ?`;

  if (input.channel === "call") {
    return `Script d'appel (FR) :\n1. « Bonjour ${firstName}, ici ${input.storeName}. Je vous appelle pour confirmer votre commande ${input.reference} (${input.itemsSummary}) d'un total de ${totalStr} en paiement à la livraison. »\n2. « ${addrQ} »\n3. « Parfait, nous préparons votre colis pour une expédition rapide. Merci ! »`;
  }
  return `Bonjour ${firstName} 🌿\nMerci pour votre commande chez ${input.storeName} (${input.reference}) :\n• ${input.itemsSummary}\n• Total à la livraison : ${totalStr}\n\n${addrQ}\nRépondez simplement « OK » pour que nous lancions l'expédition dès aujourd'hui.`;
}
