import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Not in the generated types until migration 0096 is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Row = {
  id: string;
  customer_name: string;
  phone: string;
  city: string;
  quantity: number;
  created_at: string;
  product_variants: { sku: string; inventory: { available: number } | null } | null;
};

/** Open pre-orders waiting for their goods. Absent before migration 0096 or when empty. */
export function PreorderQueue() {
  const { tr, locale } = useI18n();
  const { isAdmin, can } = useAuth();
  const qc = useQueryClient();
  const key = ["admin", "preorders"];
  const q = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("preorders")
        .select("*, product_variants(sku, inventory(available))")
        .eq("status", "open")
        .order("created_at")
        .limit(200);
      if (error) throw error;
      return data as Row[];
    },
  });
  const act = useMutation({
    mutationFn: async ([fn, id]: ["convert_preorder" | "cancel_preorder", string]) => {
      const { error } = await db.rpc(fn, { _id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Précommande mise à jour", "تم التحديث"));
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  if (!q.data?.length) return null;
  const mayAct = isAdmin || can("orders.manage");

  return (
    <section className="rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-semibold">{tr("Précommandes en attente", "الطلبات المسبقة")}</h2>
      <ul className="divide-y">
        {q.data.map((r) => {
          const inStock = (r.product_variants?.inventory?.available ?? 0) >= r.quantity;
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <b>{r.customer_name}</b> · {r.phone} · {r.city} · {r.product_variants?.sku} ×{" "}
                {r.quantity}
                <span className="block text-xs text-muted-foreground">
                  {formatDate(r.created_at, locale)} ·{" "}
                  {inStock
                    ? tr("Stock arrivé", "وصلت البضاعة")
                    : tr("En attente d'arrivage", "قيد الانتظار")}
                </span>
              </span>
              {mayAct && (
                <span className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={!inStock || act.isPending}
                    onClick={() => act.mutate(["convert_preorder", r.id])}
                  >
                    {tr("Créer la commande", "إنشاء الطلبية")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={act.isPending}
                    onClick={() => act.mutate(["cancel_preorder", r.id])}
                  >
                    {tr("Annuler", "إلغاء")}
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
