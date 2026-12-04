import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { supportMetrics } from "@/lib/crm/support-metrics";
import { useI18n } from "@/lib/i18n";

export function SupportQuality() {
  const { tr } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "support", "quality"],
    queryFn: async () => {
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const { data, error } = await supabase
        .from("support_tickets")
        .select("created_at, due_at, first_response_at, resolved_at, reopened_count, satisfaction")
        .gte("created_at", since)
        .limit(1000);
      if (error) throw error;
      return data;
    },
  });
  if (!q.data) return null;
  const m = supportMetrics(q.data);
  const show = (v: number | null, unit: string) => (v == null ? "—" : `${v}${unit}`);
  const tiles = [
    [tr("Première réponse (h)", "أول رد (ساعة)"), show(m.firstResponseHours, " h")],
    [tr("Réponses dans le délai", "ردود في الأجل"), show(m.answeredInTimePct, " %")],
    [tr("Résolution (h)", "المعالجة (ساعة)"), show(m.resolutionHours, " h")],
    [tr("Demandes réouvertes", "طلبات أعيد فتحها"), String(m.reopened)],
    [tr("Satisfaction", "الرضا"), show(m.satisfaction, " / 5")],
  ];
  return (
    <section className="mb-4">
      <p className="mb-2 text-xs text-muted-foreground">{tr("90 derniers jours", "آخر 90 يوماً")}</p>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
