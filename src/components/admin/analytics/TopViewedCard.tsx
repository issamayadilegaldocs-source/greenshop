import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/** Most viewed products over the last 7 days, with the change against the 7 days before. */
export function TopViewedCard() {
  const { tr } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "top-viewed"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("top_viewed_products", { _days: 7 });
      if (error) throw error;
      return data;
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {tr("Produits les plus vus (7 jours)", "الأكثر مشاهدة (7 أيام)")}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {q.error ? (
          <p className="text-destructive">{dbErrorMessage(q.error)}</p>
        ) : !q.data?.length ? (
          <p className="text-muted-foreground">
            {tr("Pas encore de vues.", "لا توجد مشاهدات بعد.")}
          </p>
        ) : (
          <ul className="divide-y">
            {q.data.map((p) => {
              const delta = Number(p.views) - Number(p.prior_views);
              return (
                <li key={p.product_id} className="flex justify-between gap-2 py-1.5">
                  <span className="min-w-0 truncate">
                    {p.name}{" "}
                    <span className="text-muted-foreground" dir="ltr">
                      ({p.sku})
                    </span>
                  </span>
                  <span className="tabular-nums">
                    {p.views} ·{" "}
                    <span className={delta < 0 ? "text-destructive" : "text-success"}>
                      {delta >= 0 ? "+" : ""}
                      {delta}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
