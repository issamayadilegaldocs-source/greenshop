// Flouci online payment (https://docs.flouci.com). Admin → Promotions → payment gateways stores the
// app public key in `merchant_or_wallet_id` and the private key in `api_key`.
import { createHmac } from "node:crypto";
import { getSiteUrl } from "@/lib/growth/seo";
import { safeEqual } from "@/lib/secure-compare.server";
import { confirmPayment, gatewayConfig, millimes, type Db, type Settlement } from "./common.server";

const API = "https://developers.flouci.com/api/v2";

export async function flouciKeys(admin: Db) {
  const config = await gatewayConfig(admin, "flouci");
  return config ? { publicKey: config.merchantId, privateKey: config.apiKey } : null;
}

/** Opens a payment for an order that already exists. Returns null rather than throwing: the order is
 * placed and its stock reserved, so a gateway failure must not make the shopper order twice. */
export async function startFlouciPayment(
  admin: Db,
  order: { reference: string; total: number },
): Promise<string | null> {
  try {
    const keys = admin && order.total > 0 ? await flouciKeys(admin) : null;
    if (!keys) return null;
    const site = getSiteUrl();
    const back = `${site}/track-order?ref=${encodeURIComponent(order.reference)}`;
    const res = await fetch(`${API}/generate_payment`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${keys.publicKey}:${keys.privateKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: String(millimes(order.total)),
        developer_tracking_id: order.reference,
        success_link: back,
        fail_link: back,
        webhook: `${site}/api/payment-webhook`,
        webhook_version: 2,
        session_timeout_secs: 1200,
        accept_card: true,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json()) as { result?: { success?: boolean; link?: string } };
    return res.ok && body.result?.success && body.result.link ? body.result.link : null;
  } catch (error) {
    console.error("flouci generate_payment failed", order.reference, error);
    return null;
  }
}

/** `X-Flouci-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.rawBody" keyed by the private key>`. */
export function validFlouciSignature(
  header: string,
  rawBody: string,
  privateKey: string,
  nowSeconds = Date.now() / 1000,
): boolean {
  const match = /^t=(\d+),v1=([0-9a-f]{64})$/i.exec(header.trim());
  if (!match) return false;
  const [, t = "", signature = ""] = match;
  if (Math.abs(nowSeconds - Number(t)) > 300) return false;
  return safeEqual(
    createHmac("sha256", privateKey).update(`${t}.${rawBody}`).digest("hex"),
    signature.toLowerCase(),
  );
}

/** Marks the order paid from what Flouci's verify endpoint says, never from the caller's payload. */
export async function settleFlouciPayment(admin: Db, paymentId: string): Promise<Settlement> {
  const keys = await flouciKeys(admin);
  if (!keys) throw new Error("flouci_not_configured");
  const res = await fetch(`${API}/verify_payment/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${keys.publicKey}:${keys.privateKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error("flouci_verify_unavailable");
  const body = (await res.json()) as {
    success?: boolean;
    result?: { status?: string; amount?: number | string; developer_tracking_id?: string | null };
  };
  const payment = body.result;
  if (!body.success || payment?.status !== "SUCCESS" || !payment.developer_tracking_id) {
    return "rejected";
  }
  return confirmPayment(admin, payment.developer_tracking_id, "flouci", Number(payment.amount));
}
