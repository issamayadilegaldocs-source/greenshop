import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { withServerCache } from "@/lib/cache/server-cache.server";
import { shouldSimulateExternalDispatch } from "@/lib/env-mode";

const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

export type MetaPublicConfig = {
  pixel_id: string | null;
  pixel_enabled: boolean;
  capi_enabled: boolean;
};

export const getMetaPublicConfig = createServerFn({ method: "GET" }).handler(
  async (): Promise<MetaPublicConfig> =>
    withServerCache(
      "meta:public-config",
      { ttlSeconds: 300, swrSeconds: 900, tags: ["settings", "meta"] },
      async () => {
        const sb = publicClient();
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { data, error } = await (sb as any).rpc("get_meta_pixel_public_config");
          if (!error && data) return data as MetaPublicConfig;
        } catch {
          /* fallback */
        }
        return { pixel_id: null, pixel_enabled: false, capi_enabled: false };
      },
    ),
);

export type MetaAdminStatus = {
  pixelId: string;
  adAccountId: string;
  catalogId: string;
  hasAccessToken: boolean;
  accessTokenHint: string | null;
  testEventCode: string;
  pixelEnabled: boolean;
  capiEnabled: boolean;
  connectionStatus: "not_configured" | "connected" | "error";
  lastError: string | null;
  lastSyncAt: string | null;
};

export const getMetaAdminStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MetaAdminStatus> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (context.supabase as any).rpc("admin_get_meta_settings_status");
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return {
      pixelId: row?.pixel_id ?? "",
      adAccountId: row?.ad_account_id ?? "",
      catalogId: row?.catalog_id ?? "",
      hasAccessToken: Boolean(row?.has_access_token),
      accessTokenHint: row?.access_token_hint ?? null,
      testEventCode: row?.test_event_code ?? "",
      pixelEnabled: Boolean(row?.pixel_enabled),
      capiEnabled: Boolean(row?.capi_enabled),
      connectionStatus:
        (row?.connection_status as MetaAdminStatus["connectionStatus"]) ?? "not_configured",
      lastError: row?.last_error ?? null,
      lastSyncAt: row?.last_sync_at ?? null,
    };
  });

const saveMetaSchema = z.object({
  pixelId: z.string().trim().max(80).optional(),
  adAccountId: z.string().trim().max(80).optional(),
  catalogId: z.string().trim().max(80).optional(),
  capiAccessToken: z.string().trim().max(500).optional(),
  clearToken: z.boolean().optional(),
  testEventCode: z.string().trim().max(80).optional(),
  pixelEnabled: z.boolean().optional(),
  capiEnabled: z.boolean().optional(),
});

export const saveMetaAdminSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof saveMetaSchema>) => saveMetaSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).rpc("admin_save_meta_settings", {
      _pixel_id: data.pixelId ?? null,
      _ad_account_id: data.adAccountId ?? null,
      _catalog_id: data.catalogId ?? null,
      _capi_access_token: data.capiAccessToken || null,
      _clear_token: Boolean(data.clearToken),
      _test_event_code: data.testEventCode ?? null,
      _pixel_enabled: data.pixelEnabled ?? null,
      _capi_enabled: data.capiEnabled ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Real Meta Graph API connection test — never fakes success when token is missing or invalid. */
export const testMetaGraphConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({
      context,
    }): Promise<{ ok: true; accountName: string } | { ok: false; error: string }> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sb = context.supabase as any;
      const { data, error } = await sb.rpc("staff_get_meta_runtime_secrets");
      if (error) return { ok: false, error: error.message };
      const row = Array.isArray(data) ? data[0] : data;
      const token = row?.capi_access_token?.trim();
      if (!token) {
        return {
          ok: false,
          error:
            "Aucun Access Token Meta configuré. Générez un System User Token dans Meta Business Suite puis enregistrez-le.",
        };
      }

      try {
        const res = await fetch(
          `https://graph.facebook.com/v21.0/me?fields=id,name&access_token=${encodeURIComponent(token)}`,
        );
        const body = (await res.json().catch(() => ({}))) as {
          id?: string;
          name?: string;
          error?: { message?: string };
        };
        if (!res.ok || body.error) {
          const msg = body.error?.message || `Erreur Meta Graph API (${res.status})`;
          await sb.rpc("admin_save_meta_settings", {
            _connection_status: "error",
            _last_error: msg,
          });
          return { ok: false, error: msg };
        }
        await sb.rpc("admin_save_meta_settings", {
          _connection_status: "connected",
          _last_error: null,
        });
        return { ok: true, accountName: body.name || body.id || "Meta Business" };
      } catch {
        return { ok: false, error: "Impossible de contacter graph.facebook.com." };
      }
    },
  );

const capiTestSchema = z.object({
  eventName: z.enum([
    "PageView",
    "ViewContent",
    "Search",
    "AddToCart",
    "InitiateCheckout",
    "Purchase",
  ]),
  valueTnd: z.number().min(0).optional(),
});

/** Sends a real deduplicated Conversions API event when configured, or logs explicit skipped_unconfigured state. */
export const sendMetaCapiTestEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof capiTestSchema>) => capiTestSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: boolean; status: string; message: string }> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = context.supabase as any;
    const eventId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const { data: cfgData } = await sb.rpc("staff_get_meta_runtime_secrets");
    const row = Array.isArray(cfgData) ? cfgData[0] : cfgData;
    const pixelId = row?.pixel_id?.trim();
    const token = row?.capi_access_token?.trim();

    if (shouldSimulateExternalDispatch()) {
      // Staging: never send events to the real Meta pixel.
      await sb.from("meta_events_log").insert({
        event_id: eventId,
        event_name: data.eventName,
        source: "server_capi",
        value_tnd: data.valueTnd ?? null,
        status: "skipped_unconfigured",
        error_message: "Staging : envoi simulé, rien n'est transmis à Meta.",
      });
      return {
        ok: false,
        status: "skipped_unconfigured",
        message: "Staging : événement simulé (non envoyé à Meta).",
      };
    }

    if (!pixelId || !token) {
      await sb.from("meta_events_log").insert({
        event_id: eventId,
        event_name: data.eventName,
        source: "server_capi",
        value_tnd: data.valueTnd ?? null,
        status: "skipped_unconfigured",
        error_message: "Pixel ID ou Access Token Meta non configuré.",
      });
      return {
        ok: false,
        status: "skipped_unconfigured",
        message: "Événement journalisé (non envoyé : renseignez Pixel ID et Access Token Meta).",
      };
    }

    try {
      const payload = {
        data: [
          {
            event_name: data.eventName,
            event_time: Math.floor(Date.now() / 1000),
            event_id: eventId,
            action_source: "website",
            ...(data.valueTnd != null
              ? { custom_data: { currency: "TND", value: data.valueTnd } }
              : {}),
          },
        ],
        ...(row?.test_event_code ? { test_event_code: row.test_event_code } : {}),
      };
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        const errMsg = body.error?.message || `Meta CAPI HTTP ${res.status}`;
        await sb.from("meta_events_log").insert({
          event_id: eventId,
          event_name: data.eventName,
          source: "server_capi",
          value_tnd: data.valueTnd ?? null,
          status: "failed",
          error_message: errMsg,
        });
        return { ok: false, status: "failed", message: errMsg };
      }
      await sb.from("meta_events_log").insert({
        event_id: eventId,
        event_name: data.eventName,
        source: "server_capi",
        value_tnd: data.valueTnd ?? null,
        status: "sent",
      });
      return {
        ok: true,
        status: "sent",
        message: `Événement ${data.eventName} (${eventId}) envoyé à Meta CAPI !`,
      };
    } catch {
      return { ok: false, status: "failed", message: "Erreur réseau Meta Conversions API." };
    }
  });
