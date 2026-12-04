export type MerchRule = { product_id: string; action: string };

/** Excluded products leave the block; pinned ones lead it when `pins` is on. */
export function rankIds(ids: string[], rules: MerchRule[], pins: boolean): string[] {
  const excluded = new Set(rules.filter((r) => r.action === "exclude").map((r) => r.product_id));
  const pinned = pins ? rules.filter((r) => r.action === "pin").map((r) => r.product_id) : [];
  return [...new Set([...pinned, ...ids])].filter((id) => !excluded.has(id)).slice(0, 8);
}

/** Unavailable products go last, and come back on their own once restocked. */
export const availableFirst = <T extends { in_stock: boolean }>(cards: T[]) =>
  [...cards].sort((a, b) => Number(b.in_stock) - Number(a.in_stock));
