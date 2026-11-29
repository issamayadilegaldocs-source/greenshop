export type NotificationEvent =
  "order_created" | "status_confirmed" | "status_shipped" | "status_delivered" | "status_cancelled";

export type RenderCtx = {
  storeName: string;
  supportPhone: string | null;
  siteUrl: string;
  reference: string;
  customerName: string;
  totalTnd: number;
  paymentMethod: string;
};

const money = (n: number) => `${n.toFixed(3).replace(".", ",")} DT`;

/** Short SMS text (French only: Arabic SMS are UCS-2 and split at 70 characters). */
export function renderSms(event: NotificationEvent, c: RenderCtx): string {
  const track = `${c.siteUrl.replace(/\/$/, "")}/track-order`;
  const tail = c.supportPhone ? ` Contact: ${c.supportPhone}` : "";
  switch (event) {
    case "order_created":
      return c.paymentMethod === "cod"
        ? `${c.storeName}: commande ${c.reference} enregistree (${money(c.totalTnd)}, paiement a la livraison). Suivi: ${track}${tail}`
        : `${c.storeName}: commande ${c.reference} enregistree (${money(c.totalTnd)}). Suivi: ${track}${tail}`;
    case "status_confirmed":
      return `${c.storeName}: votre commande ${c.reference} est confirmee et en preparation.${tail}`;
    case "status_shipped":
      return `${c.storeName}: votre commande ${c.reference} est expediee. Suivi: ${track}${tail}`;
    case "status_delivered":
      return `${c.storeName}: commande ${c.reference} livree. Merci pour votre confiance !`;
    case "status_cancelled":
      return `${c.storeName}: votre commande ${c.reference} a ete annulee.${tail}`;
  }
}

const FR: Record<Exclude<NotificationEvent, "order_created">, string> = {
  status_confirmed: "est confirmée et en préparation",
  status_shipped: "a été expédiée",
  status_delivered: "a été livrée. Merci pour votre confiance !",
  status_cancelled: "a été annulée",
};
const AR: Record<Exclude<NotificationEvent, "order_created">, string> = {
  status_confirmed: "تم تأكيدها وهي قيد التجهيز",
  status_shipped: "تم شحنها",
  status_delivered: "تم تسليمها. شكراً لثقتكم!",
  status_cancelled: "تم إلغاؤها",
};

/** Bilingual body for WhatsApp and status e-mails. */
export function renderBilingual(event: NotificationEvent, c: RenderCtx): string {
  const track = `${c.siteUrl.replace(/\/$/, "")}/track-order`;
  if (event === "order_created") {
    return `${c.storeName} — Bonjour ${c.customerName}, votre commande ${c.reference} (${money(c.totalTnd)}) est enregistrée. Suivi : ${track}\n\n${c.storeName} — مرحباً ${c.customerName}، تم تسجيل طلبكم ${c.reference} (${money(c.totalTnd)}). التتبع: ${track}`;
  }
  return `${c.storeName} — Bonjour ${c.customerName}, votre commande ${c.reference} ${FR[event]}.\n\n${c.storeName} — مرحباً ${c.customerName}، طلبكم ${c.reference} ${AR[event]}.`;
}

export function statusEmailSubject(
  event: Exclude<NotificationEvent, "order_created">,
  c: RenderCtx,
) {
  return `${c.storeName} — commande ${c.reference} / طلب ${c.reference}`;
}
