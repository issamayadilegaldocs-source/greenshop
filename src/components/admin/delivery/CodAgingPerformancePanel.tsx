import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BarChart3, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

type ShipmentLite = {
  id: string;
  order_reference: string | null;
  tracking_number: string | null;
  status: string;
  cod_amount_tnd: number;
  carrier_fee_tnd: number;
  carrier_commission_tnd?: number;
  net_payable_tnd: number;
  reconciliation_status: "unreconciled" | "reconciled";
  delivered_at?: string | null;
  updated_at?: string | null;
  created_at: string;
  delivery_providers?: { name: string } | null;
};

function shipmentDeliveredRef(s: ShipmentLite): string {
  return s.delivered_at || s.updated_at || s.created_at;
}

export function CodAgingPerformancePanel({ shipments }: { shipments: ShipmentLite[] }) {
  const { tr, locale } = useI18n();

  const alertDaysQ = useQuery({
    queryKey: ["admin", "cod-alert-days"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabase as any)
        .from("store_settings")
        .select("cod_reconcile_alert_days")
        .limit(1)
        .maybeSingle();
      return Number(data?.cod_reconcile_alert_days ?? 7);
    },
  });

  const thresholdDays = alertDaysQ.data ?? 7;
  const now = Date.now();

  const unreconciledDelivered = shipments.filter(
    (s) => s.status === "delivered" && s.reconciliation_status === "unreconciled",
  );

  const overdue = unreconciledDelivered.filter(
    (s) => (now - new Date(shipmentDeliveredRef(s)).getTime()) / 86_400_000 > thresholdDays,
  );

  const byCarrier = new Map<
    string,
    {
      name: string;
      total: number;
      delivered: number;
      failed: number;
      codTotal: number;
      unreconciledDue: number;
      fees: number;
    }
  >();

  for (const s of shipments) {
    const name = s.delivery_providers?.name ?? tr("Non assigné", "غير محدد");
    const cur = byCarrier.get(name) ?? {
      name,
      total: 0,
      delivered: 0,
      failed: 0,
      codTotal: 0,
      unreconciledDue: 0,
      fees: 0,
    };
    cur.total += 1;
    if (s.status === "delivered") cur.delivered += 1;
    if (
      s.status === "failed_delivery" ||
      s.status === "failed_attempt" ||
      s.status === "returned_to_origin" ||
      s.status === "lost" ||
      s.status === "damaged"
    ) {
      cur.failed += 1;
    }
    cur.codTotal += Number(s.cod_amount_tnd ?? 0);
    cur.fees += Number(s.carrier_fee_tnd ?? 0) + Number(s.carrier_commission_tnd ?? 0);
    if (s.status === "delivered" && s.reconciliation_status === "unreconciled") {
      cur.unreconciledDue += Number(s.net_payable_tnd ?? s.cod_amount_tnd ?? 0);
    }
    byCarrier.set(name, cur);
  }

  const carrierRows = [...byCarrier.values()].sort((a, b) => b.total - a.total);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4" />
            {tr("Ancienneté COD non rapproché", "أقدمية مبالغ COD غير المسواة")}
            {overdue.length > 0 && (
              <Badge variant="destructive" className="ms-2">
                <AlertTriangle className="me-1 h-3 w-3" />
                {overdue.length} {tr(`> ${thresholdDays}j`, `> ${thresholdDays} يوم`)}
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            {tr(
              `Seuil d'alerte configuré : ${thresholdDays} jours après livraison (modifiable dans Paramètres).`,
              `عتبة التنبيه : ${thresholdDays} أيام بعد التسليم.`,
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {unreconciledDelivered.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {tr(
                "Aucun colis livré en attente de rapprochement COD.",
                "لا توجد طرود مسلمة بانتظار التسوية.",
              )}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th className="px-3 py-2 text-start">{tr("Commande", "الطلب")}</th>
                    <th className="px-3 py-2 text-start">{tr("Transporteur", "شركة التوصيل")}</th>
                    <th className="px-3 py-2 text-end">{tr("Âge (jours)", "العمر (أيام)")}</th>
                    <th className="px-3 py-2 text-end">{tr("Net dû (TND)", "الصافي المستحق")}</th>
                    <th className="px-3 py-2 text-end">{tr("Date", "التاريخ")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {unreconciledDelivered.slice(0, 50).map((s) => {
                    const deliveredRef = shipmentDeliveredRef(s);
                    const ageDays = Math.max(
                      0,
                      Math.floor((now - new Date(deliveredRef).getTime()) / 86_400_000),
                    );
                    const isOverdue = ageDays > thresholdDays;
                    return (
                      <tr key={s.id} className={isOverdue ? "bg-red-50/50 dark:bg-red-950/20" : ""}>
                        <td className="px-3 py-2 font-mono text-xs">{s.order_reference ?? "—"}</td>
                        <td className="px-3 py-2">{s.delivery_providers?.name ?? "—"}</td>
                        <td className="px-3 py-2 text-end">
                          <Badge variant={isOverdue ? "destructive" : "secondary"}>
                            {ageDays} j
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-end font-semibold tabular-nums">
                          {formatTND(Number(s.net_payable_tnd ?? s.cod_amount_tnd), locale)}
                        </td>
                        <td className="px-3 py-2 text-end text-xs text-muted-foreground">
                          {formatDate(deliveredRef, locale)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 className="h-4 w-4" />
            {tr("Performance comparée des transporteurs", "مقارنة أداء شركات التوصيل")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <th className="px-3 py-2 text-start">{tr("Transporteur", "الشركة")}</th>
                  <th className="px-3 py-2 text-end">{tr("Colis", "الطرود")}</th>
                  <th className="px-3 py-2 text-end">{tr("Taux livraison", "نسبة التسليم")}</th>
                  <th className="px-3 py-2 text-end">
                    {tr("Échecs / Retours", "الفشل / الإرجاع")}
                  </th>
                  <th className="px-3 py-2 text-end">{tr("Coûts transport", "تكلفة الشحن")}</th>
                  <th className="px-3 py-2 text-end">{tr("COD restant dû", "COD المتبقي")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {carrierRows.map((c) => {
                  const delivRate = c.total > 0 ? Math.round((c.delivered / c.total) * 100) : 0;
                  const failRate = c.total > 0 ? Math.round((c.failed / c.total) * 100) : 0;
                  return (
                    <tr key={c.name}>
                      <td className="px-3 py-2 font-medium">{c.name}</td>
                      <td className="px-3 py-2 text-end tabular-nums">{c.total}</td>
                      <td className="px-3 py-2 text-end tabular-nums text-emerald-600">
                        {delivRate}%
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums text-amber-700">
                        {failRate}%
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        {formatTND(c.fees, locale)}
                      </td>
                      <td className="px-3 py-2 text-end font-semibold tabular-nums">
                        {formatTND(c.unreconciledDue, locale)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
