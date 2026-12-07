/**
 * Generic SMS adapter. Provider is chosen by SMS_PROVIDER (env) or the store setting:
 *  - "twilio":  TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + (TWILIO_FROM | TWILIO_MESSAGING_SERVICE_SID)
 *  - "generic": POST JSON {to, message, from} to SMS_API_URL with `Authorization: Bearer SMS_API_KEY`
 *               (adapt the body in one place below for a Tunisian gateway)
 *  - "log":     nothing is sent (default, safe for staging)
 * Secrets stay in server environment variables only.
 */
import { shouldSimulateExternalDispatch } from "@/lib/env-mode";
export type SmsProviderName = "log" | "twilio" | "generic";

export type SmsResult =
  | { sent: true; provider: SmsProviderName; id: string | null }
  | { sent: false; simulated: true; provider: SmsProviderName; reason: string };

/** "20 123 456", "+216 20123456", "0021620123456" -> "+21620123456"; null when not a Tunisian mobile/landline. */
export function toE164Tunisia(raw: string): string | null {
  let d = raw.replace(/[^0-9]/g, "");
  if (d.startsWith("00216")) d = d.slice(5);
  else if (d.startsWith("216") && d.length === 11) d = d.slice(3);
  return /^[2-9][0-9]{7}$/.test(d) ? `+216${d}` : null;
}

export function resolveSmsProvider(setting?: string | null): SmsProviderName {
  const v = (process.env["SMS_PROVIDER"] || setting || "log").toLowerCase();
  return v === "twilio" || v === "generic" ? v : "log";
}

export async function sendSms(
  input: { to: string; text: string },
  settingProvider?: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<SmsResult> {
  const provider = resolveSmsProvider(settingProvider);
  const to = toE164Tunisia(input.to);
  if (!to) throw new Error("invalid_sms_recipient");
  // Staging: never text real phone numbers.
  if (shouldSimulateExternalDispatch()) {
    return { sent: false, simulated: true, provider, reason: "staging_simulation_mode" };
  }
  const text = input.text.slice(0, 640);

  if (provider === "twilio") {
    const sid = process.env["TWILIO_ACCOUNT_SID"]?.trim();
    const token = process.env["TWILIO_AUTH_TOKEN"]?.trim();
    const from = process.env["TWILIO_FROM"]?.trim();
    const service = process.env["TWILIO_MESSAGING_SERVICE_SID"]?.trim();
    if (!sid || !token || (!from && !service)) {
      return { sent: false, simulated: true, provider, reason: "twilio_not_configured" };
    }
    const body = new URLSearchParams({ To: to, Body: text });
    if (service) body.set("MessagingServiceSid", service);
    else if (from) body.set("From", from);
    const res = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    if (!res.ok) throw new Error(`twilio_${res.status}`);
    const json = (await res.json().catch(() => ({}))) as { sid?: string };
    return { sent: true, provider, id: json.sid ?? null };
  }

  if (provider === "generic") {
    const url = process.env["SMS_API_URL"]?.trim();
    const key = process.env["SMS_API_KEY"]?.trim();
    if (!url) return { sent: false, simulated: true, provider, reason: "sms_api_not_configured" };
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        to,
        message: text,
        from: process.env["SMS_SENDER_ID"]?.trim() || undefined,
      }),
    });
    if (!res.ok) throw new Error(`sms_gateway_${res.status}`);
    return { sent: true, provider, id: null };
  }

  return { sent: false, simulated: true, provider: "log", reason: "provider_log" };
}
