import { useQuery } from "@tanstack/react-query";
import { getIntegrationStatus } from "@/lib/integrations-status.functions";
import { useI18n } from "@/lib/i18n";

/** Presence of each integration's settings. Read-only; values are never shown. */
export function IntegrationsStatusCard() {
  const { tr } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "integrations-status"],
    queryFn: () => getIntegrationStatus(),
  });
  return (
    <section className="space-y-3 rounded-xl border bg-card p-5 text-sm">
      <h2 className="font-semibold">{tr("Intégrations", "التكاملات")}</h2>
      {q.error ? (
        <p className="text-destructive">{(q.error as Error).message}</p>
      ) : !q.data ? (
        <p className="text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
      ) : (
        <ul className="divide-y">
          {q.data.map((i) => (
            <li key={i.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-medium">{i.label}</span>
              <span className="text-xs text-muted-foreground">{i.detail}</span>
              <span
                className={i.configured ? "font-semibold text-success" : "text-muted-foreground"}
              >
                {i.configured ? tr("Configuré", "مُعدّ") : tr("Non configuré", "غير مُعدّ")}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        {tr(
          "Présence des réglages uniquement : aucune valeur de clé n'est affichée, aucun service n'est appelé.",
          "عرض وجود الإعدادات فقط: لا تُعرض أي قيمة مفتاح ولا يُستدعى أي خدمة.",
        )}
      </p>
    </section>
  );
}
