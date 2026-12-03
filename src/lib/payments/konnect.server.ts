// Konnect online payment (https://docs.konnect.network). Gateway settings: wallet ID in
// `merchant_or_wallet_id`, API key in `api_key`; `mode` picks the sandbox or production host.
import { getSiteUrl } from "@/lib/growth/seo";
import {
  confirmPayment,
  gatewayConfig,
  millimes,
  type Db,
  type GatewayConfig,
  type Settlement,
} from "./common.server";

const api = (config: GatewayConfig) =>
  config.live ? "https://api.konnect.network/api/v2" : "https://api.sandbox.konnect.network/api/v2";

/** Returns null rather than throwing: the order already exists and the shopper can pay later. */
export async function startKonnectPayment(
  admin: Db,
  order: { reference: string; total: number },
): Promise<string | null> {
  try {
    const config = admin && order.total > 0 ? await gatewayConfig(admin, "konnect") : null;
    if (!config) return null;
    const site = getSiteUrl();
    const back = `${site}/track-order?ref=${encodeURIComponent(order.reference)}`;
    const res = await fetch(`${api(config)}/payments/init-payment`, {
      method: "POST",
      headers: { "x-api-key": config.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        receiverWalletId: config.merchantId,
        token: "TND",
        amount: millimes(order.total),
        type: "immediate",
        lifespan: 30,
        orderId: order.reference,
        description: `Commande ${order.reference}`,
        webhook: `${site}/api/payment-webhook`,
        successUrl: back,
        failUrl: back,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json()) as { payUrl?: string };
    return res.ok && body.payUrl ? body.payUrl : null;
  } catch (error) {
    console.error("konnect init-payment failed", order.reference, error);
    return null;
  }
}

/** Konnect's webhook is unsigned: only its payment-details endpoint is believed. */
export async function settleKonnectPayment(
  admin: Db,
  paymentRef: string,
): Promise<{ result: Settlement; reference: string | null }> {
  // Checked before any outbound call so junk cannot burn the API rate limit.
  if (!/^[0-9a-f]{24}$/i.test(paymentRef)) return { result: "rejected", reference: null };
  const config = await gatewayConfig(admin, "konnect");
  if (!config) throw new Error("konnect_not_configured");
  const res = await fetch(`${api(config)}/payments/${paymentRef}`, {
    headers: { "x-api-key": config.apiKey },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error("konnect_verify_unavailable");
  const { payment } = (await res.json()) as {
    payment?: { status?: string; amount?: number | string; token?: string; orderId?: string };
  };
  const reference = payment?.orderId ?? null;
  if (payment?.status !== "completed" || payment.token !== "TND" || !reference) {
    return { result: "rejected", reference };
  }
  return {
    result: await confirmPayment(admin, reference, "konnect", Number(payment.amount)),
    reference,
  };
}
