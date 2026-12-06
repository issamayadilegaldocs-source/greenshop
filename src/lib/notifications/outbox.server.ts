import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseUrl } from "@/integrations/supabase/env";
import { buildOrderConfirmationEmail } from "../email/templates";
import { sendTransactionalEmail } from "../email/transactional.server";
import { sendSms } from "../sms/sms.server";
import { sendWhatsapp } from "../whatsapp/whatsapp.server";
import {
  renderBilingual,
  renderSms,
  renderTemplate,
  statusEmailSubject,
  TEMPLATE_KEY,
  type MessageTemplate,
  type NotificationEvent,
  type RenderCtx,
} from "./render";

type OutboxRow = {
  id: string;
  channel: "email" | "sms" | "whatsapp";
  event: NotificationEvent;
  recipient: string;
  order_id: string | null;
};

type Row = Record<string, unknown>;
type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\n/g, "<br/>");

export function serviceClient() {
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (!key) return null;
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Claims due rows (SKIP LOCKED), sends each one and records the outcome. A failed send is retried with
 * backoff by complete_notification; the unique dedupe_key on enqueue prevents duplicate rows.
 * Safe to call concurrently (cron + opportunistic call after an order).
 */
export async function processOutbox(
  admin: ReturnType<typeof serviceClient>,
  limit = 20,
): Promise<{ claimed: number; sent: number; failed: number }> {
  if (!admin) return { claimed: 0, sent: 0, failed: 0 };
  const rpc = admin.rpc.bind(admin) as unknown as Rpc;
  const { data, error } = await rpc("claim_notifications", { _limit: limit });
  if (error || !Array.isArray(data)) return { claimed: 0, sent: 0, failed: 0 };
  const rows = data as OutboxRow[];
  if (rows.length === 0) return { claimed: 0, sent: 0, failed: 0 };

  const { data: settings } = await admin.from("store_settings").select("*").maybeSingle();
  const s = (settings ?? {}) as Row;
  const emailRow = (
    await admin
      .from("email_provider_settings")
      .select("provider, api_key, from_email, from_name, auto_order_confirmation")
      .eq("id", 1)
      .maybeSingle()
  ).data;
  const templates = new Map(
    (
      (
        await admin
          .from("notification_templates")
          .select("event_key, channel, subject_fr, subject_ar, body_fr, body_ar, is_active")
      ).data ?? []
    ).map((t) => [t.event_key, t as MessageTemplate]),
  );
  const siteUrl = process.env["VITE_SITE_URL"] || "https://greenshop-drab.vercel.app";

  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const { data: order } = await admin
        .from("orders")
        .select(
          "reference, customer_name, total, payment_method, city, address, subtotal, discount_total, delivery_fee, stamp_duty, locale, user_id",
        )
        .eq("id", row.order_id ?? "")
        .maybeSingle();
      if (!order) {
        await rpc("complete_notification", { _id: row.id, _ok: true });
        continue;
      }
      const orderRec = order as typeof order & {
        locale?: string | null;
        stamp_duty?: number | null;
        user_id?: string | null;
      };
      let orderLocale: "fr" | "ar" =
        orderRec.locale === "ar" ? "ar" : orderRec.locale === "fr" ? "fr" : "fr";
      if (!orderRec.locale && orderRec.user_id) {
        const { data: prof } = await admin
          .from("profiles")
          .select("preferred_locale")
          .eq("id", orderRec.user_id)
          .maybeSingle();
        if (prof?.preferred_locale === "ar" || prof?.preferred_locale === "fr") {
          orderLocale = prof.preferred_locale;
        }
      }
      const ctx: RenderCtx = {
        storeName: String(s["store_name"] || "Maison Noura"),
        supportPhone: (s["support_phone"] as string | null) ?? null,
        siteUrl,
        reference: order.reference,
        customerName: order.customer_name,
        totalTnd: Number(order.total),
        paymentMethod: order.payment_method,
      };

      // The order confirmation e-mail keeps its itemised layout.
      const custom =
        row.channel === "email" && row.event === "order_created"
          ? null
          : renderTemplate(templates.get(TEMPLATE_KEY[row.event]), row.channel, ctx);

      if (row.channel === "sms") {
        const res = await sendSms(
          { to: row.recipient, text: custom?.text ?? renderSms(row.event, ctx) },
          s["sms_provider"] as string,
        );
        if (!res.sent) {
          throw new Error(res.reason || "sms_not_configured");
        }
      } else if (row.channel === "whatsapp") {
        const res = await sendWhatsapp({
          to: row.recipient,
          text: custom?.text ?? renderBilingual(row.event, ctx),
        });
        if (!res.sent) {
          throw new Error(res.reason || "whatsapp_not_configured");
        }
      } else {
        if (row.event === "order_created" && emailRow?.auto_order_confirmation === false) {
          await rpc("complete_notification", { _id: row.id, _ok: true });
          continue;
        }
        const dbProvider =
          emailRow?.provider === "resend"
            ? ("resend" as const)
            : emailRow?.provider === "brevo"
              ? ("brevo" as const)
              : undefined;
        const overrideConfig = {
          ...(dbProvider ? { provider: dbProvider } : {}),
          ...(emailRow?.api_key ? { apiKey: emailRow.api_key } : {}),
          ...(emailRow?.from_email ? { fromEmail: emailRow.from_email } : {}),
          ...(emailRow?.from_name ? { fromName: emailRow.from_name } : {}),
        };
        if (row.event === "order_created") {
          const { data: items } = await admin
            .from("order_items")
            .select("product_name, variant_label, quantity, unit_price, line_total")
            .eq("order_id", row.order_id ?? "");
          const mail = buildOrderConfirmationEmail({
            storeName: ctx.storeName,
            siteUrl,
            supportPhone: ctx.supportPhone ?? "",
            orderReference: order.reference,
            customerName: order.customer_name,
            city: order.city,
            address: order.address,
            items: (items ?? []).map((i) => ({
              name: i.product_name,
              variantLabel: i.variant_label,
              qty: i.quantity,
              unitPriceTnd: Number(i.unit_price),
              lineTotalTnd: Number(i.line_total),
            })),
            subtotalTnd: Number(order.subtotal),
            discountTnd: Number(order.discount_total),
            deliveryFeeTnd: Number(order.delivery_fee),
            stampDutyTnd: Number(orderRec.stamp_duty ?? 0),
            stampIncludedInTotal: Number(orderRec.stamp_duty ?? 0) > 0,
            totalTnd: Number(order.total),
            locale: orderLocale,
            deliveryMode:
              typeof (orderRec as Record<string, unknown>)["delivery_mode"] === "string"
                ? String((orderRec as Record<string, unknown>)["delivery_mode"])
                : null,
            promisedDispatchDate:
              typeof (orderRec as Record<string, unknown>)["promised_dispatch_date"] === "string"
                ? String((orderRec as Record<string, unknown>)["promised_dispatch_date"])
                : null,
          });
          const res = await sendTransactionalEmail({
            to: row.recipient,
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
            overrideConfig,
          });
          if (!res.sent) {
            throw new Error(res.reason || "email_not_configured");
          }
        } else {
          const text = custom?.text ?? renderBilingual(row.event, ctx);
          const res = await sendTransactionalEmail({
            to: row.recipient,
            subject: custom?.subject ?? statusEmailSubject(row.event, ctx),
            html: `<div dir="${orderLocale === "ar" ? "rtl" : "ltr"}" style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6">${esc(text)}</div>`,
            text,
            overrideConfig,
          });
          if (!res.sent) {
            throw new Error(res.reason || "email_not_configured");
          }
        }
      }
      await rpc("complete_notification", { _id: row.id, _ok: true });
      sent += 1;
    } catch (e) {
      failed += 1;
      await rpc("complete_notification", {
        _id: row.id,
        _ok: false,
        _error: e instanceof Error ? e.message : "send_failed",
      });
    }
  }
  return { claimed: rows.length, sent, failed };
}
