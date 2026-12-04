export type FunnelOrder = { status: string; order_status_history: { to_status: string }[] };

const STAGES = [
  ["placed", []],
  [
    "confirmed",
    [
      "confirmed",
      "preparing",
      "ready_to_ship",
      "shipped",
      "out_for_delivery",
      "refused",
      "return_in_progress",
      "delivered",
    ],
  ],
  ["shipped", ["shipped", "out_for_delivery", "refused", "return_in_progress", "delivered"]],
  ["delivered", ["delivered"]],
] as const;

/** How many orders ever reached each step: one returned after delivery still counts as delivered. */
export function orderFunnel(orders: FunnelOrder[]) {
  return STAGES.map(([stage, reached]) => {
    const count =
      stage === "placed"
        ? orders.length
        : orders.filter((o) =>
            [o.status, ...o.order_status_history.map((h) => h.to_status)].some((s) =>
              (reached as readonly string[]).includes(s),
            ),
          ).length;
    return { stage, count, pct: orders.length ? Math.round((count / orders.length) * 100) : 0 };
  });
}
