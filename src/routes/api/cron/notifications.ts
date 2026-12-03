import { runScheduledPrices } from "@/lib/ops/scheduled-prices.server";
import { createFileRoute } from "@tanstack/react-router";
import { safeEqual } from "@/lib/secure-compare.server";
import { processOutbox, serviceClient } from "@/lib/notifications/outbox.server";
import { expireUnpaidOnlineOrders } from "@/lib/payments/expiry.server";

/**
 * Drains the notification outbox (e-mail / SMS / WhatsApp, with retry and backoff).
 * Call every few minutes from an external scheduler (or Vercel Pro cron):
 *   Authorization: Bearer <CRON_SECRET>
 * The daily-ops cron also drains it once a day as a safety net.
 */
async function handle({ request }: { request: Request }) {
  const expected = process.env["CRON_SECRET"];
  const headers = { "Content-Type": "application/json", "Cache-Control": "private, no-store" };
  const admin = serviceClient();
  if (!expected || !admin) {
    return new Response(JSON.stringify({ ok: false, error: "cron_or_supabase_not_configured" }), {
      status: 503,
      headers,
    });
  }
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${expected}`)) {
    return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
      status: 401,
      headers,
    });
  }
  const result = await processOutbox(admin, 50);
  const expiredOrders = await expireUnpaidOnlineOrders(admin);
  await runScheduledPrices(admin);
  return new Response(JSON.stringify({ ok: true, ...result, expiredOrders }), {
    status: 200,
    headers,
  });
}

export const Route = createFileRoute("/api/cron/notifications")({
  server: { handlers: { GET: handle, POST: handle } },
});
