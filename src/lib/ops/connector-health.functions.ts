import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { serviceClient } from "@/lib/notifications/outbox.server";
import { probeConnector, type ConnectorProbeResult } from "./connector-health.server";

const testConnectorInput = z.object({
  code: z.string().trim().min(2).max(60),
});

/** Admin-only: runs a real lightweight probe for a connector and records health via service role. */
export const testConnector = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof testConnectorInput>) => testConnectorInput.parse(input))
  .handler(async ({ data, context }): Promise<ConnectorProbeResult> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || !isAdmin) {
      throw new Error("forbidden");
    }

    const admin = serviceClient();
    const dbConfig: NonNullable<Parameters<typeof probeConnector>[1]>["dbConfig"] = {};

    if (admin) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sb = admin as any;
      if (data.code === "openai") {
        const { data: ai } = await sb
          .from("ai_provider_settings")
          .select("openai_api_key")
          .eq("id", true)
          .maybeSingle();
        if (ai?.openai_api_key) dbConfig.openaiApiKey = String(ai.openai_api_key);
      } else if (data.code === "email") {
        const { data: em } = await sb
          .from("email_provider_settings")
          .select("provider, api_key")
          .limit(1)
          .maybeSingle();
        if (em?.api_key) {
          dbConfig.emailApiKey = String(em.api_key);
          dbConfig.emailProvider = String(em.provider ?? "");
        }
      } else if (data.code === "sms_whatsapp") {
        const { data: msg } = await sb
          .from("messaging_provider_settings")
          .select("whatsapp_access_token, whatsapp_phone_number_id, sms_api_key")
          .limit(1)
          .maybeSingle();
        if (msg) {
          dbConfig.whatsappToken = msg.whatsapp_access_token;
          dbConfig.whatsappPhoneId = msg.whatsapp_phone_number_id;
          dbConfig.smsApiKey = msg.sms_api_key;
        }
      } else if (data.code === "online_payment") {
        const { data: pg } = await sb
          .from("payment_gateway_settings")
          .select("provider_code, api_key")
          .eq("is_enabled", true)
          .limit(1)
          .maybeSingle();
        if (pg?.api_key) {
          dbConfig.paymentProvider = pg.provider_code;
          dbConfig.paymentApiKey = pg.api_key;
        }
      } else if (["aramex_tn", "first_delivery", "navex"].includes(data.code)) {
        const { data: dp } = await sb
          .from("delivery_providers")
          .select("api_base_url, config")
          .ilike("name", `%${data.code.replace("_tn", "").replace("_", " ")}%`)
          .limit(1)
          .maybeSingle();
        if (dp) {
          dbConfig.carrierEndpoint = dp.api_base_url;
          const cfg = dp.config as Record<string, unknown> | null;
          if (cfg && typeof cfg["api_key"] === "string") {
            dbConfig.carrierApiKey = cfg["api_key"];
          }
        }
      }
    }

    const result = await probeConnector(data.code, { dbConfig });

    // Only record ok / auth_error / error in connector_health_checks (never mark not_configured as outage)
    if (admin && result.status !== "not_configured") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (admin as any).rpc("record_connector_health", {
        _connector_code: data.code,
        _ok: result.status === "ok",
        _error:
          result.status === "ok"
            ? null
            : result.status === "auth_error"
              ? "auth_error"
              : (result.detail ?? "probe_failed"),
      });
    }

    return result;
  });

/** Public server function returning currently degraded connectors for UI fallbacks. */
export const getDegradedConnectors = createServerFn({ method: "GET" }).handler(
  async (): Promise<string[]> => {
    const admin = serviceClient();
    if (!admin) return [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (admin as any).rpc("get_degraded_connectors");
    if (error || !Array.isArray(data)) return [];
    return data as string[];
  },
);
