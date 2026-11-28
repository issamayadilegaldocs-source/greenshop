import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Download, Printer } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchBiAnalyticsSnapshot } from "@/lib/bi/bi-api";
import { formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/analytics")({
  head: () => ({
    meta: [{ title: "Analytics & BI — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminAnalyticsPage,
});

function AdminAnalyticsPage() {
  const { tr, locale } = useI18n();

  const biQ = useQuery({
    queryKey: ["admin", "bi-analytics"],
    queryFn: fetchBiAnalyticsSnapshot,
  });

  function exportBiCsv() {
    if (!biQ.data) return;
    const rows = [
      ["Section", "Dimension", "Valeur_TND", "Volume"],
      ...biQ.data.salesByDate.map((d) => [
        "Ventes_Jour",
        d.date,
        d.revenueTnd.toFixed(3),
        String(d.orders),
      ]),
      ...biQ.data.salesByCity.map((c) => [
        "Ventes_Region",
        c.city,
        c.revenueTnd.toFixed(3),
        String(c.orders),
      ]),
      ...biQ.data.salesByCategory.map((c) => [
        "Ventes_Categorie",
        c.category,
        c.revenueTnd.toFixed(3),
        String(c.qty),
      ]),
    ];
    const csv =
      "\uFEFF" + rows.map((r) => r.map((x) => `"${x.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bi-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BarChart3}
        title={tr("Analytics & Business Intelligence", "التحليلات وذكاء الأعمال")}
        description={tr(
          "Ventes par date, région et catégorie, valorisation stock, ROAS marketing et taux opérationnels.",
          "المبيعات حسب التاريخ والولاية والقسم، قيمة المخزون، عائد التسويق والأداء التشغيلي.",
        )}
        actions={
          <>
            <Button variant="outline" onClick={exportBiCsv} disabled={!biQ.data}>
              <Download className="h-4 w-4" />
              {tr("Exporter CSV", "تصدير CSV")}
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              {tr("Imprimer / PDF", "طباعة / PDF")}
            </Button>
          </>
        }
      />

      {biQ.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : biQ.isError || !biQ.data ? (
        <ErrorState error={biQ.error} onRetry={() => biQ.refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>{tr("CA Total Valide", "إجمالي المبيعات")}</CardDescription>
                <CardTitle className="text-2xl">
                  {formatTND(biQ.data.kpis.totalRevenueTnd, locale)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {tr("Panier moyen :", "متوسط الطلب:")}{" "}
                {formatTND(biQ.data.kpis.avgOrderValueTnd, locale)}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>
                  {tr("Taux Livraison / Annulation", "التوصيل / الإلغاء")}
                </CardDescription>
                <CardTitle className="text-2xl">
                  {biQ.data.kpis.deliveryRatePct}% / {biQ.data.kpis.cancelRatePct}%
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {tr("Retours :", "المرتجعات:")} {biQ.data.kpis.returnRatePct}% ·{" "}
                {biQ.data.kpis.ordersTotal} {tr("commandes", "طلب")}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>{tr("Valorisation Stock (Coût)", "قيمة المخزون")}</CardDescription>
                <CardTitle className="text-2xl">
                  {formatTND(biQ.data.kpis.inventoryValuationTnd, locale)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {biQ.data.kpis.totalUnitsInStock} {tr("unités en stock", "وحدة في المخزون")}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>
                  {tr("ROAS Marketing Global", "عائد الإنفاق الإعلاني")}
                </CardDescription>
                <CardTitle className="text-2xl">{biQ.data.kpis.blendedRoas}x</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {tr("Dépenses :", "الإنفاق:")} {formatTND(biQ.data.kpis.marketingSpendTnd, locale)}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>
                  {tr("Évolution du CA par date (TND)", "تطور المبيعات حسب التاريخ")}
                </CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={biQ.data.salesByDate}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar
                      dataKey="revenueTnd"
                      name="CA (TND)"
                      fill="#16a34a"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>
                  {tr("Ventes par gouvernorat / ville", "المبيعات حسب الولاية / المدينة")}
                </CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={biQ.data.salesByCity} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="city" type="category" width={95} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar
                      dataKey="revenueTnd"
                      name="CA (TND)"
                      fill="#0f766e"
                      radius={[0, 6, 6, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{tr("Performance par catégorie", "الأداء حسب القسم")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="py-2 text-start">{tr("Catégorie", "القسم")}</th>
                      <th className="py-2 text-end">{tr("Quantité vendue", "الكمية المباعة")}</th>
                      <th className="py-2 text-end">{tr("Chiffre d'affaires", "رقم المعاملات")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {biQ.data.salesByCategory.map((c) => (
                      <tr key={c.category} className="border-b last:border-0">
                        <td className="py-2.5 font-medium">{c.category}</td>
                        <td className="py-2.5 text-end">{c.qty}</td>
                        <td className="py-2.5 text-end font-semibold">
                          {formatTND(c.revenueTnd, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
