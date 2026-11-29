import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { invalidateServerCache, withServerCache } from "@/lib/cache/server-cache.server";
import { sanitizeGa4Id, sanitizeGtmId, sanitizeSiteVerification } from "./google-tracking";

const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

export type GoogleTrackingPublicConfig = {
  ga4_measurement_id: string | null;
  gtm_container_id: string | null;
  google_site_verification: string | null;
  google_enabled: boolean;
};

export const getGoogleTrackingPublicConfig = createServerFn({ method: "GET" }).handler(
  async (): Promise<GoogleTrackingPublicConfig> =>
    withServerCache(
      "google:public-config",
      { ttlSeconds: 300, swrSeconds: 900, tags: ["settings", "google"] },
      async () => {
        const sb = publicClient();
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { data, error } = await (sb as any).rpc("get_google_tracking_public_config");
          if (!error && data) {
            return {
              ga4_measurement_id: sanitizeGa4Id(data.ga4_measurement_id),
              gtm_container_id: sanitizeGtmId(data.gtm_container_id),
              google_site_verification: sanitizeSiteVerification(data.google_site_verification),
              google_enabled: Boolean(data.google_enabled),
            };
          }
        } catch {
          /* fallback when migration not applied yet */
        }
        return {
          ga4_measurement_id: null,
          gtm_container_id: null,
          google_site_verification: null,
          google_enabled: false,
        };
      },
    ),
);

export type GoogleAdminSettings = {
  ga4MeasurementId: string;
  gtmContainerId: string;
  googleSiteVerification: string;
  googleEnabled: boolean;
  updatedAt: string | null;
};

export const getGoogleAdminSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GoogleAdminSettings> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (context.supabase as any).rpc("admin_get_google_settings");
    if (error) throw new Error(error.message);
    return {
      ga4MeasurementId: String(data?.ga4_measurement_id ?? ""),
      gtmContainerId: String(data?.gtm_container_id ?? ""),
      googleSiteVerification: String(data?.google_site_verification ?? ""),
      googleEnabled: Boolean(data?.google_enabled),
      updatedAt: data?.updated_at ? String(data.updated_at) : null,
    };
  });

const saveGoogleSchema = z.object({
  ga4MeasurementId: z.string().trim().max(40).default(""),
  gtmContainerId: z.string().trim().max(40).default(""),
  googleSiteVerification: z.string().trim().max(128).default(""),
  googleEnabled: z.boolean().default(false),
});

export const saveGoogleAdminSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof saveGoogleSchema>) => saveGoogleSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    if (data.ga4MeasurementId && !sanitizeGa4Id(data.ga4MeasurementId)) {
      throw new Error("Format GA4 invalide (attendu : G-XXXXXXXXXX)");
    }
    if (data.gtmContainerId && !sanitizeGtmId(data.gtmContainerId)) {
      throw new Error("Format GTM invalide (attendu : GTM-XXXXXXX)");
    }
    if (data.googleSiteVerification && !sanitizeSiteVerification(data.googleSiteVerification)) {
      throw new Error("Code Google Search Console invalide");
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (context.supabase as any).rpc("admin_save_google_settings", {
      _ga4_measurement_id: data.ga4MeasurementId,
      _gtm_container_id: data.gtmContainerId,
      _google_site_verification: data.googleSiteVerification,
      _google_enabled: data.googleEnabled,
    });
    if (error) throw new Error(error.message);
    await invalidateServerCache(["settings", "google"]);
    return { ok: true };
  });
