import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { lotMargins } from "@/lib/lot-margin";

/** Realised margin lot by lot, on delivered orders (cahier des charges §5.6). */
export function LotMargins() {
  const { tr, locale } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "finances", "lot-margins"],
    queryFn: async () => {
      const { data, error } = await fetchAllRows((from, to) =>
        supabase
          .from("order_batch_allocations")
          .select(
            "batch_id, quantity, unit_cost_tnd, order_items(quantity, line_total), stock_batches(batch_code, origin_type), orders!inner(status)",
          )
          .eq("orders.status", "delivered")
          .is("released_at", null)
          .order("id")
          .range(from, to),
      );
      if (error) throw error;
      return lotMargins(data);
    },
  });
  if (q.error) return <p className="text-sm text-destructive">{dbErrorMessage(q.error)}</p>;
  if (!q.data) return null;
  if (!q.data.length)
    return (
      <p className="text-sm text-muted-foreground">
        {tr("Aucune vente livrée rattachée à un lot.", "لا توجد مبيعات مسلمة مرتبطة بدفعة.")}
      </p>
    );
  return (
    <div className="space-y-2 text-sm">
      <h3 className="font-semibold">{tr("Marge réalisée par lot", "الهامش المحقق لكل دفعة")}</h3>
      <div className="max-h-96 overflow-auto">
        <table className="w-full">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 text-start">{tr("Lot", "الدفعة")}</th>
              <th className="py-1 text-end">{tr("Unités", "الوحدات")}</th>
              <th className="py-1 text-end">{tr("Ventes", "المبيعات")}</th>
              <th className="py-1 text-end">{tr("Coût", "التكلفة")}</th>
              <th className="py-1 text-end">{tr("Marge", "الهامش")}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {q.data.map((l) => (
              <tr key={l.batch}>
                <td className="py-1">
                  {l.batch} <span className="text-xs text-muted-foreground">{l.origin}</span>
                </td>
                <td className="py-1 text-end tabular-nums">{l.quantity}</td>
                <td className="py-1 text-end tabular-nums">{formatTND(l.revenueTnd, locale)}</td>
                <td className="py-1 text-end tabular-nums">{formatTND(l.costTnd, locale)}</td>
                <td className="py-1 text-end font-semibold tabular-nums">
                  {formatTND(l.marginTnd, locale)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
