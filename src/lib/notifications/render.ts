export type NotificationEvent =
  | "order_created"
  | "status_confirmed"
  | "status_preparing"
  | "status_shipped"
  | "status_delivered"
  | "status_cancelled"
  | "status_returned"
  | "pickup_ready";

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
    case "status_preparing":
      return `${c.storeName}: votre commande ${c.reference} est en cours de preparation.${tail}`;
    case "status_returned":
      return `${c.storeName}: le retour de la commande ${c.reference} est enregistre.${tail}`;
    case "status_shipped":
      return `${c.storeName}: votre commande ${c.reference} est expediee. Suivi: ${track}${tail}`;
    case "status_delivered":
      return `${c.storeName}: commande ${c.reference} livree. Merci pour votre confiance !`;
    case "status_cancelled":
      return `${c.storeName}: votre commande ${c.reference} a ete annulee.${tail}`;
    case "pickup_ready":
      return `${c.storeName}: votre commande ${c.reference} est prete au retrait en magasin.${tail}`;
  }
}

const FR: Record<Exclude<NotificationEvent, "order_created">, string> = {
  status_confirmed: "est confirmée et en préparation",
  status_preparing: "est en cours de préparation",
  status_returned: "a été enregistrée comme retournée",
  status_shipped: "a été expédiée",
  status_delivered: "a été livrée. Merci pour votre confiance !",
  status_cancelled: "a été annulée",
  pickup_ready: "est prête au retrait en magasin",
};
const AR: Record<Exclude<NotificationEvent, "order_created">, string> = {
  status_confirmed: "تم تأكيدها وهي قيد التجهيز",
  status_preparing: "قيد التحضير",
  status_returned: "تم تسجيل إرجاعها",
  status_shipped: "تم شحنها",
  status_delivered: "تم تسليمها. شكراً لثقتكم!",
  status_cancelled: "تم إلغاؤها",
  pickup_ready: "جاهزة للاستلام من المتجر",
};

/** Bilingual body for WhatsApp and status e-mails. */
export function renderBilingual(event: NotificationEvent, c: RenderCtx): string {
  const track = `${c.siteUrl.replace(/\/$/, "")}/track-order`;
  if (event === "order_created") {
    return `${c.storeName} — Bonjour ${c.customerName}, votre commande ${c.reference} (${money(c.totalTnd)}) est enregistrée. Suivi : ${track}\n\n${c.storeName} — مرحباً ${c.customerName}، تم تسجيل طلبكم ${c.reference} (${money(c.totalTnd)}). التتبع: ${track}`;
  }
  return `${c.storeName} — Bonjour ${c.customerName}, votre commande ${c.reference} ${FR[event]}.\n\n${c.storeName} — مرحباً ${c.customerName}، طلبكم ${c.reference} ${AR[event]}.`;
}

export type MessageTemplate = {
  channel: string;
  subject_fr: string;
  subject_ar: string;
  body_fr: string;
  body_ar: string;
  is_active: boolean;
};

/** Key in `notification_templates` for each outbox event. */
export const TEMPLATE_KEY: Record<NotificationEvent, string> = {
  order_created: "order_created",
  status_confirmed: "order_confirmed",
  status_preparing: "order_preparing",
  status_returned: "order_returned",
  status_shipped: "order_shipped",
  status_delivered: "order_delivered",
  status_cancelled: "order_cancelled",
  pickup_ready: "pickup_ready",
};

/**
 * The admin's wording, for the template's own channel only. Returns null (use the built-in text) when
 * the template is inactive, for another channel, or holds a variable that cannot be filled.
 */
export function renderTemplate(t: MessageTemplate | undefined, channel: string, c: RenderCtx) {
  if (!t?.is_active || t.channel !== channel) return null;
  const track = `${c.siteUrl.replace(/\/$/, "")}/track-order`;
  const fill = (text: string, ar: boolean) => {
    const vars: Record<string, string> = {
      ref: c.reference,
      name: c.customerName,
      total: c.totalTnd.toFixed(3).replace(".", ","),
      tracking: track,
      payment:
        c.paymentMethod === "cod"
          ? ar
            ? "الدفع عند الاستلام"
            : "paiement à la livraison"
          : ar
            ? "الدفع الإلكتروني"
            : "paiement en ligne",
    };
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m);
  };
  const fr = fill(t.body_fr, false).trim();
  const ar = fill(t.body_ar, true).trim();
  const subject = `${fill(t.subject_fr, false)} / ${fill(t.subject_ar, true)}`;
  if (!fr || `${fr}${ar}${subject}`.includes("{{")) return null;
  // SMS stays French only, without accents: they would switch it to UCS-2 (70 characters per segment).
  if (channel === "sms") return { subject, text: fr.normalize("NFD").replace(/[̀-ͯ]/g, "") };
  return { subject, text: ar ? `${fr}\n\n${ar}` : fr };
}

export function statusEmailSubject(
  event: Exclude<NotificationEvent, "order_created">,
  c: RenderCtx,
) {
  return `${c.storeName} — commande ${c.reference} / طلب ${c.reference}`;
}
