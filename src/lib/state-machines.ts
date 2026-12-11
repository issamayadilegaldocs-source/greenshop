import { supabase } from "@/integrations/supabase/client";

export type StateDomain = "order" | "shipment" | "collection";

export type OrderMachineState =
  | "DRAFT"
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "PROCESSING"
  | "READY_TO_PACK"
  | "PACKED"
  | "CANCELLED"
  | "COMPLETED"
  | "REVIEW_REQUIRED";

export type ShipmentMachineState =
  | "NOT_CREATED"
  | "LABEL_CREATED"
  | "READY_FOR_PICKUP"
  | "HANDED_OVER"
  | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "DELIVERY_FAILED"
  | "RETURN_TO_SENDER"
  | "RETURNED";

export type CollectionMachineState =
  | "NOT_DUE"
  | "COD_DUE"
  | "CARRIER_REPORTED_COLLECTED"
  | "PARTIALLY_REMITTED"
  | "REMITTED"
  | "RECONCILED"
  | "DISPUTED"
  | "REFUND_PENDING"
  | "REFUNDED";

export const ORDER_MACHINE_LABELS: Record<OrderMachineState, [string, string]> = {
  DRAFT: ["Brouillon", "مسودة"],
  PENDING_CONFIRMATION: ["À confirmer", "بانتظار التأكيد"],
  CONFIRMED: ["Confirmée", "مؤكدة"],
  PROCESSING: ["En préparation", "قيد التحضير"],
  READY_TO_PACK: ["Prête à emballer", "جاهزة للتغليف"],
  PACKED: ["Emballée", "مغلّفة"],
  CANCELLED: ["Annulée", "ملغاة"],
  COMPLETED: ["Terminée", "مكتملة"],
  REVIEW_REQUIRED: ["Revue requise", "مراجعة مطلوبة"],
};

export const SHIPMENT_MACHINE_LABELS: Record<ShipmentMachineState, [string, string]> = {
  NOT_CREATED: ["Non créée", "لم تُنشأ"],
  LABEL_CREATED: ["Étiquette créée", "تم إنشاء الملصق"],
  READY_FOR_PICKUP: ["Prête pour ramassage", "جاهزة للاستلام"],
  HANDED_OVER: ["Remise transporteur", "سُلّمت للناقل"],
  IN_TRANSIT: ["En transit", "في الطريق"],
  OUT_FOR_DELIVERY: ["En livraison", "قيد التوصيل"],
  DELIVERED: ["Livrée", "تم التسليم"],
  DELIVERY_FAILED: ["Échec livraison", "فشل التوصيل"],
  RETURN_TO_SENDER: ["Retour expéditeur", "في طريق الإرجاع"],
  RETURNED: ["Retournée", "تم الإرجاع"],
};

export const COLLECTION_MACHINE_LABELS: Record<CollectionMachineState, [string, string]> = {
  NOT_DUE: ["Non exigible", "غير مستحق"],
  COD_DUE: ["COD à recevoir", "COD مستحق"],
  CARRIER_REPORTED_COLLECTED: ["Déclaré collecté", "مصرّح بالتحصيل"],
  PARTIALLY_REMITTED: ["Partiellement versé", "محوّل جزئياً"],
  REMITTED: ["Versé", "تم التحويل"],
  RECONCILED: ["Rapproché", "مطابق مالياً"],
  DISPUTED: ["En litige", "متنازع عليه"],
  REFUND_PENDING: ["Remboursement en attente", "استرداد قيد الانتظار"],
  REFUNDED: ["Remboursé", "مسترد"],
};

export const ORDER_MACHINE_TRANSITIONS: Record<OrderMachineState, OrderMachineState[]> = {
  DRAFT: ["PENDING_CONFIRMATION", "CANCELLED"],
  PENDING_CONFIRMATION: ["CONFIRMED", "REVIEW_REQUIRED", "CANCELLED"],
  REVIEW_REQUIRED: ["CONFIRMED", "PROCESSING", "CANCELLED", "COMPLETED"],
  CONFIRMED: ["PROCESSING", "REVIEW_REQUIRED", "CANCELLED"],
  PROCESSING: ["READY_TO_PACK", "PACKED", "REVIEW_REQUIRED", "CANCELLED"],
  READY_TO_PACK: ["PACKED", "REVIEW_REQUIRED", "CANCELLED"],
  PACKED: ["COMPLETED", "REVIEW_REQUIRED", "CANCELLED"],
  CANCELLED: [],
  COMPLETED: [],
};

export const SHIPMENT_MACHINE_TRANSITIONS: Record<ShipmentMachineState, ShipmentMachineState[]> = {
  NOT_CREATED: ["LABEL_CREATED", "READY_FOR_PICKUP"],
  LABEL_CREATED: ["READY_FOR_PICKUP", "HANDED_OVER", "NOT_CREATED"],
  READY_FOR_PICKUP: ["HANDED_OVER", "IN_TRANSIT"],
  HANDED_OVER: [
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "DELIVERY_FAILED",
    "RETURN_TO_SENDER",
  ],
  IN_TRANSIT: ["OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED", "RETURN_TO_SENDER"],
  OUT_FOR_DELIVERY: ["DELIVERED", "DELIVERY_FAILED", "RETURN_TO_SENDER"],
  DELIVERY_FAILED: ["OUT_FOR_DELIVERY", "RETURN_TO_SENDER", "DELIVERED"],
  RETURN_TO_SENDER: ["RETURNED"],
  DELIVERED: [],
  RETURNED: [],
};

export const COLLECTION_MACHINE_TRANSITIONS: Record<
  CollectionMachineState,
  CollectionMachineState[]
> = {
  NOT_DUE: ["COD_DUE", "REMITTED", "RECONCILED", "REFUND_PENDING"],
  COD_DUE: [
    "CARRIER_REPORTED_COLLECTED",
    "PARTIALLY_REMITTED",
    "REMITTED",
    "RECONCILED",
    "DISPUTED",
    "NOT_DUE",
  ],
  CARRIER_REPORTED_COLLECTED: ["PARTIALLY_REMITTED", "REMITTED", "RECONCILED", "DISPUTED"],
  PARTIALLY_REMITTED: ["REMITTED", "RECONCILED", "DISPUTED"],
  REMITTED: ["RECONCILED", "DISPUTED"],
  DISPUTED: [
    "CARRIER_REPORTED_COLLECTED",
    "PARTIALLY_REMITTED",
    "REMITTED",
    "RECONCILED",
    "REFUND_PENDING",
  ],
  REFUND_PENDING: ["REFUNDED", "DISPUTED"],
  RECONCILED: [],
  REFUNDED: [],
};

export const TERMINAL_STATES: Record<StateDomain, readonly string[]> = {
  order: ["CANCELLED", "COMPLETED"],
  shipment: ["DELIVERED", "RETURNED"],
  collection: ["RECONCILED", "REFUNDED"],
};

export function isTerminalState(domain: StateDomain, state: string): boolean {
  return TERMINAL_STATES[domain].includes(state);
}

export function getAllowedNextStates(
  domain: StateDomain,
  current: string,
  allowReopen = false,
): string[] {
  if (domain === "order") {
    if (allowReopen && isTerminalState("order", current)) return ["REVIEW_REQUIRED"];
    return ORDER_MACHINE_TRANSITIONS[current as OrderMachineState] ?? [];
  }
  if (domain === "shipment") {
    if (allowReopen && isTerminalState("shipment", current)) {
      return ["RETURN_TO_SENDER", "DELIVERY_FAILED"];
    }
    return SHIPMENT_MACHINE_TRANSITIONS[current as ShipmentMachineState] ?? [];
  }
  if (allowReopen && isTerminalState("collection", current)) {
    return ["DISPUTED", "REFUND_PENDING"];
  }
  return COLLECTION_MACHINE_TRANSITIONS[current as CollectionMachineState] ?? [];
}

export function canTransitionDomainState(
  domain: StateDomain,
  from: string,
  to: string,
  allowReopen = false,
): boolean {
  if (from === to) return false;
  return getAllowedNextStates(domain, from, allowReopen).includes(to);
}

export function stateLabel(domain: StateDomain, state: string, locale: "fr" | "ar" = "fr"): string {
  const idx = locale === "ar" ? 1 : 0;
  if (domain === "order") {
    return ORDER_MACHINE_LABELS[state as OrderMachineState]?.[idx] ?? state;
  }
  if (domain === "shipment") {
    return SHIPMENT_MACHINE_LABELS[state as ShipmentMachineState]?.[idx] ?? state;
  }
  return COLLECTION_MACHINE_LABELS[state as CollectionMachineState]?.[idx] ?? state;
}

export type TransitionDomainResult = {
  ok: boolean;
  idempotent_replay: boolean;
  event_id: string;
  order_id: string;
  domain: StateDomain;
  from_state: string;
  to_state: string;
  created_at: string;
};

export type OrderStateEventRow = {
  id: string;
  order_id: string;
  domain: StateDomain;
  from_state: string;
  to_state: string;
  actor_id: string | null;
  source: string;
  reason: string | null;
  idempotency_key: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export async function transitionOrderDomainState(params: {
  orderId: string;
  domain: StateDomain;
  toState: string;
  reason?: string | undefined;
  source?: string | undefined;
  idempotencyKey?: string | undefined;
  allowReopen?: boolean | undefined;
  metadata?: Record<string, unknown> | undefined;
}): Promise<TransitionDomainResult> {
  const { data, error } = await db.rpc("transition_order_domain_state", {
    _order_id: params.orderId,
    _domain: params.domain,
    _to_state: params.toState,
    _reason: params.reason ?? null,
    _source: params.source ?? "admin",
    _idempotency_key: params.idempotencyKey ?? null,
    _allow_reopen: params.allowReopen ?? false,
    _metadata: params.metadata ?? {},
  });
  if (error) throw error;
  return data as TransitionDomainResult;
}

export async function fetchOrderStateEvents(orderId: string): Promise<OrderStateEventRow[]> {
  const { data, error } = await db
    .from("order_state_events")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as OrderStateEventRow[];
}
