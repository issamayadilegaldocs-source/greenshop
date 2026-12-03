import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAdminConfirm } from "@/components/admin/ui/AdminConfirmDialog";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any; // 0081 objects are not in the generated types yet

/** Customer data rights: download own data, ask for account data deletion (migration 0081). */
export function DataRightsCard() {
  const { tr } = useI18n();
  const qc = useQueryClient();
  const { confirm, dialog } = useAdminConfirm();
  const pending = useQuery({
    queryKey: ["my-deletion-request"],
    queryFn: async () => {
      const { data } = await db
        .from("data_requests")
        .select("id")
        .eq("kind", "deletion")
        .eq("status", "pending")
        .limit(1);
      return (data?.length ?? 0) > 0;
    },
  });

  const act = useMutation({
    mutationFn: async (kind: "export" | "delete") => {
      const { data, error } = await db.rpc(
        kind === "export" ? "export_my_data" : "request_account_deletion",
      );
      if (error) throw error;
      if (kind === "export") {
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = "mes-donnees-maison-noura.json";
        a.click();
        URL.revokeObjectURL(url);
      } else {
        toast.success(tr("Demande enregistrée.", "تم تسجيل طلبك."));
        void qc.invalidateQueries({ queryKey: ["my-deletion-request"] });
      }
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="mt-4 rounded-xl border p-4">
      {dialog}
      <p className="text-sm font-semibold">{tr("Mes données personnelles", "بياناتي الشخصية")}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {tr(
          "La suppression efface vos données de compte et marketing après validation. Les commandes et factures sont conservées pour les obligations légales.",
          "الحذف يمسح بيانات حسابك والتسويق بعد المصادقة. تُحفظ الطلبات والفواتير للالتزامات القانونية.",
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={act.isPending}
          onClick={() => act.mutate("export")}
        >
          <Download className="h-4 w-4" />
          {tr("Télécharger mes données", "تنزيل بياناتي")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          disabled={act.isPending || pending.data}
          onClick={() =>
            confirm({
              title: tr("Demander la suppression de mes données ?", "طلب حذف بياناتي؟"),
              description: tr(
                "Notre équipe traitera la demande sous 30 jours.",
                "سيعالج فريقنا الطلب خلال 30 يوماً.",
              ),
              confirmLabel: tr("Envoyer la demande", "إرسال الطلب"),
              destructive: true,
              onConfirm: () => act.mutate("delete"),
            })
          }
        >
          <UserX className="h-4 w-4" />
          {pending.data
            ? tr("Suppression demandée", "تم طلب الحذف")
            : tr("Demander la suppression", "طلب الحذف")}
        </Button>
      </div>
    </div>
  );
}
