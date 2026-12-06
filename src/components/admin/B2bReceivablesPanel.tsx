import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatTND } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

type B2bReceivableOrder = {
  id: string;
  reference: string;
  customer_name: string;
  total: number;
  payment_status: string;
  b2b_due_date: string | null;
  created_at: string;
};

export function B2bReceivablesPanel() {
  const { locale, tr } = useI18n();
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["admin", "b2b-receivables"],
    queryFn: async (): Promise<B2bReceivableOrder[]> => {
      const { data, error } = await sb
        .from("orders")
        .select("*")
        .eq("payment_method", "b2b_terms")
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return ((data ?? []) as B2bReceivableOrder[]).sort((a, b) =>
        (a.b2b_due_date ?? "9999-12-31").localeCompare(b.b2b_due_date ?? "9999-12-31"),
      );
    },
  });

  const collectMut = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await sb.rpc("record_b2b_payment", { _order_id: orderId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(
        tr("Facture B2B encaissée et crédit libéré", "تم تحصيل الفاتورة وتحرير الرصيد"),
      );
      void qc.invalidateQueries({ queryKey: ["admin", "b2b-receivables"] });
      void qc.invalidateQueries({ queryKey: ["admin", "ref-b2b"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const rows = q.data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const unpaidTotal = rows
    .filter((r) => r.payment_status !== "paid")
    .reduce((s, r) => s + Number(r.total), 0);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Building2 className="h-4 w-4 text-[#154734]" />
          {tr("Échéancier des factures à terme (B2B)", "جدول استحقاق الفواتير الآجلة للشركات")}
        </CardTitle>
        <Badge variant="outline">
          {tr("Encours :", "المستحق:")} {formatTND(unpaidTotal, locale)}
        </Badge>
      </CardHeader>
      <CardContent className="divide-y text-sm">
        {rows.length === 0 ? (
          <p className="py-4 text-muted-foreground">
            {tr("Aucune facture B2B à terme pour le moment.", "لا توجد فواتير آجلة للشركات حالياً.")}
          </p>
        ) : (
          rows.map((r) => {
            const overdue =
              r.payment_status !== "paid" && Boolean(r.b2b_due_date && r.b2b_due_date < today);
            return (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold">
                    {r.reference} — {r.customer_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {tr("Échéance :", "تاريخ الاستحقاق:")} {r.b2b_due_date ?? "—"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">
                    {formatTND(Number(r.total), locale)}
                  </span>
                  {r.payment_status === "paid" ? (
                    <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                      <CheckCircle2 className="me-1 h-3 w-3" />
                      {tr("Encaissée", "مدفوعة")}
                    </Badge>
                  ) : (
                    <>
                      {overdue && <Badge variant="destructive">{tr("En retard", "متأخرة")}</Badge>}
                      <Button
                        size="sm"
                        disabled={collectMut.isPending}
                        onClick={() => collectMut.mutate(r.id)}
                      >
                        {tr("Encaisser", "تحصيل")}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
