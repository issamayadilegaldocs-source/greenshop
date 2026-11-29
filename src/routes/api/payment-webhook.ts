import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { safeEqual } from "@/lib/secure-compare.server";

/**
 * Webhook endpoint for Tunisian electronic payment providers (Konnect, Flouci, Paymee, ClicToPay).
 * Verifies the provider's configured webhook_secret and records payment confirmation.
 */
export const Route = createFileRoute("/api/payment-webhook")({
  server: {
    handlers: {
      GET: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            endpoint: "/api/payment-webhook",
            supported_providers: ["konnect", "flouci", "paymee", "clictopay"],
            currency: "TND",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      POST: async ({ request }) => {
        try {
          const body = (await request.json()) as {
            provider?: string;
            order_reference?: string;
            payment_ref?: string;
            status?: string;
            amount?: number | string | null;
          };
          const provider = String(body.provider ?? "").toLowerCase();
          const orderRef = String(body.order_reference ?? "").trim();
          const secretHeader = request.headers.get("x-webhook-secret") ?? "";

          if (!["konnect", "flouci", "paymee", "clictopay"].includes(provider) || !orderRef) {
            return new Response(JSON.stringify({ ok: false, error: "invalid_payload" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          const url = process.env["VITE_SUPABASE_URL"] || process.env["NEXT_PUBLIC_SUPABASE_URL"];
          const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
          if (!url || !serviceKey) {
            return new Response(JSON.stringify({ ok: false, error: "server_not_configured" }), {
              status: 503,
              headers: { "Content-Type": "application/json" },
            });
          }

          const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
          const { data: gw } = await admin
            .from("payment_gateway_settings")
            .select("is_enabled, webhook_secret")
            .eq("provider_code", provider)
            .single();

          if (
            !gw?.is_enabled ||
            !gw.webhook_secret ||
            !safeEqual(gw.webhook_secret, secretHeader)
          ) {
            return new Response(JSON.stringify({ ok: false, error: "unauthorized_webhook" }), {
              status: 401,
              headers: { "Content-Type": "application/json" },
            });
          }

          if (body.status === "completed" || body.status === "paid" || body.status === "SUCCESS") {
            // When the provider reports an amount, it must match the order total.
            if (body.amount !== undefined && body.amount !== null) {
              const { data: ord } = await admin
                .from("orders")
                .select("total")
                .eq("reference", orderRef)
                .maybeSingle();
              if (!ord || Math.abs(Number(ord.total) - Number(body.amount)) > 0.001) {
                return new Response(JSON.stringify({ ok: false, error: "amount_mismatch" }), {
                  status: 409,
                  headers: { "Content-Type": "application/json" },
                });
              }
            }
            await admin
              .from("orders")
              .update({ payment_status: "paid", payment_method: provider })
              .eq("reference", orderRef)
              .neq("payment_status", "paid")
              .not("status", "in", "(cancelled,returned)");
          }

          return new Response(JSON.stringify({ ok: true, provider, order_reference: orderRef }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch {
          return new Response(JSON.stringify({ ok: false, error: "bad_request" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
