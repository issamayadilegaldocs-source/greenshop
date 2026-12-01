import { useCallback, useState } from "react";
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
  onConfirm: () => void | Promise<void>;
};

export function AdminConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & AdminConfirmOptions) {
  const { tr } = useI18n();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel ?? tr("Annuler", "إلغاء")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              void onConfirm();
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
      onConfirm={() => {
        const fn = opts.onConfirm;
        setOpts(null);
        return fn();
      }}
    />
  ) : null;

  return { confirm, dialog };
}
