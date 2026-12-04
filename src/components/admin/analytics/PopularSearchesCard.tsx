import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function PopularSearchesCard() {
  const { tr } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "search-terms"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("search_terms")
        .select("term, searches, clicks")
        .order("searches", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {tr("Requêtes populaires et taux de clic", "عمليات البحث الشائعة ونسبة النقر")}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {q.error ? (
          <p className="text-destructive">{dbErrorMessage(q.error)}</p>
        ) : !q.data?.length ? (
          <p className="text-muted-foreground">{tr("Aucune pour le moment.", "لا شيء حالياً.")}</p>
        ) : (
          <ul className="divide-y">
            {q.data.map((m) => (
              <li key={m.term} className="flex justify-between gap-3 py-1.5">
                <span className="truncate">{m.term}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {m.searches} · {m.searches ? Math.round((m.clicks / m.searches) * 100) : 0} %
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
