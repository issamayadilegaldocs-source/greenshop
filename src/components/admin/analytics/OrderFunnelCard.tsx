import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { orderFunnel } from "@/lib/bi/funnel";
import { getAppConfig } from "@/lib/config-center";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function OrderFunnelCard({ days }: { days: number | null }) {
  const { tr } = useI18n();
  const limit = Math.max(100, Number(getAppConfig("reports.max_rows")) || 1000);
  const q = useQuery({
    queryKey: ["admin", "order-funnel", days, limit],
    queryFn: async () => {
      let query = supabase
        .from("orders")
        .select("status, order_status_history(to_status)")
        .is("archived_at", null)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (days)
        query = query.gte("created_at", new Date(Date.now() - days * 86_400_000).toISOString());
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });
  const labels = {
    placed: tr("Passées", "مسجلة"),
    confirmed: tr("Confirmées", "مؤكدة"),
    shipped: tr("Expédiées", "مشحونة"),
    delivered: tr("Livrées", "مسلمة"),
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{tr("Tunnel des commandes", "مسار الطلبيات")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {q.error ? (
          <p className="text-destructive">{dbErrorMessage(q.error)}</p>
        ) : !q.data ? (
          <p className="text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
        ) : (
          orderFunnel(q.data).map((s) => (
            <div key={s.stage}>
              <div className="flex justify-between">
                <span>{labels[s.stage]}</span>
                <span className="tabular-nums">
                  {s.count} · {s.pct} %
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted">
                <div className="h-2 rounded-full bg-primary" style={{ width: `${s.pct}%` }} />
              </div>
            </div>
          ))
        )}
        {q.data?.length === limit && (
          <p className="text-xs text-muted-foreground">
            {tr(
              `Calculé sur les ${limit} commandes les plus récentes.`,
              `محسوب على آخر ${limit} طلبية.`,
            )}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
