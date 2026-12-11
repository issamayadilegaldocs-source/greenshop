import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { LayoutTemplate, MousePointerClick, Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";

const HomepageCmsPanel = lazy(() =>
  import("@/components/admin/HomepageEditor").then((m) => ({ default: m.HomepageCmsPanel })),
);

/**
 * F-49: Admin-only floating toolbar on the live homepage.
 * Supports both opening the full editor and enabling "click-to-edit" on any homepage section.
 */
export function HomeEditBar({
  editMode = false,
  onToggleEditMode,
  focusSectionKey,
  onClearFocus,
}: {
  editMode?: boolean;
  onToggleEditMode?: () => void;
  focusSectionKey?: string | null;
  onClearFocus?: () => void;
} = {}) {
  const { tr } = useI18n();
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (focusSectionKey) setOpen(true);
  }, [focusSectionKey]);

  if (!isAdmin) return null;

  return (
    <>
      <div className="fixed bottom-24 start-4 z-40 flex flex-wrap gap-2 md:bottom-6">
        <Link
          to="/admin/homepage"
          className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-lg transition hover:opacity-95"
        >
          <LayoutTemplate className="h-3.5 w-3.5" aria-hidden />
          {tr("Studio visuel", "المحرر البصري")}
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-black px-4 py-2 text-xs font-semibold text-white shadow-lg"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          {tr("Modifier l'accueil", "تعديل الصفحة الرئيسية")}
        </button>
        {onToggleEditMode && (
          <button
            type="button"
            onClick={onToggleEditMode}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shadow-lg transition ${
              editMode
                ? "bg-primary text-primary-foreground ring-2 ring-primary/40"
                : "border bg-white text-black"
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5" aria-hidden />
            {editMode
              ? tr("Édition au clic : ACTIVE", "التعديل بالنقر: مفعل")
              : tr("Modifier au clic", "تعديل بالنقر")}
          </button>
        )}
      </div>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) onClearFocus?.();
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {tr("Éditeur visuel de l'accueil", "المحرر البصري للصفحة الرئيسية")}
            </DialogTitle>
          </DialogHeader>
          <Suspense
            fallback={
              <p className="text-sm text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
            }
          >
            <HomepageCmsPanel initialFocusKey={focusSectionKey ?? null} />
          </Suspense>
        </DialogContent>
      </Dialog>
    </>
  );
}
