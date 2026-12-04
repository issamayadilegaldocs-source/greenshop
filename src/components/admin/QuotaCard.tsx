import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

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
  if (!isAdmin) return null;
  const rows = [
    ["database_bytes", tr("Base de données", "قاعدة البيانات")],
    ["storage_bytes", tr("Fichiers", "الملفات")],
  ] as const;
  return (
    <section className="space-y-3 rounded-xl border bg-card p-5 text-sm">
      <h2 className="font-semibold">{tr("Quotas Supabase", "حصص Supabase")}</h2>
      {q.error ? (
        <p className="text-destructive">{dbErrorMessage(q.error)}</p>
      ) : !q.data ? (
        <p className="text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
      ) : (
        rows.map(([key, label]) => {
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
        })
      )}
      <p className="text-xs text-muted-foreground">
        {tr(
          "Limites de l'offre gratuite. Bande passante et fonctions : à consulter chez Supabase et Vercel.",
          "حدود العرض المجاني. عرض النطاق والدوال: تُراجع لدى Supabase وVercel.",
        )}
      </p>
    </section>
  );
}
