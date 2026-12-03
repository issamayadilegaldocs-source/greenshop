import type { SupabaseClient } from "@supabase/supabase-js";
import { invalidateServerCache } from "@/lib/cache/server-cache.server";
import type { Database } from "@/integrations/supabase/types";

/** Starts and ends scheduled promotional prices (migration 0092). */
export async function runScheduledPrices(admin: SupabaseClient<Database>): Promise<void> {
  const { data } = await admin.rpc("apply_scheduled_prices");
  if (Number(data) > 0) {
    await invalidateServerCache(["catalog", "shop", "product", "home", "promos"]);
  }
}
