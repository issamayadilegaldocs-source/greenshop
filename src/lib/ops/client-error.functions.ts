import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { enforceRateLimit } from "@/lib/rate-limit.server";
import { recordServerError } from "./error-log.server";

const input = z.object({
  path: z.string().startsWith("/").max(300),
  message: z.string().min(1).max(1000),
});

/** Journals a browser error: message and path only, scrubbed, no visitor identifier. */
export const reportClientError = createServerFn({ method: "POST" })
  .inputValidator((v: z.input<typeof input>) => input.parse(v))
  .handler(async ({ data }) => {
    // The limiter is callable with the publishable key only, not with the service key.
    const key = supabasePublishableKey();
    const anon = createClient(supabaseUrl(), key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createSupabaseFetch(key) },
    });
    await enforceRateLimit(anon, "error", 20, 600);
    // The "/navigateur" prefix tells these apart from server errors in the journal.
    await recordServerError(data.message, `http://x/navigateur${data.path}`);
  });
