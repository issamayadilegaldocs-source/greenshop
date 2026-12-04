import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/use-auth";
import { canAccessAdminPath } from "@/lib/admin-rbac";
import { supabase } from "@/integrations/supabase/client";
import { openAlerts } from "@/lib/ops/daily-alerts";
import { formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/** The open problems of the latest audit results, worst first; each is handled in Audit Total. */
export function DailyAlerts() {
  const { tr, locale } = useI18n();
  const auth = useAuth();
  const [domain, setDomain] = useState("");
  const visible = canAccessAdminPath("/admin/audit-total", auth);
  const q = useQuery({
    queryKey: ["admin", "dashboard", "daily-alerts"],
    enabled: visible,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_findings")
        .select(
          "id, check_key, domain, title_fr, title_ar, status, severity, impact_fr, recommended_action, assigned_to, due_date, resolution_status, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data;
    },
  });
  if (!visible || !q.data) return null;
  const alerts = openAlerts(q.data);
  if (!alerts.length) return null;
  const domains = [...new Set(alerts.map((a) => a.domain))];
  const severity: Record<string, string> = {
    critique: tr("Critique", "حرج"),
    majeur: tr("Élevée", "مرتفعة"),
    moyen: tr("Moyenne", "متوسطة"),
    mineur: tr("Faible", "ضعيفة"),
    information: tr("Info", "معلومة"),
  };
  const status: Record<string, string> = {
    open: tr("Nouveau", "جديد"),
    assigned: tr("Assigné", "مُسند"),
    in_progress: tr("En cours", "قيد المعالجة"),
  };
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {tr("Anomalies à traiter", "ملاحظات للمعالجة")} ({alerts.length})
        </h2>
        <div className="flex items-center gap-3">
          <select
            className="h-8 rounded-md border bg-background px-2 text-xs"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            aria-label={tr("Module", "الوحدة")}
          >
            <option value="">{tr("Tous les modules", "كل الوحدات")}</option>
            {domains.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
          <Link to="/admin/audit-total" className="text-xs underline">
            {tr("Assigner et clôturer", "الإسناد والإغلاق")}
          </Link>
        </div>
      </div>
      <ul className="divide-y">
        {alerts
          .filter((a) => !domain || a.domain === domain)
          .slice(0, 10)
          .map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
              <Badge variant={a.severity === "critique" ? "destructive" : "outline"}>
                {severity[a.severity] ?? a.severity}
              </Badge>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {locale === "ar" ? a.title_ar : a.title_fr}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {[a.domain, a.impact_fr, a.recommended_action].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDate(a.created_at, locale)} · {status[a.resolution_status]}
                {a.assigned_to ? ` · ${a.assigned_to}` : ""}
                {a.due_date ? ` · ${formatDate(a.due_date, locale)}` : ""}
              </span>
            </li>
          ))}
      </ul>
    </section>
  );
}
