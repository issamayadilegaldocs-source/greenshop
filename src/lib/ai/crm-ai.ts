import type { SegmentCode } from "@/lib/ops/delivery-crm";

export type CrmNextBestAction = {
  churnRisk: "low" | "medium" | "high";
  summaryFr: string;
  summaryAr: string;
  nextActionFr: string;
  nextActionAr: string;
  allowedChannel: "whatsapp" | "email" | "sms" | "none";
  draftMessageFr: string | null;
  draftMessageAr: string | null;
};

/**
 * Pure Tier-0 CRM 360° Next Best Action & consent-gated outreach synthesizer.
 */
export function computeCrmNextBestAction(input: {
  name: string;
  validOrders: number;
  totalSpentTnd: number;
  aovTnd: number;
  cancelledOrReturned: number;
  daysSinceLastOrder: number | null;
  segments: readonly SegmentCode[];
  consent: {
    whatsapp_opt_in: boolean;
    sms_opt_in: boolean;
    email_opt_in: boolean;
  };
}): CrmNextBestAction {
  const firstName = input.name.trim().split(/\s+/)[0] || "Client";
  const allowedChannel: CrmNextBestAction["allowedChannel"] = input.consent.whatsapp_opt_in
    ? "whatsapp"
    : input.consent.email_opt_in
      ? "email"
      : input.consent.sms_opt_in
        ? "sms"
        : "none";

  const churnRisk: CrmNextBestAction["churnRisk"] =
    input.daysSinceLastOrder == null
      ? "medium"
      : input.daysSinceLastOrder >= 60
        ? "high"
        : input.daysSinceLastOrder >= 30
          ? "medium"
          : "low";

  const isVip = input.segments.includes("vip") || input.segments.includes("high_value");
  const isRisky = input.segments.includes("frequent_returns") || input.cancelledOrReturned >= 2;

  const summaryFr = `${input.validOrders} commande(s) valide(s) · LTV ${input.totalSpentTnd.toFixed(3)} DT (panier moy. ${input.aovTnd.toFixed(3)} DT)${input.daysSinceLastOrder != null ? ` · dernier achat il y a ${input.daysSinceLastOrder}j` : ""}.`;
  const summaryAr = `${input.validOrders} طلب(ات) صالحة · القيمة الإجمالية ${input.totalSpentTnd.toFixed(3)} د.ت (المتوسط ${input.aovTnd.toFixed(3)} د.ت).`;

  if (isRisky) {
    return {
      churnRisk,
      summaryFr,
      summaryAr,
      nextActionFr:
        "Vigilance COD/Retours : privilégier la confirmation téléphonique et l'échange taille avant expédition.",
      nextActionAr: "تنبيه إرجاع/إلغاء: يُنصح بالتأكيد الهاتفي قبل شحن الطلبات الجديدة.",
      allowedChannel: "none",
      draftMessageFr: null,
      draftMessageAr: null,
    };
  }

  let nextActionFr = "Entretenir la relation avec les nouveautés de sa catégorie favorite.";
  let nextActionAr = "إرسال مستجدات التشكيلة الجديدة للحفاظ على ولاء الحريف.";
  let draftMessageFr = `Bonjour ${firstName} 🌿\nMerci pour votre confiance chez Maison Noura ! Découvrez nos nouveautés de la semaine avec paiement à la livraison partout en Tunisie.`;
  let draftMessageAr = `مرحباً ${firstName} 🌿\nشكراً لثقتك بـ Maison Noura! اكتشف أحدث إضافاتنا لهذا الأسبوع مع الدفع عند الاستلام.`;

  if (isVip && churnRisk === "high") {
    nextActionFr =
      "Client VIP inactif (+60j) : envoyer une attention personnalisée (livraison offerte ou avant-première).";
    nextActionAr = "حريف VIP غير نشط (+60 يوماً): إرسال عرض مخصص أو معاينة حصرية.";
    draftMessageFr = `Bonjour ${firstName} 🌿\nVous nous manquez chez Maison Noura ! En tant que client(e) privilégié(e), profitez d'un accès prioritaire à nos nouveautés de saison.`;
    draftMessageAr = `مرحباً ${firstName} 🌿\nاشتقنا لك في Maison Noura! بصفتك من حرفائنا المميزين، يسعدنا دعوتك لاكتشاف تشكيلتنا الجديدة.`;
  } else if (isVip) {
    nextActionFr =
      "Client VIP actif : proposer une sélection complémentaire ou l'inscription au programme parrainage.";
    nextActionAr = "حريف VIP نشط: اقتراح منتجات مكملة أو برنامج الإحالة.";
  } else if (input.validOrders === 1) {
    nextActionFr = "Transformer le 1er achat en client fidèle (rappel points fidélité).";
    nextActionAr = "تحويل الشراء الأول إلى ولاء دائم عبر تذكير نقاط الولاء.";
  }

  return {
    churnRisk,
    summaryFr,
    summaryAr,
    nextActionFr,
    nextActionAr,
    allowedChannel,
    draftMessageFr: allowedChannel === "none" ? null : draftMessageFr,
    draftMessageAr: allowedChannel === "none" ? null : draftMessageAr,
  };
}

export function extractCartItemsSummaryText(rawItems: unknown): string {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return "Vos articles sélectionnés";
  }
  const names = rawItems
    .map((item) => {
      if (!item || typeof item !== "object") return "";
      const rec = item as Record<string, unknown>;
      const name = String(rec["name_fr"] ?? rec["name"] ?? rec["title"] ?? "").trim();
      const qty = Number(rec["qty"] ?? rec["quantity"] ?? 1);
      if (!name) return "";
      return qty > 1 ? `${qty}× ${name}` : name;
    })
    .filter(Boolean)
    .slice(0, 3);

  if (names.length === 0) return "Vos articles sélectionnés";
  return names.join(", ") + (rawItems.length > 3 ? ` (+${rawItems.length - 3})` : "");
}
