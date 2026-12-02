import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { recordAiUsage } from "./runtime.server";
import {
  refreshOperationalInsights,
  type InsightDomain,
  type InsightSeverity,
  type InsightSuggestedAction,
} from "./insights.server";

export type AdminBriefingInsight = {
  id: string;
  dedupeKey: string | null;
  domain: InsightDomain;
  severity: InsightSeverity;
  targetPermission: string;
  titleFr: string;
  titleAr: string;
  summaryFr: string;
  summaryAr: string;
  impactTnd: number | null;
  suggestedAction: InsightSuggestedAction;
  updatedAt: string;
};

export type AdminBriefingResponse = {
  insights: AdminBriefingInsight[];
  lastRefreshedAt: string;
};

const SEVERITY_ORDER: Record<InsightSeverity, number> = {
  critical: 0,
  warning: 1,
  opportunity: 2,
  info: 3,
};

async function loadStaffPermissions(sb: Parameters<typeof refreshOperationalInsights>[0]) {
  const [staffRes, adminRes, rbacRes] = await Promise.all([
    sb.rpc("is_staff"),
    sb.rpc("is_admin"),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (sb as any).rpc("get_my_rbac_profile"),
  ]);
  if (staffRes.error || !staffRes.data) {
    throw new Error("Accès réservé à l'équipe.");
  }
  const rbac = (!rbacRes.error && rbacRes.data ? rbacRes.data : {}) as {
    roles?: string[];
    permissions?: string[];
  };
  const roles = Array.isArray(rbac.roles) ? rbac.roles : [];
  const permissions = new Set(Array.isArray(rbac.permissions) ? rbac.permissions : []);
  const isAdmin =
    Boolean(adminRes.data) || roles.includes("super_admin") || roles.includes("admin");

  return { isAdmin, permissions };
}

function parseSuggestedAction(raw: unknown): InsightSuggestedAction {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    to: typeof obj["to"] === "string" && obj["to"].startsWith("/") ? obj["to"] : "/admin/dashboard",
    labelFr: typeof obj["labelFr"] === "string" ? obj["labelFr"] : "Ouvrir",
    labelAr: typeof obj["labelAr"] === "string" ? obj["labelAr"] : "فتح",
  };
}

/**
 * Fetches RBAC-filtered active operational insights for the Morning Briefing card.
 * Auto-refreshes if insights are missing or stale (> 15 min) so admins always see live data.
 */
export const getAdminBriefingInsights = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminBriefingResponse> => {
    const sb = context.supabase;
    const { isAdmin, permissions } = await loadStaffPermissions(sb);
    const nowIso = new Date().toISOString();

    // Wake up any snoozed insights whose snooze window expired
    await sb
      .from("ai_insights")
      .update({ status: "active", snoozed_until: null, updated_at: nowIso })
      .eq("status", "snoozed")
      .lte("snoozed_until", nowIso);

    const { data: latestRow } = await sb
      .from("ai_insights")
      .select("updated_at")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const staleMs = 15 * 60_000;
    const needsRefresh =
      !latestRow?.updated_at || Date.now() - +new Date(latestRow.updated_at) > staleMs;

    if (needsRefresh) {
      await refreshOperationalInsights(sb);
    }

    const { data: rows, error } = await sb
      .from("ai_insights")
      .select(
        "id, dedupe_key, domain, severity, target_permission, title_fr, title_ar, summary_fr, summary_ar, impact_tnd, suggested_action, updated_at, expires_at",
      )
      .eq("status", "active")
      .order("updated_at", { ascending: false })
      .limit(30);

    if (error) throw new Error(error.message);

    const filtered: AdminBriefingInsight[] = (rows ?? [])
      .filter((r) => !r.expires_at || r.expires_at > nowIso)
      .filter(
        (r) =>
          isAdmin ||
          r.target_permission === "dashboard.view" ||
          permissions.has(r.target_permission),
      )
      .map((r) => ({
        id: r.id,
        dedupeKey: r.dedupe_key,
        domain: r.domain as InsightDomain,
        severity: r.severity as InsightSeverity,
        targetPermission: r.target_permission,
        titleFr: r.title_fr,
        titleAr: r.title_ar,
        summaryFr: r.summary_fr,
        summaryAr: r.summary_ar,
        impactTnd: r.impact_tnd == null ? null : Number(r.impact_tnd),
        suggestedAction: parseSuggestedAction(r.suggested_action),
        updatedAt: r.updated_at,
      }))
      .sort((a, b) => {
        const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
        if (sevDiff !== 0) return sevDiff;
        return (b.impactTnd ?? 0) - (a.impactTnd ?? 0);
      })
      .slice(0, 5);

    return {
      insights: filtered,
      lastRefreshedAt: needsRefresh ? nowIso : (latestRow?.updated_at ?? nowIso),
    };
  });

/** Forces an on-demand SQL recalculation of operational insights. */
export const refreshAdminBriefingInsights = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ generated: number; resolved: number }> => {
    const startedAt = Date.now();
    const sb = context.supabase;
    await loadStaffPermissions(sb);
    const res = await refreshOperationalInsights(sb);
    void recordAiUsage({
      authClient: sb,
      feature: "morning_briefing",
      provider: "local_engine",
      model: "sql_rules",
      promptSummary: `briefing-refresh: +${res.generated}/-${res.resolved}`,
      latencyMs: Date.now() - startedAt,
      outcome: "success",
      surface: "admin",
    });
    return res;
  });

const updateStatusSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(["snooze_24h", "dismiss", "act"]),
});

/** Snoozes (24h), dismisses, or marks an operational insight as acted upon. */
export const updateAdminInsightStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof updateStatusSchema>) => updateStatusSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const sb = context.supabase;
    await loadStaffPermissions(sb);
    const nowIso = new Date().toISOString();
    const patch =
      data.action === "snooze_24h"
        ? {
            status: "snoozed",
            snoozed_until: new Date(Date.now() + 24 * 3600_000).toISOString(),
            updated_at: nowIso,
          }
        : data.action === "dismiss"
          ? { status: "dismissed", snoozed_until: null, updated_at: nowIso }
          : { status: "acted", snoozed_until: null, updated_at: nowIso };

    const { error } = await sb.from("ai_insights").update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
