export type CartRow = {
  created_at: string;
  updated_at: string;
  status: string;
  user_id: string | null;
  customer_phone: string | null;
  customer_email: string | null;
};
export type BuyerRow = {
  created_at: string;
  user_id: string | null;
  phone: string | null;
  email: string | null;
};

const phoneKey = (v: string | null) => (v ?? "").replace(/\D/g, "").slice(-8);
const mailKey = (v: string | null) => (v ?? "").trim().toLowerCase();

/**
 * Share of saved carts, idle for a day, with no later order from the same account, phone or e-mail.
 * Only carts of identifiable shoppers count, so it is an estimate. Null when there is none.
 */
export function abandonmentRatePct(carts: CartRow[], orders: BuyerRow[], now = Date.now()) {
  const seen = carts.filter(
    (c) =>
      now - Date.parse(c.updated_at) > 86_400_000 &&
      (c.user_id || phoneKey(c.customer_phone) || mailKey(c.customer_email)),
  );
  if (!seen.length) return null;
  const last = new Map<string, number>();
  for (const o of orders) {
    const at = Date.parse(o.created_at);
    for (const key of [o.user_id, phoneKey(o.phone), mailKey(o.email)]) {
      if (key) last.set(key, Math.max(at, last.get(key) ?? 0));
    }
  }
  const abandoned = seen.filter(
    (c) =>
      c.status !== "recovered" &&
      ![c.user_id, phoneKey(c.customer_phone), mailKey(c.customer_email)].some(
        (key) => key && (last.get(key) ?? 0) >= Date.parse(c.created_at),
      ),
  );
  return Math.round((abandoned.length / seen.length) * 100);
}
