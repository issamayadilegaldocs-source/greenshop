import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/admin/AdminShell";
import { HomepageCmsPanel } from "@/components/admin/HomepageEditor";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/homepage")({
  component: HomepageAdmin,
});

function HomepageAdmin() {
  const { tr } = useI18n();
  return (
    <div className="space-y-6">
      <PageHeader
        title={tr("Page d'accueil", "الصفحة الرئيسية")}
        description={tr(
          "Images, liens, rangées de produits et ordre des blocs de la boutique.",
          "الصور والروابط وصفوف المنتجات وترتيب الأقسام.",
        )}
      />
      <HomepageCmsPanel />
    </div>
  );
}
