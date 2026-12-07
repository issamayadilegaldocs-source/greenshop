import { shouldSimulateExternalDispatch } from "@/lib/env-mode";
import { toE164Tunisia } from "../sms/sms.server";

/**
 * WhatsApp Cloud API (Meta). Needs WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID (server env).
 * Business-initiated messages require an approved template: set WHATSAPP_TEMPLATE_NAME (and optionally
 * WHATSAPP_TEMPLATE_LANG, default "fr"); the template receives {{1}} = text. Without a template a plain
 * text message is attempted (only delivered inside the 24 h customer-service window).
 */
export type WhatsappResult =
  { sent: true; id: string | null } | { sent: false; simulated: true; reason: string };

export async function sendWhatsapp(
  input: { to: string; text: string },
  fetchImpl: typeof fetch = fetch,
): Promise<WhatsappResult> {
  // Staging: never message real phone numbers.
  if (shouldSimulateExternalDispatch()) {
    return { sent: false, simulated: true, reason: "staging_simulation_mode" };
  }
  const token = process.env["WHATSAPP_TOKEN"]?.trim();
  const phoneId = process.env["WHATSAPP_PHONE_NUMBER_ID"]?.trim();
  if (!token || !phoneId)
    return { sent: false, simulated: true, reason: "whatsapp_not_configured" };
  const e164 = toE164Tunisia(input.to);
  if (!e164) throw new Error("invalid_whatsapp_recipient");
  const to = e164.slice(1);
  const template = process.env["WHATSAPP_TEMPLATE_NAME"]?.trim();
  const body = template
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: process.env["WHATSAPP_TEMPLATE_LANG"]?.trim() || "fr" },
          components: [
            { type: "body", parameters: [{ type: "text", text: input.text.slice(0, 900) }] },
          ],
        },
      }
    : { messaging_product: "whatsapp", to, type: "text", text: { body: input.text.slice(0, 900) } };
  const res = await fetchImpl(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`whatsapp_${res.status}`);
  const json = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[] };
  return { sent: true, id: json.messages?.[0]?.id ?? null };
}
