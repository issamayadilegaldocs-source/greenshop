import { refreshCustomerSegments } from "@/lib/crm/segments.server";
import { runScheduledPrices } from "@/lib/ops/scheduled-prices.server";
import { APP_VERSION } from "@/lib/app-version";
import { aiBudgetAlertPct } from "@/lib/config-center";
import { ensureServerAppConfig } from "@/lib/config-center.server";
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { safeEqual } from "@/lib/secure-compare.server";
import { invalidateServerCache } from "@/lib/cache/server-cache.server";
import { buildAbandonedCartEmail } from "@/lib/email/templates";
import { resolveEnvEmailConfig, sendTransactionalEmail } from "@/lib/email/transactional.server";
import { processOutbox, serviceClient } from "@/lib/notifications/outbox.server";
import { refreshOperationalInsights } from "@/lib/ai/insights.server";
import { extractCartItemsSummaryText } from "@/lib/ai/crm-ai";
import { expireUnpaidOnlineOrders } from "@/lib/payments/expiry.server";
import { probeConnector } from "@/lib/ops/connector-health.server";

/**
 * Scheduled daily operations endpoint (Vercel Schedules / Cron or external scheduler).
 * Requires `Authorization: Bearer <CRON_SECRET>` on both GET (Vercel Cron) and POST.
 * Tasks:
 *  1) Deactivate expired flash sales
 *  2) Count abandoned carts ready for recovery (> 24h)
 *  3) Count low-stock variants for operational digest
 */
async function handleDailyOps({ request }: { request: Request }) {
  const expectedSecret = process.env["CRON_SECRET"];
  const url = process.env["VITE_SUPABASE_URL"] || process.env["NEXT_PUBLIC_SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

  if (!expectedSecret || !url || !serviceKey) {
    return new Response(JSON.stringify({ ok: false, error: "cron_or_supabase_not_configured" }), {
      status: 503,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "private, no-store",
      },
    });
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

  const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
  const nowIso = new Date().toISOString();
  try {
    // Also run by the frequent notifications cron; this is the once-a-day safety net.
    await expireUnpaidOnlineOrders(admin);
    await runScheduledPrices(admin);
    // Neither may stop the rest of the daily run.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (admin as any).rpc("expire_loyalty_points");
    // F-52: flag or cancel expired Click & Collect pickups past hold_days.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (admin as any).rpc("process_expired_pickups").then(
      () => undefined,
      (e: unknown) => console.error("expired-pickups", e),
    );
    // NF-11: purge logs older than configured privacy.retention_days.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (admin as any).rpc("run_data_retention_purge").then(
      () => undefined,
      (e: unknown) => console.error("retention-purge", e),
    );
    // Campaigns past their end date stop on their own (addendum §3) and restore previous theme snapshot (F-15).
    await admin
      .from("marketing_campaigns")
      .update({ status: "ended", updated_at: nowIso })
      .eq("status", "active")
      .lt("ends_at", nowIso)
      .then(
        () => undefined,
        (e) => console.error("campaign-end", e),
      );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (admin as any).rpc("restore_ended_campaign_snapshots").then(
      () => undefined,
      (e: unknown) => console.error("campaign-snapshot-restore", e),
    );
    await refreshCustomerSegments(admin).catch((e) => console.error("segments", e));
    await warnAiBudget(admin).catch((e) => console.error("ai-budget", e));
    // Visit counts are kept thirteen months.
    await admin
      .from("site_visits")
      .delete()
      .lt("day", new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10));
    // A/B visits are kept six months.
    await admin
      .from("experiment_visits")
      .delete()
      .lt("created_at", new Date(Date.now() - 180 * 86_400_000).toISOString());
    await admin
      .from("error_events")
      .delete()
      .lt("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString());

    const [expiredSalesRes, abandonedRes, lowStockRes] = await Promise.all([
      admin
        .from("flash_sales")
        .update({ is_active: false })
        .eq("is_active", true)
        .lt("ends_at", nowIso)
        .select("id"),
      // Only carts with explicit marketing consent and no customer opt-out (migration 0072).
      admin.rpc("abandoned_carts_due_for_reminder", { _limit: 20 }),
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
            itemsSummary: extractCartItemsSummaryText((cart as { items?: unknown }).items),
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

    // Run 8-event automation sweep BEFORE flushing notification_outbox so back-in-stock alerts dispatch immediately
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: automationSweep } = await (admin as any).rpc("run_automation_sweep").then(
      (r: { data: unknown }) => r,
      () => ({ data: null }),
    );

    const outbox = await processOutbox(serviceClient(), 100).catch(() => null);
    const aiInsights = await refreshOperationalInsights(admin).catch(() => null);
    const { data: auditRunId } = await admin
      .rpc("run_audit_total", { _scope: "scheduled-daily", _app_version: APP_VERSION })
      .then(
        (r) => r,
        () => ({ data: null }),
      );

    // Point 3: Probe active external connectors daily
    const connectorCodes = ["email", "sms_whatsapp", "aramex_tn", "online_payment", "openai"];
    const connectorResults: Record<string, string> = {};
    for (const code of connectorCodes) {
      try {
        const probe = await probeConnector(code);
        connectorResults[code] = probe.status;
        if (probe.status !== "not_configured") {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (admin as any).rpc("record_connector_health", {
            _connector_code: code,
            _ok: probe.status === "ok",
            _error:
              probe.status === "ok"
                ? null
                : probe.status === "auth_error"
                  ? "auth_error"
                  : (probe.detail ?? "cron_probe_failed"),
          });
        }
      } catch {
        connectorResults[code] = "error";
      }
    }

    // Point 6: Check stock anomalies & unhandled expired pickups
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: opsChecks } = await (admin as any)
      .rpc("check_ops_stock_and_pickup_incidents")
      .then(
        (r: { data: unknown }) => r,
        () => ({ data: null }),
      );

    return new Response(
      JSON.stringify({
        ok: true,
        executed_at: nowIso,
        audit_run_id: auditRunId ?? null,
        automation_sweep: automationSweep ?? null,
        notification_outbox: outbox,
        ai_insights: aiInsights,
        connectors: connectorResults,
        ops_checks: opsChecks ?? null,
        deactivated_flash_sales: deactivatedFlashSales,
        pending_abandoned_carts_24h: abandonedRes.data?.length ?? 0,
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
  } catch (err) {
    const today = nowIso.slice(0, 10);
    // Point 6: Raise automatic incident if daily-ops cron fails
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (admin as any)
      .rpc("raise_ops_incident", {
        _category: "cron",
        _severity: "critical",
        _title: "Échec du cron daily-ops",
        _details: { error: err instanceof Error ? err.message : String(err) },
        _dedupe_key: `cron:daily-ops:${today}`,
        _source_key: "daily_ops_cron",
      })
      .then(
        () => undefined,
        () => undefined,
      );
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "daily_ops_failed" }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "private, no-store",
        },
      },
    );
  }
}

export const Route = createFileRoute("/api/cron/daily-ops")({
  server: {
    handlers: {
      GET: handleDailyOps,
      POST: handleDailyOps,
    },
  },
});

/** Mails the store contact once a month when AI spend passes the configured share (80 % by default) of the budget. */
async function warnAiBudget(admin: ReturnType<typeof createClient<Database>>) {
  await ensureServerAppConfig();
  const pct = aiBudgetAlertPct();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = admin as any;
  const { data: cfg } = await sb
    .from("ai_provider_settings")
    .select("monthly_budget_usd, budget_alert_month")
    .eq("id", true)
    .maybeSingle();
  const budget = Number(cfg?.monthly_budget_usd ?? 0);
  if (!(budget > 0)) return;
  const { data: spent } = await sb.rpc("get_ai_monthly_spend_usd");
  const month = new Date().toISOString().slice(0, 7);
  if (Number(spent ?? 0) < (budget * pct) / 100 || cfg?.budget_alert_month === month) return;
  // Point 6: Raise automatic deduped ops incident for AI budget threshold
  await sb
    .rpc("raise_ops_incident", {
      _category: "ai",
      _severity: "medium",
      _title: `Budget IA atteint (${pct} % : ${Number(spent).toFixed(2)} / ${budget.toFixed(2)} USD)`,
      _details: { spent_usd: Number(spent), budget_usd: budget, pct },
      _dedupe_key: `ai:budget:${month}`,
      _source_key: "ai_budget",
    })
    .then(
      () => undefined,
      () => undefined,
    );
  const { data: store } = await sb
    .from("store_settings")
    .select("support_email, store_name")
    .maybeSingle();
  if (!store?.support_email) return;
  const sent = await sendTransactionalEmail({
    to: String(store.support_email),
    subject: `Maison Noura : ${pct} % du budget IA mensuel atteint`,
    text: `Dépense IA du mois : ${Number(spent).toFixed(2)} USD sur ${budget.toFixed(2)} USD. L'IA s'arrête à 100 %.`,
    html: `<p>Dépense IA du mois : ${Number(spent).toFixed(2)} USD sur ${budget.toFixed(2)} USD. L'IA s'arrête à 100 %.</p>`,
  });
  if (sent.sent)
    await sb.from("ai_provider_settings").update({ budget_alert_month: month }).eq("id", true);
}
