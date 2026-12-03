import { invalidateServerCache } from "@/lib/cache/server-cache.server";
import type { serviceClient } from "@/lib/notifications/outbox.server";

/** Starts and ends scheduled promotional prices (migration 0092). Silent before it is applied. */
export async function runScheduledPrices(admin: unknown): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (admin as any as ReturnType<typeof serviceClient> & { rpc: any }).rpc(
    "apply_scheduled_prices",
  );
  if (Number(data) > 0)
    await invalidateServerCache(["catalog", "shop", "product", "home", "promos"]);
}
