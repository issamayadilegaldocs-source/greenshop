import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAdminConfirm } from "@/components/admin/ui/AdminConfirmDialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { dbErrorMessage, formatDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/** Customers past the retention period; each anonymisation is confirmed one by one. */
export function RetentionCard() {
  const { tr, locale } = useI18n();
  const qc = useQueryClient();
  const { confirm, dialog } = useAdminConfirm();
  const q = useQuery({
    queryKey: ["admin", "retention"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("retention_candidates");
      if (error) throw error;
      return data;
    },
  });
  const run = useMutation({
    mutationFn: async (key: string) => {
      const { error } = await supabase.rpc("anonymise_inactive_customer", { _key: key });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Client anonymisé", "تم إخفاء هوية الحريف"));
      qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });
  return (
    <div className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <p className="font-semibold">{tr("Clients inactifs à anonymiser", "حرفاء غير نشطين")}</p>
      <p className="text-sm text-muted-foreground">
        {tr(
          "Les commandes et la comptabilité restent conservées. L'anonymisation est définitive.",
          "تبقى الطلبيات والمحاسبة محفوظة. إخفاء الهوية نهائي.",
        )}
      </p>
      {q.error ? (
        <p className="text-sm text-destructive">{dbErrorMessage(q.error)}</p>
      ) : !q.data?.length ? (
        <p className="text-sm">
          {q.isLoading
            ? tr("Chargement…", "جارٍ التحميل…")
            : tr("Aucun client au-delà du délai.", "لا يوجد حريف تجاوز المدة.")}
        </p>
      ) : (
        <ul className="max-h-80 divide-y overflow-y-auto text-sm">
          {q.data.map((c) => (
            <li key={c.customer_key} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 truncate">
                {c.full_name ?? tr("Client", "حريف")} · {formatDate(c.last_activity, locale)}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={run.isPending}
                onClick={() =>
                  confirm({
                    title: tr(
                      `Anonymiser définitivement « ${c.full_name ?? "Client"} » ?`,
                      `إخفاء هوية « ${c.full_name ?? "حريف"} » نهائياً؟`,
                    ),
                    confirmLabel: tr("Anonymiser", "إخفاء الهوية"),
                    destructive: true,
                    onConfirm: () => run.mutate(c.customer_key),
                  })
                }
              >
                {tr("Anonymiser", "إخفاء الهوية")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </div>
  );
}
