import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { APP_VERSION } from "@/lib/app-version";

/**
 * F-44 / NF-13: Public health endpoint for uptime monitoring (UptimeRobot / BetterStack / Vercel).
 * Returns status, version, and DB reachability without leaking secrets or PII.
 */
export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const started = Date.now();
        let dbOk = false;
        try {
          const sb = createClient<Database>(supabaseUrl(), supabasePublishableKey(), {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { error } = await sb.from("store_settings").select("id").limit(1);
          dbOk = !error;
        } catch {
          dbOk = false;
        }
        const latencyMs = Date.now() - started;
        return new Response(
          JSON.stringify({
            ok: dbOk,
            status: dbOk ? "healthy" : "degraded",
            version: APP_VERSION,
            timestamp: new Date().toISOString(),
            checks: { db: dbOk ? "ok" : "error", latency_ms: latencyMs },
          }),
          {
            status: dbOk ? 200 : 503,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            },
          },
        );
      },
    },
  },
});
