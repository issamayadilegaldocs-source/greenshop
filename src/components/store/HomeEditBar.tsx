import { lazy, Suspense, useState } from "react";
import { Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";

// The editor loads only for administrators who open it.
const HomepageCmsPanel = lazy(() =>
  import("@/components/admin/HomepageEditor").then((m) => ({ default: m.HomepageCmsPanel })),
);

/** Admin-only: edit the home page from the home page itself (cahier des charges V2 §5.3). */
export function HomeEditBar() {
  const { tr } = useI18n();
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  if (!isAdmin) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-24 start-4 z-40 inline-flex items-center gap-2 rounded-full bg-black px-4 py-2 text-xs font-semibold text-white shadow-lg md:bottom-6"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        {tr("Modifier l'accueil", "تعديل الصفحة الرئيسية")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tr("Modifier l'accueil", "تعديل الصفحة الرئيسية")}</DialogTitle>
          </DialogHeader>
          <Suspense
            fallback={
              <p className="text-sm text-muted-foreground">{tr("Chargement…", "جارٍ التحميل…")}</p>
            }
          >
            <HomepageCmsPanel />
          </Suspense>
        </DialogContent>
      </Dialog>
    </>
  );
}
