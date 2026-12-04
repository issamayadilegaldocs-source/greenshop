import { classifyCustomerSegments } from "@/lib/ops/delivery-crm";
import {
  customerMetrics,
  orderCustomerKey,
  resolveCustomerKey,
  segmentRules,
  segmentRuleText,
  type Merge,
} from "./segments";

type Order = {
  user_id: string | null;
  phone: string;
  status: string;
  total: number;
  created_at: string;
};

/** Nightly: stores each customer's segments with the rules that triggered them. */
export async function refreshCustomerSegments(client: unknown): Promise<number> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = client as any;
  const [{ data: settings }, { data: merges, error: mergeError }] = await Promise.all([
    db.from("store_settings").select("*").maybeSingle(),
    db.from("customer_merges").select("id, source_key, target_key").is("undone_at", null),
  ]);
  if (mergeError) throw new Error(mergeError.message);
  const orders: Order[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("orders")
      .select("user_id, phone, status, total, created_at")
      .is("archived_at", null)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    orders.push(...(data as Order[]));
    if (data.length < 1000) break;
  }
  const byCustomer = new Map<string, Order[]>();
  for (const o of orders) {
    const key = resolveCustomerKey(orderCustomerKey(o), (merges ?? []) as Merge[]);
    byCustomer.set(key, [...(byCustomer.get(key) ?? []), o]);
  }
  const rules = segmentRules(settings);
  const now = Date.now();
  const computed_at = new Date(now).toISOString();
  const rows = [...byCustomer].map(([customer_key, list]) => {
    const segments = classifyCustomerSegments(customerMetrics(list, now), rules);
    return {
      customer_key,
      segments,
      reasons: segments.map((s) => segmentRuleText(s, rules)[0]),
      computed_at,
    };
  });
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("customer_segments").upsert(rows.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }
  // Keys that disappeared (merged or archived) must not keep an old classification.
  await db.from("customer_segments").delete().lt("computed_at", computed_at);
  return rows.length;
}
