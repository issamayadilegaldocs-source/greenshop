import type { Database } from "@/integrations/supabase/types";

// Statuses of migration 0068 are listed explicitly until `npm run db:types` regenerates the enum
// (the union is unchanged once it does).
export type OrderStatus =
  | Database["public"]["Enums"]["order_status"]
  | "ready_to_ship"
  | "unreachable"
  | "refused"
  | "return_in_progress";
export type PaymentStatus = Database["public"]["Enums"]["payment_status"];
export type ReturnStatus = Database["public"]["Enums"]["return_status"];
export type ReviewStatus = Database["public"]["Enums"]["review_status"];

export const ORDER_STATUS_LABELS: Record<OrderStatus, [string, string]> = {
  pending: ["En attente", "قيد الانتظار"],
  unreachable: ["Client injoignable", "الحريف غير متاح"],
  confirmed: ["Confirmée", "مؤكدة"],
  preparing: ["En préparation", "قيد التحضير"],
  ready_to_ship: ["Prête à expédier", "جاهزة للشحن"],
  shipped: ["Expédiée", "تم الشحن"],
  out_for_delivery: ["En cours de livraison", "قيد التوصيل"],
  refused: ["Refusée à la livraison", "مرفوضة عند التسليم"],
  return_in_progress: ["Retour en cours", "الإرجاع جارٍ"],
  delivered: ["Livrée", "تم التسليم"],
  cancelled: ["Annulée", "ملغاة"],
  returned: ["Retournée", "مرتجعة"],
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, [string, string]> = {
  unpaid: ["Non encaissé", "غير محصّل"],
  paid: ["Encaissé", "محصّل"],
  refunded: ["Remboursé", "مسترد"],
};

export const RETURN_STATUS_LABELS: Record<ReturnStatus, [string, string]> = {
  requested: ["Demandé", "مطلوب"],
  approved: ["Approuvé", "موافق عليه"],
  rejected: ["Refusé", "مرفوض"],
  received: ["Reçu", "مستلم"],
  processed: ["Traité", "تمت المعالجة"],
};

/** Next statuses staff can apply from the current one (mirrors `_apply_order_status`). */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "unreachable", "cancelled"],
  unreachable: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready_to_ship", "shipped", "cancelled"],
  ready_to_ship: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered", "refused", "cancelled"],
  out_for_delivery: ["delivered", "refused", "cancelled"],
  refused: ["return_in_progress", "returned"],
  return_in_progress: ["returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

export const ORDER_ACTION_LABELS: Partial<Record<OrderStatus, [string, string]>> = {
  confirmed: ["Confirmer", "تأكيد"],
  unreachable: ["Client injoignable", "غير متاح"],
  preparing: ["Préparer", "تحضير"],
  ready_to_ship: ["Prête à expédier", "جاهزة للشحن"],
  shipped: ["Expédier", "شحن"],
  refused: ["Refusée à la livraison", "مرفوضة"],
  return_in_progress: ["Retour en cours", "الإرجاع جارٍ"],
  out_for_delivery: ["En livraison", "قيد التوصيل"],
  delivered: ["Marquer livrée", "تم التسليم"],
  cancelled: ["Annuler", "إلغاء"],
  returned: ["Marquer retournée", "إرجاع"],
};

export const ORDER_ACTION_HELP: Partial<Record<OrderStatus, [string, string]>> = {
  confirmed: [
    "Confirmez après avoir joint le client. Le stock reste réservé jusqu'à l'expédition.",
    "أكد بعد الاتصال بالحريف. يبقى المخزون محجوزاً حتى الشحن.",
  ],
  unreachable: [
    "Le client ne répond pas. Le stock reste réservé : confirmez dès qu'il répond, ou annulez.",
    "الحريف لا يجيب. يبقى المخزون محجوزاً: أكد عند الرد أو ألغِ.",
  ],
  preparing: ["Les articles sont en cours de préparation.", "المنتجات قيد التحضير."],
  ready_to_ship: [
    "Colis emballé, en attente du transporteur.",
    "الطرد جاهز في انتظار شركة التوصيل.",
  ],
  refused: [
    "Le client a refusé le colis : il reste chez le transporteur. Aucune vente n'est comptabilisée.",
    "رفض الحريف الطرد: يبقى لدى شركة التوصيل. لا تُسجّل أي عملية بيع.",
  ],
  return_in_progress: [
    "Le colis revient vers l'entrepôt. Marquez-le retourné à réception : le stock sera remis en vente.",
    "الطرد في طريقه للمستودع. علّمه كمرتجع عند الاستلام ليعود للبيع.",
  ],
  shipped: [
    "Le colis a quitté l'entrepôt — le stock réservé est consommé.",
    "غادر الطرد المستودع — يُستهلك المخزون المحجوز.",
  ],
  out_for_delivery: ["Le livreur est en route.", "الموصل في الطريق."],
  delivered: [
    "Le client a reçu la commande. La vente est comptabilisée.",
    "استلم الحريف الطلب. تُسجّل عملية البيع.",
  ],
  cancelled: [
    "Le stock sera libéré ou remis en vente automatiquement.",
    "يُحرَّر المخزون أو يُعاد للبيع تلقائياً.",
  ],
  returned: [
    "La commande est marquée retournée : les articles non encore retournés sont réintégrés en stock et les écritures financières (CA, COGS) sont régularisées automatiquement.",
    "تم تعليم الطلب كمرتجع: تُعاد المنتجات المتبقية للمخزون وتُسوى القيود المالية تلقائياً.",
  ],
};

export function orderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case "pending":
      return "bg-amber-50 text-amber-900 border border-amber-200/90 hover:bg-amber-50";
    case "unreachable":
    case "refused":
      return "bg-red-50 text-red-900 border border-red-200/90 hover:bg-red-50";
    case "ready_to_ship":
      return "bg-purple-50 text-purple-900 border border-purple-200/90 hover:bg-purple-50";
    case "return_in_progress":
      return "bg-orange-50 text-orange-900 border border-orange-200/90 hover:bg-orange-50";
    case "confirmed":
      return "bg-sky-50 text-sky-900 border border-sky-200/90 hover:bg-sky-50";
    case "preparing":
      return "bg-indigo-50 text-indigo-900 border border-indigo-200/90 hover:bg-indigo-50";
    case "shipped":
      return "bg-violet-50 text-violet-900 border border-violet-200/90 hover:bg-violet-50";
    case "out_for_delivery":
      return "bg-cyan-50 text-cyan-900 border border-cyan-200/90 hover:bg-cyan-50";
    case "delivered":
      return "bg-emerald-50 text-emerald-900 border border-emerald-200/90 hover:bg-emerald-50";
    case "cancelled":
      return "bg-rose-50 text-rose-900 border border-rose-200/90 hover:bg-rose-50";
    case "returned":
      return "bg-orange-50 text-orange-900 border border-orange-200/90 hover:bg-orange-50";
    default:
      return "";
  }
}

export function orderStatusDotClass(status: OrderStatus): string {
  switch (status) {
    case "pending":
      return "bg-amber-500";
    case "unreachable":
    case "refused":
      return "bg-red-500";
    case "ready_to_ship":
      return "bg-purple-500";
    case "return_in_progress":
      return "bg-orange-500";
    case "confirmed":
      return "bg-sky-500";
    case "preparing":
      return "bg-indigo-500";
    case "shipped":
      return "bg-violet-500";
    case "out_for_delivery":
      return "bg-cyan-500";
    case "delivered":
      return "bg-emerald-500";
    case "cancelled":
      return "bg-rose-500";
    case "returned":
      return "bg-orange-500";
    default:
      return "bg-muted-foreground";
  }
}

export function paymentStatusBadgeClass(status: PaymentStatus): string {
  switch (status) {
    case "paid":
      return "bg-emerald-50 text-emerald-900 border border-emerald-200/90 hover:bg-emerald-50";
    case "refunded":
      return "bg-orange-50 text-orange-900 border border-orange-200/90 hover:bg-orange-50";
    default:
      return "bg-slate-100 text-slate-700 border border-slate-200/90 hover:bg-slate-100";
  }
}

export const TIMELINE_STEPS: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready_to_ship",
  "shipped",
  "out_for_delivery",
  "delivered",
];
