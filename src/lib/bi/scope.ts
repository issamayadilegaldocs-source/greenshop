/**
 * Carrier and supplier filters (cahier des charges §15.3). Totals keep whole orders; line metrics
 * keep only the lines drawn from the supplier's batches.
 */
export type BiScope = {
  order: (orderId: string) => boolean;
  line: (orderId: string, itemId: string) => boolean;
};

export function biScope(
  carrierOrders: { order_id: string }[] | null,
  supplierLines: { order_id: string; order_item_id: string }[] | null,
): BiScope {
  const carried = carrierOrders && new Set(carrierOrders.map((r) => r.order_id));
  const supplied = supplierLines && new Set(supplierLines.map((r) => r.order_id));
  const lines = supplierLines && new Set(supplierLines.map((r) => r.order_item_id));
  const order = (id: string) => (!carried || carried.has(id)) && (!supplied || supplied.has(id));
  return { order, line: (orderId, itemId) => order(orderId) && (!lines || lines.has(itemId)) };
}
