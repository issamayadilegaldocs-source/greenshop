// Shared by the gateway adapters. Server only: reads gateway secrets and writes payment status.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = any;

export type GatewayConfig = { merchantId: string; apiKey: string; live: boolean };

export async function gatewayConfig(admin: Db, provider: string): Promise<GatewayConfig | null> {
  const { data } = await admin
    .from("payment_gateway_settings")
    .select("is_enabled, merchant_or_wallet_id, api_key, mode")
    .eq("provider_code", provider)
    .maybeSingle();
  if (!data?.is_enabled || !data.merchant_or_wallet_id || !data.api_key) return null;
  return {
    merchantId: data.merchant_or_wallet_id.trim(),
    apiKey: data.api_key.trim(),
    live: data.mode === "live",
  };
}

export const millimes = (dinars: number) => Math.round(dinars * 1000);

/** Idempotent; cancelled or returned orders are left alone. */
export async function markOrderPaid(admin: Db, reference: string, provider: string) {
  const { error } = await admin
    .from("orders")
    .update({ payment_status: "paid" })
    .eq("reference", reference)
    // a gateway only ever settles orders that chose it: a COD order cannot be flipped
    .eq("payment_method", provider)
    .neq("payment_status", "paid")
    .not("status", "in", "(cancelled,returned)");
  if (error) throw new Error(error.message);
}

export type Settlement = "paid" | "late" | "rejected";

/** Applies a payment the gateway itself has confirmed: right method, exact amount, order still open.
 * Money received on a cancelled order is journalled so that staff refund it. */
export async function confirmPayment(
  admin: Db,
  reference: string,
  provider: string,
  amountMillimes: number,
): Promise<Settlement> {
  const { data: order } = await admin
    .from("orders")
    .select("id, total, status, payment_method")
    .eq("reference", reference)
    .maybeSingle();
  if (order?.payment_method !== provider || millimes(Number(order.total)) !== amountMillimes) {
    console.error("payment does not match order", provider, reference);
    return "rejected";
  }
  if (order.status === "cancelled" || order.status === "returned") {
    const { error } = await admin.from("audit_logs").insert({
      module: "orders",
      action: "payment.late",
      entity: "orders",
      entity_id: order.id,
      summary: `Paiement ${provider} reçu sur la commande annulée ${reference} : à rembourser`,
      details: { provider, amount_millimes: amountMillimes },
    });
    if (error) throw new Error(error.message);
    return "late";
  }
  await markOrderPaid(admin, reference, provider);
  return "paid";
}
