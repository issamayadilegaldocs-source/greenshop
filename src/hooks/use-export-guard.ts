import { logSensitiveAccess } from "@/lib/access-journal";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";

/**
 * Data exports are reserved to administrators, plus the role holding `permission` where one is given
 * (cahier des charges V2 §19.1: Finance exports the accounting file).
 * This stops the download in the interface; table reads stay governed by the database rules.
 */
export function useExportGuard(permission?: string) {
  const { isAdmin, can } = useAuth();
  const { tr } = useI18n();
  return () => {
    const allowed = isAdmin || (!!permission && can(permission));
    if (!allowed) {
      toast.error(
        tr("Vous n'avez pas le droit d'exporter ces données.", "لا تملك صلاحية التصدير."),
      );
    } else logSensitiveAccess("export", window.location.pathname);
    return allowed;
  };
}
