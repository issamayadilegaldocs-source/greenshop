import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAdminConfirm } from "@/components/admin/ui/AdminConfirmDialog";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any; // 0081 objects are not in the generated types yet

/** Pending customer data deletion requests; administrators approve or reject them. */
export function DeletionRequests() {
  const { tr } = useI18n();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const { confirm, dialog } = useAdminConfirm();
  const q = useQuery({
    queryKey: ["admin", "deletion-requests"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await db
        .from("data_requests")
        .select("id, user_email, note, created_at")
        .eq("kind", "deletion")
        .eq("status", "pending")
        .order("created_at");
      if (error) throw error;
      return data as {
        id: string;
        user_email: string | null;
        note: string | null;
        created_at: string;
      }[];
    },
  });
  const process = useMutation({
    mutationFn: async (a: { id: string; approve: boolean }) => {
      const { error } = await db.rpc("process_deletion_request", {
        _request_id: a.id,
        _approve: a.approve,
      });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "deletion-requests"] }),
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (!q.data?.length) return null;
  return (
    <div className="mb-4 rounded-xl border border-amber-300 p-4">
      {dialog}
      <p className="text-sm font-semibold">
        {tr("Demandes de suppression de données", "طلبات حذف البيانات")} ({q.data.length})
      </p>
      <ul className="mt-2 divide-y">
        {q.data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>
              {r.user_email ?? r.id} · {formatDate(r.created_at)}
              {r.note ? ` · ${r.note}` : ""}
            </span>
            <span className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                disabled={process.isPending}
                onClick={() =>
                  confirm({
                    title: tr("Anonymiser ce client ?", "إخفاء هوية هذا الحريف؟"),
                    description: tr(
                      "Action irréversible : profil, adresses, favoris, paniers et consentements sont effacés. Commandes et factures sont conservées.",
                      "عملية لا رجعة فيها. تُحفظ الطلبات والفواتير.",
                    ),
                    confirmLabel: tr("Anonymiser", "إخفاء الهوية"),
                    destructive: true,
                    onConfirm: () => process.mutate({ id: r.id, approve: true }),
                  })
                }
              >
                {tr("Anonymiser", "إخفاء الهوية")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={process.isPending}
                onClick={() => process.mutate({ id: r.id, approve: false })}
              >
                {tr("Refuser", "رفض")}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
