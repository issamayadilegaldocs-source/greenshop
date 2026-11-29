import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { safeEqual } from "@/lib/secure-compare.server";
import { invalidateServerCache } from "@/lib/cache/server-cache.server";
import { buildAbandonedCartEmail } from "@/lib/email/templates";
import { resolveEnvEmailConfig, sendTransactionalEmail } from "@/lib/email/transactional.server";

/**
 * Scheduled daily operations endpoint (Vercel Schedules / Cron or external scheduler).
 * Requires `Authorization: Bearer <CRON_SECRET>` on POST.
 * Tasks:
 *  1) Deactivate expired flash sales
 *  2) Count abandoned carts ready for recovery (> 24h)
 *  3) Count low-stock variants for operational digest
 */
export const Route = createFileRoute("/api/cron/daily-ops")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // Vercel Cron calls GET with `Authorization: Bearer $CRON_SECRET`; run the job then.
        if (request.headers.get("authorization")) {
          const post = Route.options.server?.handlers as unknown as {
            POST: (ctx: { request: Request }) => Promise<Response>;
          };
          return post.POST({ request });
        }
        return new Response(
          JSON.stringify({
            ok: true,
            endpoint: "/api/cron/daily-ops",
            method: "POST with Authorization: Bearer <CRON_SECRET>",
            tasks: ["deactivate_expired_flash_sales", "abandoned_carts_scan", "low_stock_scan"],
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "private, no-store",
            },
          },
        );
      },
      POST: async ({ request }) => {
        const expectedSecret = process.env["CRON_SECRET"];
        const url = process.env["VITE_SUPABASE_URL"] || process.env["NEXT_PUBLIC_SUPABASE_URL"];
        const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

        if (!expectedSecret || !url || !serviceKey) {
          return new Response(
            JSON.stringify({ ok: false, error: "cron_or_supabase_not_configured" }),
            {
              status: 503,
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "private, no-store",
              },
            },
          );
        }

        const auth = request.headers.get("authorization") ?? "";
        if (!safeEqual(auth, `Bearer ${expectedSecret}`)) {
          return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
            status: 401,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "private, no-store",
            },
          });
        }

        const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
        const nowIso = new Date().toISOString();
        const cutoff24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

        const [expiredSalesRes, abandonedRes, lowStockRes] = await Promise.all([
          admin
            .from("flash_sales")
            .update({ is_active: false })
            .eq("is_active", true)
            .lt("ends_at", nowIso)
            .select("id"),
          admin
            .from("abandoned_carts")
            .select("id, customer_email, customer_name, subtotal_tnd", {
              count: "exact",
            })
            .eq("status", "abandoned")
            .lt("updated_at", cutoff24hIso)
            .limit(20),
          admin
            .from("inventory")
            .select("variant_id", { count: "exact", head: true })
            .lte("available", 5),
        ]);

        const deactivatedFlashSales = expiredSalesRes.data?.length ?? 0;
        if (deactivatedFlashSales > 0) {
          await invalidateServerCache(["promos", "home"]);
        }

        // Send abandoned cart recovery emails via Resend/Brevo when configured
        let recoveryEmailsSent = 0;
        const emailCfg = resolveEnvEmailConfig();
        const siteUrl = process.env["VITE_SITE_URL"] || "https://greenshop-drab.vercel.app";
        if (emailCfg.apiKey && (abandonedRes.data?.length ?? 0) > 0) {
          for (const cart of abandonedRes.data ?? []) {
            if (!cart.customer_email) continue;
            try {
              const mail = buildAbandonedCartEmail({
                storeName: "Maison Noura",
                siteUrl,
                customerName: cart.customer_name,
                itemsSummary: "Vos articles sélectionnés",
                cartTotalTnd: Number(cart.subtotal_tnd ?? 0),
              });
              const sent = await sendTransactionalEmail({
                to: String(cart.customer_email),
                subject: mail.subject,
                html: mail.html,
                text: mail.text,
              });
              if (sent.sent) {
                recoveryEmailsSent += 1;
                await admin
                  .from("abandoned_carts")
                  .update({ status: "reminded", last_reminded_at: nowIso, reminder_count: 1 })
                  .eq("id", cart.id);
              }
            } catch {
              // Keep iterating remaining carts.
            }
          }
        }

        return new Response(
          JSON.stringify({
            ok: true,
            executed_at: nowIso,
            deactivated_flash_sales: deactivatedFlashSales,
            pending_abandoned_carts_24h: abandonedRes.count ?? 0,
            recovery_emails_sent: recoveryEmailsSent,
            low_stock_variants: lowStockRes.count ?? 0,
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "private, no-store",
            },
          },
        );
      },
    },
  },
});
