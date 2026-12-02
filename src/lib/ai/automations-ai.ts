import type { WorkflowCondition } from "@/lib/bi/finance-bi";

export const WORKFLOW_ACTION_TYPES = [
  "notify_admin",
  "ai_score_risk",
  "ai_classify_text",
  "ai_draft_message",
] as const;

export type WorkflowActionType = (typeof WORKFLOW_ACTION_TYPES)[number];

export type AutomationTriggerEvent =
  "order_created" | "low_stock" | "order_delivered" | "abandoned_cart" | "cod_collected";

export type GeneratedWorkflowSpec = {
  source: "openai" | "local_parser";
  name_fr: string;
  name_ar: string;
  description_fr: string;
  trigger_event: AutomationTriggerEvent;
  conditionField: string;
  conditionOp: WorkflowCondition["op"];
  conditionValue: string;
  delay_minutes: number;
  actionType: WorkflowActionType;
  actionLabel: string;
  rationale_fr: string;
};

/**
 * Deterministic Tier-0 natural language parser for Tunisian e-commerce workflows.
 * Safely maps French/Arabic/Derja descriptions to structured trigger + condition + delay + non-destructive AI/ops action.
 */
export function parseAutomationPromptLocal(prompt: string): GeneratedWorkflowSpec {
  const raw = (prompt || "").trim();
  const lower = raw.toLowerCase();

  let trigger_event: AutomationTriggerEvent = "order_created";
  if (/(rupture|stock\s*faible|low\s*stock|مخزون|نفاد)/.test(lower)) {
    trigger_event = "low_stock";
  } else if (/(panier\s*abandon|abandoned|سلة\s*متروكة)/.test(lower)) {
    trigger_event = "abandoned_cart";
  } else if (/(encaiss|cod\s*collect|تحصيل)/.test(lower)) {
    trigger_event = "cod_collected";
  } else if (/(livr[ée]|delivered|مسلّم|تم\s*التوصيل)/.test(lower)) {
    trigger_event = "order_delivered";
  }

  // Delay extraction ("après 30 min", "dans 2h", "بعد 15 دقيقة")
  let delay_minutes = 0;
  const hourMatch = lower.match(/(\d+)\s*(?:h|heure|heures|ساعة|ساعات)\b/);
  const minMatch = lower.match(/(\d+)\s*(?:min|minute|minutes|دقيقة|دقائق)\b/);
  if (hourMatch) {
    delay_minutes = Math.min(10080, Number(hourMatch[1]!) * 60);
  } else if (minMatch) {
    delay_minutes = Math.min(10080, Number(minMatch[1]!));
  }

  // Condition extraction
  let conditionField =
    trigger_event === "low_stock"
      ? "available"
      : trigger_event === "abandoned_cart"
        ? "subtotal_tnd"
        : trigger_event === "cod_collected"
          ? "collected_tnd"
          : "total";
  let conditionOp: WorkflowCondition["op"] = trigger_event === "low_stock" ? "lte" : "gte";
  let conditionValue = trigger_event === "low_stock" ? "3" : "200";

  // City match
  const cities = [
    "tunis",
    "ariana",
    "ben arous",
    "manouba",
    "sousse",
    "sfax",
    "nabeul",
    "bizerte",
    "monastir",
    "mahdia",
    "kairouan",
    "gabes",
    "medenine",
    "gafsa",
    "djerba",
  ];
  const matchedCity = cities.find((c) => lower.includes(c));
  const amountMatch = lower.match(
    /(?:>|>=|plus\s+de|sup[ée]rieur\s+[àa]|أكثر\s+من|فوق)?\s*(\d+(?:[.,]\d+)?)\s*(?:dt|tnd|dinars?|دينار|د\.ت)/i,
  );
  const stockNumMatch = lower.match(/(?:<|<=|moins\s+de|أقل\s+من)\s*(\d+)/i);

  if (amountMatch) {
    conditionField =
      trigger_event === "abandoned_cart"
        ? "subtotal_tnd"
        : trigger_event === "cod_collected"
          ? "collected_tnd"
          : "total";
    conditionOp = /(?:<|<=|moins\s+de|أقل\s+من)/.test(lower) ? "lte" : "gte";
    conditionValue = amountMatch[1]!.replace(",", ".");
  } else if (trigger_event === "low_stock" && stockNumMatch) {
    conditionField = "available";
    conditionOp = "lte";
    conditionValue = stockNumMatch[1]!;
  } else if (matchedCity && trigger_event === "order_created") {
    conditionField = "city";
    conditionOp = "contains";
    conditionValue = matchedCity.charAt(0).toUpperCase() + matchedCity.slice(1);
  }

  // Non-destructive AI node selection
  let actionType: WorkflowActionType = "notify_admin";
  let actionLabel = "Notifier l'équipe opérations sur le Dashboard";

  if (/(risque|cod|confirmer\s*par\s*t[ée]l|فحص|مخاطر|تأكيد\s*هاتفي)/.test(lower)) {
    actionType = "ai_score_risk";
    actionLabel = "IA : Scorer le risque COD & préparer script d'appel FR/Derja";
  } else if (/(whatsapp|message|sms|email|relance|brouillon|رسالة|واتساب)/.test(lower)) {
    actionType = "ai_draft_message";
    actionLabel = "IA : Générer un brouillon personnalisé FR/AR (validation humaine)";
  } else if (/(class|cat[ée]gor|trier|motif|تصنيف|تحليل)/.test(lower)) {
    actionType = "ai_classify_text";
    actionLabel = "IA : Classifier l'intention / motif et taguer la fiche";
  }

  const triggerShortFr: Record<AutomationTriggerEvent, string> = {
    order_created: "Commande",
    low_stock: "Alerte Stock",
    order_delivered: "Livraison",
    abandoned_cart: "Panier abandonné",
    cod_collected: "Encaissement COD",
  };

  const triggerShortAr: Record<AutomationTriggerEvent, string> = {
    order_created: "طلب جديد",
    low_stock: "تنبيه مخزون",
    order_delivered: "توصيل طلب",
    abandoned_cart: "سلة متروكة",
    cod_collected: "تحصيل نقدي",
  };

  const name_fr =
    `${triggerShortFr[trigger_event]} (${conditionField} ${conditionOp} ${conditionValue}) → ${
      actionType === "ai_score_risk"
        ? "Score COD IA"
        : actionType === "ai_draft_message"
          ? "Brouillon WhatsApp IA"
          : actionType === "ai_classify_text"
            ? "Classification IA"
            : "Alerte Équipe"
    }`.slice(0, 90);

  const name_ar =
    `${triggerShortAr[trigger_event]} (${conditionField} ${conditionOp} ${conditionValue}) ← إجراء ذكي`.slice(
      0,
      90,
    );

  return {
    source: "local_parser",
    name_fr,
    name_ar,
    description_fr:
      raw.slice(0, 220) || "Scénario généré depuis une instruction en langage naturel.",
    trigger_event,
    conditionField,
    conditionOp,
    conditionValue,
    delay_minutes,
    actionType,
    actionLabel,
    rationale_fr:
      "Aucune action destructive automatique : les nœuds IA préparent un score, une classification ou un brouillon soumis à l'équipe.",
  };
}

/**
 * Simulates executing a workflow action (including non-destructive AI nodes) on a test payload.
 */
export function simulateWorkflowActionStep(
  action: { type: string; label: string },
  payload: Record<string, unknown>,
): { label: string; ok: boolean } {
  if (action.type === "ai_score_risk") {
    const total = Number(payload["total"] ?? 0);
    const score = total >= 250 ? 68 : 24;
    return {
      label: `${action.label} → Score risque simulé: ${score}/100 (${score >= 60 ? "Appel conseillé" : "Risque faible"})`,
      ok: true,
    };
  }
  if (action.type === "ai_draft_message") {
    const city = String(payload["city"] ?? "Tunis");
    return {
      label: `${action.label} → Brouillon prêt : « Bonjour, merci pour votre commande vers ${city}, confirmez-vous la livraison ? »`,
      ok: true,
    };
  }
  if (action.type === "ai_classify_text") {
    return {
      label: `${action.label} → Classification IA : Priorité opérationnelle standard`,
      ok: true,
    };
  }
  return { label: action.label, ok: true };
}
