import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { safeEqual } from "@/lib/secure-compare.server";
import { mapShipmentStatusToOrderTarget, normalizeCarrierStatus } from "@/lib/ops/carrier-adapters";

export const Route = createFileRoute("/api/carrier-webhook")({
  server: {
    handlers: {
      GET: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            endpoint: "/api/carrier-webhook",
            carriers: [
              "first_delivery",
              "aramex_tn",
              "navex",
              "droppex",
              "jax_delivery",
              "best_delivery",
              "intigo",
              "internal_fleet",
            ],
            expected_headers: ["x-carrier-secret"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      POST: async ({ request }) => {
        try {
          const body = (await request.json()) as {
            provider_code?: string;
            tracking_number?: string;
            order_reference?: string;
            status?: string;
          };
          const providerCode = String(body.provider_code ?? "")
            .trim()
            .toLowerCase();
          const tracking = String(body.tracking_number ?? "").trim();
          const orderRef = String(body.order_reference ?? "").trim();
          const normalizedStatus = normalizeCarrierStatus(body.status);
          const secret = request.headers.get("x-carrier-secret") ?? "";

          if (!providerCode || (!tracking && !orderRef) || !normalizedStatus) {
            return new Response(JSON.stringify({ ok: false, error: "invalid_carrier_payload" }), {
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
          const { data: prov } = await admin
            .from("delivery_providers")
            .select("id, name, webhook_secret")
            .eq("code", providerCode)
            .maybeSingle();

          const accepted = Boolean(prov?.webhook_secret && safeEqual(prov.webhook_secret, secret));

          await admin.from("carrier_webhook_logs").insert({
            provider_code: providerCode,
            tracking_number: tracking || null,
            order_reference: orderRef || null,
            reported_status: normalizedStatus,
            payload: body,
            accepted,
          });

          if (!accepted) {
            return new Response(
              JSON.stringify({ ok: false, error: "unauthorized_carrier_secret" }),
              { status: 401, headers: { "Content-Type": "application/json" } },
            );
          }

          let upd = admin
            .from("delivery_shipments")
            .update({ status: normalizedStatus, updated_at: new Date().toISOString() })
            .eq("provider_id", prov?.id ?? "");
          if (tracking) upd = upd.eq("tracking_number", tracking);
          else upd = upd.eq("order_reference", orderRef);
          const { data: updatedRows } = await upd.select("order_id");

          // Sync matching order status when carrier confirms pickup/transit/delivery
          const targetOrderStatus = mapShipmentStatusToOrderTarget(normalizedStatus);
          const matchedOrderId = updatedRows?.[0]?.order_id;
          if (matchedOrderId && targetOrderStatus) {
            await admin
              .from("orders")
              .update({
                status: targetOrderStatus,
                ...(targetOrderStatus === "shipped"
                  ? { shipped_at: new Date().toISOString() }
                  : {}),
                ...(targetOrderStatus === "delivered"
                  ? { delivered_at: new Date().toISOString() }
                  : {}),
                updated_at: new Date().toISOString(),
              })
              .eq("id", matchedOrderId)
              .not("status", "in", "(cancelled,returned,delivered)");
          }

          return new Response(
            JSON.stringify({ ok: true, provider_code: providerCode, status: normalizedStatus }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          );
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
