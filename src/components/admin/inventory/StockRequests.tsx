import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any; // 0083 objects are not in the generated types yet

type Pending = {
  id: string;
  action: string;
  quantity: number;
  reason: string;
  available_then: number | null;
  damaged_then: number | null;
  requested_by: string;
  requested_email: string | null;
  requested_at: string;
  product_variants: { sku: string | null; products: { name_fr: string } | null } | null;
};

/** Stock corrections waiting for approval (migration 0083). */
export function StockRequests({
  actions,
}: {
  actions: readonly { value: string; fr: string; ar: string }[];
}) {
  const { tr } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "stock-requests"],
    queryFn: async () => {
      const { data, error } = await db
        .from("stock_adjustment_requests")
        .select("*, product_variants(sku, products(name_fr))")
        .eq("status", "pending")
        .order("requested_at");
      if (error) throw error;
      return data as Pending[];
    },
  });
  const decide = useMutation({
    mutationFn: async (a: { id: string; approve: boolean }) => {
      const { error } = await db.rpc("decide_stock_adjustment", {
        _request_id: a.id,
        _approve: a.approve,
      });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (!q.data?.length) return null;
  return (
    <div className="mb-4 rounded-xl border border-amber-300 p-4">
      <p className="text-sm font-semibold">
        {tr("Corrections de stock à approuver", "تصحيحات مخزون في انتظار المصادقة")} (
        {q.data.length})
      </p>
      <ul className="mt-2 divide-y">
        {q.data.map((r) => {
          const a = actions.find((x) => x.value === r.action);
          return (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <span>
                <b>
                  {r.product_variants?.products?.name_fr} {r.product_variants?.sku}
                </b>{" "}
                · {a ? tr(a.fr, a.ar) : r.action} ×{r.quantity} · {r.reason}
                <span className="block text-xs text-muted-foreground">
                  {r.requested_email} · {formatDate(r.requested_at)} ·{" "}
                  {tr("à la demande", "عند الطلب")} : {r.available_then} / {r.damaged_then}{" "}
                  {tr("(disponible / endommagé)", "(متوفر / تالف)")}
                </span>
              </span>
              {r.requested_by === user?.id ? (
                <span className="text-xs text-muted-foreground">
                  {tr("En attente d'approbation", "في انتظار المصادقة")}
                </span>
              ) : (
                <span className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: r.id, approve: true })}
                  >
                    {tr("Approuver", "موافقة")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: r.id, approve: false })}
                  >
                    {tr("Refuser", "رفض")}
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
