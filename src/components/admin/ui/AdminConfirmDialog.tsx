import { useCallback, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type AdminConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Ask for a mandatory reason (min. 5 characters), passed to onConfirm. */
  requireReason?: boolean;
  onConfirm: (reason: string) => void | Promise<void>;
};

export function AdminConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  requireReason = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & AdminConfirmOptions) {
  const { tr } = useI18n();
  const [reason, setReason] = useState("");
  const reasonMissing = requireReason && reason.trim().length < 5;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {requireReason && (
          <Textarea
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label={tr("Motif obligatoire", "السبب إجباري")}
            placeholder={tr(
              "Motif obligatoire (conservé dans le journal d'audit)",
              "السبب إجباري (يُحفظ في سجل التدقيق)",
            )}
          />
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel ?? tr("Annuler", "إلغاء")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={reasonMissing}
            onClick={() => {
              void onConfirm(reason.trim());
            }}
            className={cn(
              destructive && "bg-destructive text-destructive-foreground hover:bg-destructive/90",
            )}
          >
            {confirmLabel ?? tr("Confirmer", "تأكيد")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Drop-in async replacement for native window.confirm() across admin pages.
 */
export function useAdminConfirm() {
  const [opts, setOpts] = useState<AdminConfirmOptions | null>(null);

  const confirm = useCallback((options: AdminConfirmOptions) => {
    setOpts(options);
  }, []);

  const dialog = opts ? (
    <AdminConfirmDialog
      open={true}
      onOpenChange={(open) => {
        if (!open) setOpts(null);
      }}
      {...opts}
      onConfirm={(reason) => {
        const fn = opts.onConfirm;
        setOpts(null);
        return fn(reason);
      }}
    />
  ) : null;

  return { confirm, dialog };
}
