import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";
import { formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0094 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
const NOT_SALES = ["cancelled", "returned", "refused", "return_in_progress"];

type Row = {
  source: string;
  campaign: string | null;
  orders: { total: number; status: string };
};

/** Orders and sales brought by campaign links (§10). Absent before 0094 or without access. */
export function CampaignAttribution({ days }: { days: number | null }) {
  const { tr, locale } = useI18n();
  const q = useQuery({
    queryKey: ["admin", "bi-analytics", "attribution", days],
    retry: false,
    queryFn: async () => {
      const { data, error } = await fetchAllRows<Row, Error>((from, to) => {
        const query = db
          .from("order_attribution")
          .select("source, campaign, orders!inner(total, status)")
          .order("order_id")
          .range(from, to);
        return days
          ? query.gte("created_at", new Date(Date.now() - days * 86_400_000).toISOString())
          : query;
      });
      if (error) throw error;
      const groups = new Map<string, { count: number; total: number }>();
      for (const r of data) {
        if (NOT_SALES.includes(r.orders.status)) continue;
        const key = r.campaign ? `${r.source} · ${r.campaign}` : r.source;
        const g = groups.get(key) ?? { count: 0, total: 0 };
        groups.set(key, { count: g.count + 1, total: g.total + Number(r.orders.total) });
      }
      return [...groups].sort((a, b) => b[1].total - a[1].total).slice(0, 20);
    },
  });
  if (!q.data) return null;

  return (
    <section className="rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-semibold">
        {tr("Ventes par campagne (liens UTM)", "المبيعات حسب الحملة")}
      </h2>
      {q.data.length === 0 && (
        <p className="text-muted-foreground">
          {tr("Aucune commande attribuée.", "لا توجد طلبيات.")}
        </p>
      )}
      <ul className="divide-y">
        {q.data.map(([name, g]) => (
          <li key={name} className="flex justify-between gap-3 py-1.5">
            <span>{name}</span>
            <span className="tabular-nums">
              {g.count} · {formatTND(g.total, locale)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
