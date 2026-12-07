import { shouldSimulateExternalDispatch } from "@/lib/env-mode";

export type EmailProviderName = "resend" | "brevo" | "none";

export type ResolvedEmailConfig = {
  provider: EmailProviderName;
  apiKey: string | null;
  fromEmail: string;
  fromName: string;
  source: "env" | "db" | "none";
};

export type SendEmailResult =
  | { sent: true; provider: "resend" | "brevo"; messageId: string }
  | { sent: false; simulated: true; provider: EmailProviderName; reason: string };

export function resolveEnvEmailConfig(): ResolvedEmailConfig {
  const resendKey = process.env["RESEND_API_KEY"]?.trim() || "";
  const brevoKey = process.env["BREVO_API_KEY"]?.trim() || "";
  const preferred = (process.env["EMAIL_PROVIDER"] || "").toLowerCase();
  const fromEmail = process.env["EMAIL_FROM"]?.trim() || "commandes@maisonnoura.tn";
  const fromName = process.env["EMAIL_FROM_NAME"]?.trim() || "Maison Noura";

  if (preferred === "brevo" && brevoKey) {
    return { provider: "brevo", apiKey: brevoKey, fromEmail, fromName, source: "env" };
  }
  if (resendKey) {
    return { provider: "resend", apiKey: resendKey, fromEmail, fromName, source: "env" };
  }
  if (brevoKey) {
    return { provider: "brevo", apiKey: brevoKey, fromEmail, fromName, source: "env" };
  }
  return { provider: "none", apiKey: null, fromEmail, fromName, source: "none" };
}

export async function sendTransactionalEmail(input: {
  to: string;
  subject: string;
  html: string;
  text?: string | undefined;
  overrideConfig?: Partial<ResolvedEmailConfig> | undefined;
}): Promise<SendEmailResult> {
  if (shouldSimulateExternalDispatch()) {
    return {
      sent: false,
      simulated: true,
      provider: "none",
      reason: "staging_simulation_mode",
    };
  }
  const envCfg = resolveEnvEmailConfig();
  const provider: EmailProviderName =
    input.overrideConfig?.provider && input.overrideConfig.provider !== "none"
      ? input.overrideConfig.provider
      : envCfg.provider;
  const apiKey = input.overrideConfig?.apiKey?.trim() || envCfg.apiKey;
  const fromEmail = input.overrideConfig?.fromEmail?.trim() || envCfg.fromEmail;
  const fromName = input.overrideConfig?.fromName?.trim() || envCfg.fromName;

  if (!apiKey || provider === "none") {
    return {
      sent: false,
      simulated: true,
      provider: "none",
      reason:
        "Clé API e-mail non configurée. Ajoutez RESEND_API_KEY ou BREVO_API_KEY dans Vercel (ou dans Paramètres E-mail).",
    };
  }

  if (provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${fromName} <${fromEmail}>`,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        ...(input.text ? { text: input.text } : {}),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      throw new Error(body.message || `Resend HTTP ${res.status}`);
    }
    return { sent: true, provider: "resend", messageId: body.id || `resend-${Date.now()}` };
  }

  // Brevo v3 SMTP API
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
      to: [{ email: input.to }],
      subject: input.subject,
      htmlContent: input.html,
      ...(input.text ? { textContent: input.text } : {}),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
  if (!res.ok) {
    throw new Error(body.message || `Brevo HTTP ${res.status}`);
  }
  return { sent: true, provider: "brevo", messageId: body.messageId || `brevo-${Date.now()}` };
}
