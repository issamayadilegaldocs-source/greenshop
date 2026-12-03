import type { Db } from "./common.server";

/** Cancels online orders left unpaid for 2 hours, releasing their stock (migration 0087). */
export async function expireUnpaidOnlineOrders(admin: Db): Promise<number> {
  const { data, error } = await admin.rpc("expire_unpaid_online_orders", { _minutes: 120 });
  if (error) {
    console.error("expire_unpaid_online_orders failed", error.message);
    return 0;
  }
  return Number(data ?? 0);
}
