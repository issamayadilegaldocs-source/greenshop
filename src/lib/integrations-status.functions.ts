import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  anthropicApiKey,
  falApiKey,
  openAiApiKey,
  replicateApiToken,
  supabaseServiceRoleKey,
} from "@/integrations/supabase/secrets.server";
import { resolveEnvEmailConfig } from "@/lib/email/transactional.server";

export type IntegrationStatus = {
  key: string;
  label: string;
  configured: boolean;
  detail: string;
};

/**
 * Admin only. Reports whether each integration has its server-side settings present.
 * Presence only: no secret value leaves the server, and no provider is called here.
 */
export const getIntegrationStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<IntegrationStatus[]> => {
    const { data: isAdmin } = await context.supabase.rpc("is_admin");
    if (!isAdmin) throw new Error("Accès réservé aux administrateurs.");

    const email = resolveEnvEmailConfig();
    const env = (k: string) => Boolean(process.env[k]?.trim());
    const row = (
      key: string,
      label: string,
      configured: boolean,
      detail: string,
    ): IntegrationStatus => ({
      key,
      label,
      configured,
      detail,
    });
    return [
      row(
        "supabase",
        "Supabase (service role)",
        Boolean(supabaseServiceRoleKey()),
        "SUPABASE_SERVICE_ROLE_KEY",
      ),
      row("cron", "Tâches programmées", env("CRON_SECRET"), "CRON_SECRET"),
      row(
        "email",
        "E-mail transactionnel",
        email.provider !== "none",
        `EMAIL_PROVIDER=${email.provider}`,
      ),
      row(
        "whatsapp",
        "WhatsApp Business",
        env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_NUMBER_ID"),
        "WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID",
      ),
      row(
        "sms",
        "SMS",
        Boolean(env("TWILIO_ACCOUNT_SID") || env("SMS_API_KEY")),
        "TWILIO_* ou SMS_API_KEY",
      ),
      row(
        "openai",
        "OpenAI",
        Boolean(openAiApiKey()?.trim()),
        "OPENAI_API_KEY (ou clé enregistrée dans Configuration IA)",
      ),
      row(
        "anthropic",
        "Claude (Anthropic)",
        Boolean(anthropicApiKey()),
        "ANTHROPIC_API_KEY (ou clé enregistrée dans Configuration IA)",
      ),
      row("fal", "fal (vidéo)", Boolean(falApiKey()), "FAL_KEY"),
      row("replicate", "Replicate (vidéo)", Boolean(replicateApiToken()), "REPLICATE_API_TOKEN"),
      row("meta", "Meta Pixel / catalogue", false, "non branché dans le code"),
      row("tiktok", "TikTok", false, "non branché dans le code"),
      row("ga", "Google Analytics / Search Console", false, "non branché dans le code"),
      row(
        "carrier_api",
        "Transporteurs (API)",
        false,
        "voir la page Livraison, un transporteur à la fois",
      ),
    ];
  });
