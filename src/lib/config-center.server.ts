import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hydrateAppConfig } from "@/lib/config-center";

/**
 * F-50 on the server: the configuration centre is hydrated in the browser by the root route, so
 * server functions and crons load it here (all keys, service role) before applying a rule.
 * Cached for a minute per server instance; on failure the coded defaults stay in force.
 */
let loadedAt = 0;
let inflight: Promise<void> | null = null;

export async function ensureServerAppConfig(maxAgeMs = 60_000): Promise<void> {
  if (Date.now() - loadedAt < maxAgeMs) return;
  if (!inflight) {
    inflight = (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data } = await (supabaseAdmin as any).from("app_settings").select("key, value");
        if (Array.isArray(data)) {
          hydrateAppConfig(data);
          loadedAt = Date.now();
        }
      } catch {
        // keep defaults
      } finally {
        inflight = null;
      }
    })();
  }
  await inflight;
}
