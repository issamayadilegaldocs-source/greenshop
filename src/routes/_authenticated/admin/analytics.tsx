import { useExportGuard } from "@/hooks/use-export-guard";
import { SearchMissesCard } from "@/components/admin/analytics/SearchMissesCard";
import { AcquisitionStats } from "@/components/admin/AcquisitionStats";
import { CampaignAttribution } from "@/components/admin/CampaignAttribution";
import { downloadCsv, downloadXlsx, toCsv } from "@/lib/csv";
import { supabase } from "@/integrations/supabase/client";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BarChart3, BookOpen, Download, Printer } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchBiAnalyticsSnapshot } from "@/lib/bi/bi-api";
import { KPI_DEFINITIONS } from "@/lib/bi/kpi-definitions";
import { formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/admin/analytics")({
  head: () => ({
    meta: [{ title: "Analytics & BI — Maison Noura" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminAnalyticsPage,
});

const QUALITY = {
  confirmed: ["Confirmé", "مؤكد"],
  estimate: ["Estimation", "تقديري"],
  missing: ["Non calculé", "غير محسوب"],
} as const;

function AdminAnalyticsPage() {
  const { tr, locale } = useI18n();
  const canExport = useExportGuard();
  const [days, setDays] = useState<string>("30");
  const [channel, setChannel] = useState<string>("all");
  const [city, setCity] = useState<string>("all");
  const [originType, setOriginType] = useState<string>("all");
  const [providerId, setProviderId] = useState<string>("all");
  const [supplierId, setSupplierId] = useState<string>("all");
  const [showGlossary, setShowGlossary] = useState<boolean>(false);

  // A role without access to one list simply gets no choice there.
  const options = useQuery({
    queryKey: ["admin", "bi-analytics", "options"],
    queryFn: async () => {
      const [providers, suppliers] = await Promise.all([
        supabase.from("delivery_providers").select("id, name").order("name"),
        supabase.from("suppliers").select("id, name").order("name"),
      ]);
      return { providers: providers.data ?? [], suppliers: suppliers.data ?? [] };
    },
  });

  const biQ = useQuery({
    queryKey: [
      "admin",
      "bi-analytics",
      { days, channel, city, originType, providerId, supplierId },
    ],
    queryFn: () =>
      fetchBiAnalyticsSnapshot({
        days: days === "all" ? null : Number(days),
        channel,
        city,
        originType,
        providerId,
        supplierId,
      }),
  });

  function exportBi(format: "csv" | "xlsx") {
    if (!canExport()) return;
    if (!biQ.data) return;
    const rows = [
      ["Section", "Dimension", "Valeur_TND", "Volume"],
      ...biQ.data.salesByDate.map((d) => ["Ventes_Jour", d.date, d.revenueTnd, d.orders]),
      ...biQ.data.salesByCity.map((c) => ["Ventes_Region", c.city, c.revenueTnd, c.orders]),
      ...biQ.data.salesByCategory.map((c) => ["Ventes_Categorie", c.category, c.revenueTnd, c.qty]),
    ];
    // The extract says which filters produced it (cahier des charges §15.4).
    const applied = [
      `periode=${days}`,
      `canal=${channel}`,
      `gouvernorat=${city}`,
      `origine=${originType}`,
      `transporteur=${options.data?.providers.find((p) => p.id === providerId)?.name ?? "all"}`,
      `fournisseur=${options.data?.suppliers.find((p) => p.id === supplierId)?.name ?? "all"}`,
    ].join(" ");
    const [header, ...body] = rows as [string[], ...(string | number)[][]];
    const filtered = [["Filtres", applied, "", ""], ...body];
    if (format === "xlsx") void downloadXlsx("bi-analytics", [header, ...filtered]);
    else downloadCsv("bi-analytics", toCsv(header, filtered));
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
            <Button
              variant={showGlossary ? "secondary" : "outline"}
              onClick={() => setShowGlossary((v) => !v)}
            >
              <BookOpen className="h-4 w-4" />
              {tr("Définitions KPI", "تعريفات المؤشرات")}
            </Button>
            <Button variant="outline" onClick={() => exportBi("csv")} disabled={!biQ.data}>
              <Download className="h-4 w-4" />
              {tr("Exporter CSV", "تصدير CSV")}
            </Button>
            <Button variant="outline" onClick={() => exportBi("xlsx")} disabled={!biQ.data}>
              <Download className="h-4 w-4" />
              XLSX
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              {tr("Imprimer / PDF", "طباعة / PDF")}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">{tr("7 derniers jours", "آخر 7 أيام")}</SelectItem>
            <SelectItem value="30">{tr("30 derniers jours", "آخر 30 يوماً")}</SelectItem>
            <SelectItem value="90">{tr("90 derniers jours", "آخر 90 يوماً")}</SelectItem>
            <SelectItem value="365">{tr("12 derniers mois", "آخر 12 شهراً")}</SelectItem>
            <SelectItem value="all">{tr("Toute la période", "كل الفترات")}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={channel} onValueChange={setChannel}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Tous les canaux", "كل القنوات")}</SelectItem>
            <SelectItem value="web">{tr("Site Web", "الموقع")}</SelectItem>
            <SelectItem value="pos">{tr("Caisse POS", "نقطة البيع")}</SelectItem>
            <SelectItem value="phone">{tr("Téléphone", "الهاتف")}</SelectItem>
            <SelectItem value="whatsapp">{tr("WhatsApp", "واتساب")}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={city} onValueChange={setCity}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Tous les gouvernorats", "كل الولايات")}</SelectItem>
            {(biQ.data?.availableCities ?? []).map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={originType} onValueChange={setOriginType}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Origine : Toutes", "المصدر: الكل")}</SelectItem>
            <SelectItem value="IMPORT">{tr("Import uniquement", "استيراد فقط")}</SelectItem>
            <SelectItem value="LOCAL">{tr("Local Tunisie uniquement", "محلي فقط")}</SelectItem>
          </SelectContent>
        </Select>

        {(
          [
            [
              providerId,
              setProviderId,
              options.data?.providers,
              tr("Tous les transporteurs", "كل الناقلين"),
            ],
            [
              supplierId,
              setSupplierId,
              options.data?.suppliers,
              tr("Tous les fournisseurs", "كل المزودين"),
            ],
          ] as const
        ).map(([value, set, list, all]) =>
          list?.length ? (
            <Select key={all} value={value} onValueChange={set}>
              <SelectTrigger className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{all}</SelectItem>
                {list.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null,
        )}
        {supplierId !== "all" && (
          <p className="text-xs text-muted-foreground">
            {tr(
              "Totaux : commandes contenant ce fournisseur. La valeur du stock n'est pas filtrée.",
              "المجاميع: الطلبيات التي تضم هذا المزود. قيمة المخزون غير مصفاة.",
            )}
          </p>
        )}
      </div>

      {showGlossary && (
        <Card className="border-primary/25 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <BookOpen className="h-4 w-4 text-primary" />
              {tr("Référentiel des formules KPI (§15)", "مرجع معادلات مؤشرات الأداء")}
            </CardTitle>
            <CardDescription>
              {tr(
                "Définitions normalisées utilisées par les tableaux de bord Direction, Finance et Audit Total.",
                "التعريفات المعتمدة في لوحات القيادة والمالية والتدقيق الشامل.",
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2">
            {KPI_DEFINITIONS.map((item) => (
              <div key={item.key} className="rounded-lg border bg-background p-3 text-xs space-y-1">
                <div className="font-semibold">{locale === "ar" ? item.labelAr : item.labelFr}</div>
                <p className="text-muted-foreground">{item.formulaFr}</p>
                <p className="text-muted-foreground">
                  {tr("Source", "المصدر")} : {item.sourceFr} · {tr("Mise à jour", "التحديث")} :{" "}
                  {item.frequencyFr} · {tr("Responsable", "المسؤول")} : {item.ownerFr}
                </p>
                <Badge variant="outline">
                  {tr(QUALITY[item.quality][0], QUALITY[item.quality][1])}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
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
                  {tr("Marge Brute Estimée", "الهامش الإجمالي التقديري")}
                </CardDescription>
                <CardTitle className="text-2xl text-emerald-700">
                  {formatTND(biQ.data.kpis.grossMarginTnd, locale)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {biQ.data.kpis.grossMarginPct}% · {tr("Livré :", "مسلم:")}{" "}
                {formatTND(biQ.data.kpis.deliveredRevenueTnd, locale)}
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
                {tr("Refus :", "الرفض:")} {biQ.data.kpis.refusalRatePct}% ·{" "}
                {biQ.data.kpis.ordersTotal} {tr("commandes", "طلب")}
                <br />
                {tr("Confirmation :", "التأكيد:")} {biQ.data.kpis.confirmationRatePct}% ·{" "}
                {tr("Délai jusqu'à expédition :", "المدة حتى الشحن:")}{" "}
                {biQ.data.kpis.avgProcessingHours === null
                  ? "—"
                  : `${biQ.data.kpis.avgProcessingHours} h`}
                {biQ.data.kpis.cartAbandonmentPct !== null && (
                  <>
                    {" · "}
                    {tr("Paniers abandonnés (estim.) :", "السلات المتروكة (تقدير):")}{" "}
                    {biQ.data.kpis.cartAbandonmentPct}%
                  </>
                )}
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

          <div className="grid gap-6 lg:grid-cols-2">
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
                        <th className="py-2 text-end">
                          {tr("Chiffre d'affaires", "رقم المعاملات")}
                        </th>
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

            <Card>
              <CardHeader>
                <CardTitle>
                  {tr("Répartition par canal de vente", "التوزيع حسب قناة البيع")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-xs text-muted-foreground">
                        <th className="py-2 text-start">{tr("Canal", "القناة")}</th>
                        <th className="py-2 text-end">{tr("Commandes", "الطلبات")}</th>
                        <th className="py-2 text-end">
                          {tr("Chiffre d'affaires", "رقم المعاملات")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {biQ.data.salesByChannel.map((ch) => (
                        <tr key={ch.channel} className="border-b last:border-0">
                          <td className="py-2.5 font-medium">
                            <Badge variant="outline" className="uppercase">
                              {ch.channel}
                            </Badge>
                          </td>
                          <td className="py-2.5 text-end">{ch.orders}</td>
                          <td className="py-2.5 text-end font-semibold">
                            {formatTND(ch.revenueTnd, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
            <CampaignAttribution days={days === "all" ? null : Number(days)} />
            <AcquisitionStats days={days === "all" ? null : Number(days)} />
            <SearchMissesCard />
          </div>
        </>
      )}
    </div>
  );
}
