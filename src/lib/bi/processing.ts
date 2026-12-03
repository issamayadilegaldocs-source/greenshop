export type StatusEvent = { order_id: string; to_status: string; created_at: string };

const CONFIRMED_OR_LATER = new Set([
  "confirmed",
  "preparing",
  "ready_to_ship",
  "shipped",
  "out_for_delivery",
  "delivered",
  // These can only follow a confirmation, even when older orders have no history row for it.
  "refused",
  "return_in_progress",
  "returned",
]);

/**
 * Confirmation rate: orders that were confirmed (now or at some point) over all orders.
 * Processing time: mean hours from creation to first shipment, shipped orders only.
 */
export function processingKpis(
  orders: { id: string; status: string; created_at: string }[],
  events: StatusEvent[],
): { confirmationRatePct: number; avgProcessingHours: number | null } {
  const confirmed = new Set<string>();
  const shippedAt = new Map<string, number>();
  for (const e of events) {
    if (e.to_status === "confirmed") confirmed.add(e.order_id);
    if (e.to_status === "shipped") {
      const t = Date.parse(e.created_at);
      shippedAt.set(e.order_id, Math.min(t, shippedAt.get(e.order_id) ?? t));
    }
  }
  let ok = 0;
  const hours: number[] = [];
  for (const o of orders) {
    if (confirmed.has(o.id) || CONFIRMED_OR_LATER.has(o.status)) ok++;
    const t = shippedAt.get(o.id);
    if (t !== undefined) hours.push((t - Date.parse(o.created_at)) / 3_600_000);
  }
  return {
    confirmationRatePct: orders.length ? Math.round((ok / orders.length) * 1000) / 10 : 0,
    avgProcessingHours: hours.length
      ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10
      : null,
  };
}
