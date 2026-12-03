import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { dbErrorMessage, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { marginSummary } from "@/lib/margin-summary";

const NOT_SALES = ["cancelled", "returned", "refused", "return_in_progress"];

/** Estimated and realised margin with their completeness (cahier des charges §11.1). */
export function DashboardMargin({ days }: { days: number }) {
  const { tr, locale } = useI18n();
  const { isAdmin, can } = useAuth();
  const allowed = isAdmin || can("finances.view");
  const q = useQuery({
    queryKey: ["admin", "dashboard", "margin", days],
    enabled: allowed,
    queryFn: async () => {
      const since = new Date(Date.now() - days * 86_400_000).toISOString();
      const { data, error } = await fetchAllRows((from, to) =>
        supabase
          .from("order_items")
          .select(
            "quantity, line_total, unit_cost, orders!inner(status, created_at, archived_at), order_batch_allocations(quantity, unit_cost_tnd, released_at)",
          )
          .gte("orders.created_at", since)
          .is("orders.archived_at", null)
          .order("id")
          .range(from, to),
      );
      if (error) throw error;
      return marginSummary(
        data
          .filter((i) => !NOT_SALES.includes(i.orders.status))
          .map((i) => ({
            ...i,
            delivered: i.orders.status === "delivered",
            lots: (i.order_batch_allocations ?? []).filter((a) => !a.released_at),
          })),
      );
    },
  });
  if (!allowed) return null;
  if (q.error) return <p className="text-sm text-destructive">{dbErrorMessage(q.error)}</p>;
  const d = q.data;
  if (!d) return null;
  const cards = [
    [
      tr("Marge estimée", "الهامش التقديري"),
      d.estimatedTnd,
      d.estimatedCompletenessPct,
      tr("lignes avec coût", "سطور بتكلفة"),
    ],
    [
      tr("Marge réalisée", "الهامش المحقق"),
      d.realisedTnd,
      d.realisedCompletenessPct,
      tr("lignes livrées couvertes par des lots", "سطور مسلمة مغطاة بدفعات"),
    ],
  ] as const;
  return (
    <div className="grid gap-3.5 sm:grid-cols-2">
      {cards.map(([label, value, complete, basis]) => (
        <div key={label} className="rounded-xl border bg-card p-4">
          <p className="text-[13px] font-semibold text-muted-foreground">{label}</p>
          <p className="text-2xl font-extrabold tabular-nums">{formatTND(value, locale)}</p>
          <p className={complete < 90 ? "text-xs text-warning" : "text-xs text-muted-foreground"}>
            {tr("Données complètes :", "اكتمال البيانات:")} {complete}% ({basis})
          </p>
        </div>
      ))}
    </div>
  );
}
