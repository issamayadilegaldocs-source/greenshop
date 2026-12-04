import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function RecommendationCard({ days }: { days: number | null }) {
  const { tr } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "recommendation-stats", days],
    queryFn: async () => {
      let query = supabase.from("recommendation_stats").select("shown, clicks").limit(1000);
      if (days)
        query = query.gte(
          "day",
          new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10),
        );
      const { data, error } = await query;
      if (error) throw error;
      return data.reduce((t, r) => ({ shown: t.shown + r.shown, clicks: t.clicks + r.clicks }), {
        shown: 0,
        clicks: 0,
      });
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {tr("Recommandations « Complétez le look »", "اقتراحات « أكمل إطلالتك »")}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {q.error ? (
          <p className="text-destructive">{dbErrorMessage(q.error)}</p>
        ) : !q.data?.shown ? (
          <p className="text-muted-foreground">{tr("Pas encore de données.", "لا توجد بيانات.")}</p>
        ) : (
          <p className="tabular-nums">
            {q.data.shown} {tr("sessions l'ont vu", "جلسة شاهدته")} · {q.data.clicks}{" "}
            {tr("ont cliqué", "نقرت")} ({((q.data.clicks / q.data.shown) * 100).toFixed(1)} %)
          </p>
        )}
      </CardContent>
    </Card>
  );
}
