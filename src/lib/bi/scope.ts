/**
 * Carrier and line filters (supplier, product, brand, category; cahier des charges §10.1). Totals
 * keep whole orders; line metrics keep only the lines matching every line filter.
 */
export type BiScope = {
  order: (orderId: string) => boolean;
  line: (orderId: string, itemId: string) => boolean;
};

export function biScope(
  carrierOrders: { order_id: string }[] | null,
  ...lineFilters: ({ order_id: string; order_item_id: string }[] | null)[]
): BiScope {
  const carried = carrierOrders && new Set(carrierOrders.map((r) => r.order_id));
  const active = lineFilters.filter((f) => f !== null);
  const sets = active.map((f) => new Set(f.map((x) => x.order_item_id)));
  // Item id to order id, for the lines that pass every filter.
  const lines = active.length ? new Map<string, string>() : null;
  for (const r of active[0] ?? []) {
    if (sets.every((s) => s.has(r.order_item_id))) {
      lines?.set(r.order_item_id, r.order_id);
    }
  }
  const matched = lines && new Set(lines.values());
  const order = (id: string) => (!carried || carried.has(id)) && (!matched || matched.has(id));
  return { order, line: (orderId, itemId) => order(orderId) && (!lines || lines.has(itemId)) };
}
