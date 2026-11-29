import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { safeEqual } from "@/lib/secure-compare.server";

const VALID_STATUSES = new Set([
  "created",
  "picked_up",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "failed_delivery",
  "returned_to_origin",
]);

export const Route = createFileRoute("/api/carrier-webhook")({
  server: {
    handlers: {
      GET: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            endpoint: "/api/carrier-webhook",
            carriers: ["first_delivery", "aramex", "navex", "internal"],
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
          const status = String(body.status ?? "")
            .trim()
            .toLowerCase();
          const secret = request.headers.get("x-carrier-secret") ?? "";

          if (!providerCode || (!tracking && !orderRef) || !VALID_STATUSES.has(status)) {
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
            .select("id, webhook_secret")
            .eq("code", providerCode)
            .maybeSingle();

          const accepted = Boolean(prov?.webhook_secret && safeEqual(prov.webhook_secret, secret));

          await admin.from("carrier_webhook_logs").insert({
            provider_code: providerCode,
            tracking_number: tracking || null,
            order_reference: orderRef || null,
            reported_status: status,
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
            .update({ status, updated_at: new Date().toISOString() })
            .eq("provider_id", prov?.id ?? "");
          if (tracking) upd = upd.eq("tracking_number", tracking);
          else upd = upd.eq("order_reference", orderRef);
          await upd;

          return new Response(JSON.stringify({ ok: true, provider_code: providerCode, status }), {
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
