import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";

/**
 * Data exports are reserved to administrators (owner decision, cahier des charges §12.2).
 * This stops the download in the interface; table reads stay governed by the database rules.
 */
export function useExportGuard() {
  const { isAdmin } = useAuth();
  const { tr } = useI18n();
  return () => {
    if (!isAdmin) {
      toast.error(tr("L'export est réservé aux administrateurs.", "التصدير مخصص للمسؤولين."));
    }
    return isAdmin;
  };
}
