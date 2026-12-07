import { useQuery } from "@tanstack/react-query";
import { Activity, Cloud, ExternalLink } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { getVercelSupervision } from "@/lib/ops/vercel-supervision.functions";

// Limits of the Supabase Free plan; change them when the plan changes.
const LIMITS = { database_bytes: 500 * 1024 ** 2, storage_bytes: 1024 ** 3 };

export function QuotaCard() {
  const { tr } = useI18n();
  const { isAdmin } = useAuth();
  const q = useQuery({
    queryKey: ["admin", "system-usage"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("system_usage");
      if (error) throw error;
      return data as { database_bytes: number; storage_bytes: number; files: number };
    },
  });

  const vercel = useQuery({
    queryKey: ["admin", "vercel-supervision"],
    enabled: isAdmin,
    staleTime: 60_000,
    queryFn: () => getVercelSupervision(),
  });

  if (!isAdmin) return null;
  const rows = [
    ["database_bytes", tr("Base de données", "قاعدة البيانات")],
    ["storage_bytes", tr("Fichiers", "الملفات")],
  ] as const;

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {tr("Supervision Supabase & Vercel", "مراقبة Supabase وVercel")}
        </h2>
        <a
          href="/api/health"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <Activity className="h-3 w-3 text-emerald-600" />
          /api/health
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {q.error ? (
        <p className="text-destructive">{dbErrorMessage(q.error)}</p>
      ) : !q.data ? (
        <p className="text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
      ) : (
        <div className="space-y-3">
          {rows.map(([key, label]) => {
            const pct = Math.round((q.data[key] / LIMITS[key]) * 100);
            return (
              <div key={key} className="space-y-1">
                <div className="flex justify-between gap-2">
                  <span>{label}</span>
                  <span className={pct >= 80 ? "font-bold text-destructive" : "tabular-nums"}>
                    {(q.data[key] / 1024 ** 2).toFixed(1)} / {LIMITS[key] / 1024 ** 2} Mo · {pct} %
                  </span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div
                    className={`h-2 rounded-full ${pct >= 80 ? "bg-destructive" : "bg-primary"}`}
                    style={{ width: `${Math.min(pct, 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Vercel runtime & recent deployments (F-44) */}
      <div className="space-y-2 border-t pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Cloud className="h-4 w-4 text-muted-foreground" />
            {tr("Déploiements Vercel", "نشرات Vercel")}
          </span>
          {vercel.data && (
            <span className="text-xs text-muted-foreground" dir="ltr">
              {vercel.data.runtime.env} · {vercel.data.runtime.region} ·{" "}
              <code>{vercel.data.runtime.commitSha}</code>
            </span>
          )}
        </div>

        {vercel.isLoading ? (
          <p className="text-xs text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
        ) : vercel.data?.error ? (
          <p className="text-xs text-destructive">{vercel.data.error}</p>
        ) : !vercel.data?.configured ? (
          <p className="text-xs text-muted-foreground">
            {tr(
              "Ajoutez VERCEL_API_TOKEN et VERCEL_PROJECT_ID (variables serveur) pour afficher l'historique des déploiements en direct.",
              "أضف VERCEL_API_TOKEN وVERCEL_PROJECT_ID في متغيرات الخادم لعرض سجل النشرات مباشرة.",
            )}
          </p>
        ) : vercel.data.deployments.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {tr("Aucun déploiement trouvé.", "لم يتم العثور على نشرات.")}
          </p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {vercel.data.deployments.map((d) => (
              <li
                key={d.uid}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-mono text-[11px]">{d.commitSha || d.uid.slice(0, 8)}</span>{" "}
                  <span className="truncate text-muted-foreground">{d.commitMessage || d.url}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className="text-[10px]">
                    {d.target}
                  </Badge>
                  <Badge
                    variant={
                      d.state === "READY"
                        ? "secondary"
                        : d.state === "ERROR"
                          ? "destructive"
                          : "outline"
                    }
                    className="text-[10px]"
                  >
                    {d.state}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        {tr(
          "Limites de l'offre gratuite Supabase. Branchez un moniteur externe (UptimeRobot / Better Stack) sur /api/health pour la disponibilité 99,9 %.",
          "حدود العرض المجاني لـ Supabase. اربط مراقباً خارجياً بـ /api/health لمتابعة الجاهزية 99.9%.",
        )}
      </p>
    </section>
  );
}
