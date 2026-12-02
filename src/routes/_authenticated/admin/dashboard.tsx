import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  FolderTree,
  LayoutDashboard,
  Package,
  RotateCcw,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { EmptyState, ErrorState, PageHeader } from "@/components/admin/AdminShell";
import { AdminMorningBriefing } from "@/components/admin/dashboard/AdminMorningBriefing";
import { AdminKpiCard, AdminSectionCard } from "@/components/admin/ui";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/store/OrderStatus";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatTND } from "@/lib/format";
import type { OrderStatus, PaymentStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  head: () => ({
    meta: [
      { title: "Tableau de bord — Maison Noura" },
      {
        name: "description",
        content: "Vue d'ensemble des ventes, commandes et stock de la boutique.",
      },
      { property: "og:title", content: "Tableau de bord — Maison Noura" },
      { property: "og:description", content: "Administration Maison Noura." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DashboardPage,
});

type OrderRow = {
  id: string;
  reference: string;
  customer_name: string;
  city: string;
  created_at: string;
  status: string;
  payment_status: string;
  total: number;
};

function useDashboardData() {
  return useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [products, published, categories, orders, inventory, pending, pendingReturns] =
        await Promise.all([
          supabase.from("products").select("id", { count: "exact", head: true }),
          supabase
            .from("products")
            .select("id", { count: "exact", head: true })
            .eq("status", "published"),
          supabase.from("categories").select("id", { count: "exact", head: true }),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (supabase as any)
            .from("orders")
            .select("id,reference,customer_name,city,created_at,status,payment_status,total")
            .is("archived_at", null)
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .limit(1000),
          supabase.from("inventory").select("variant_id,available,low_stock_threshold"),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (supabase as any)
            .from("orders")
            .select("id", { count: "exact", head: true })
            .is("archived_at", null)
            .eq("status", "pending"),
          supabase
            .from("returns")
            .select("id", { count: "exact", head: true })
            .eq("status", "requested"),
        ]);
      for (const r of [products, published, categories, orders, inventory, pending, pendingReturns])
        if (r.error) throw r.error;
      return {
        products: products.count ?? 0,
        published: published.count ?? 0,
        categories: categories.count ?? 0,
        pending: pending.count ?? 0,
        pendingReturns: pendingReturns.count ?? 0,
        orders: (orders.data ?? []) as OrderRow[],
        lowStock: (inventory.data ?? []).filter((i) => i.available <= i.low_stock_threshold).length,
      };
    },
  });
}

function DashboardPage() {
  const { tr, locale } = useI18n();
  const { isAdmin } = useAuth();
  const q = useDashboardData();

  const chartConfig = useMemo<ChartConfig>(
    () => ({
      placed: { label: tr("Passées", "الطلبات"), color: "var(--chart-2)" },
      delivered: { label: tr("Livrées", "المسلّمة"), color: "var(--chart-1)" },
    }),
    [tr],
  );

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  const d = q.data;
  // Refused parcels and returns on their way back are not live sales.
  const closed = ["cancelled", "returned", "refused", "return_in_progress"];
  const live = d?.orders.filter((o) => !closed.includes(o.status)) ?? [];
  const delivered = live.filter((o) => o.status === "delivered");
  const inProgress = live.filter(
    (o) =>
      o.status === "confirmed" ||
      o.status === "preparing" ||
      (o.status as string) === "ready_to_ship" ||
      o.status === "shipped" ||
      o.status === "out_for_delivery",
  );
  const deliveredSales = delivered.reduce((s, o) => s + Number(o.total), 0);
  const collected = live
    .filter((o) => o.payment_status === "paid")
    .reduce((s, o) => s + Number(o.total), 0);
  const outstanding = delivered
    .filter((o) => o.payment_status === "unpaid")
    .reduce((s, o) => s + Number(o.total), 0);

  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(Date.now() - (13 - i) * 86400_000);
    const key = day.toISOString().slice(0, 10);
    return {
      day: day.toLocaleDateString(locale === "ar" ? "ar-TN" : "fr-FR", {
        day: "2-digit",
        month: "short",
      }),
      placed: live.filter((o) => o.created_at.slice(0, 10) === key).length,
      delivered: delivered.filter((o) => o.created_at.slice(0, 10) === key).length,
    };
  });

  const actionItems = d
    ? [
        d.pending > 0 && {
          to: "/admin/orders",
          icon: Clock,
          title: tr(`${d.pending} commande(s) à confirmer`, `${d.pending} طلب بانتظار التأكيد`),
          sub: tr("Appeler et valider rapidement", "اتصل وأكّد بسرعة"),
          tone: "border-amber-200 bg-amber-50/80 text-amber-950 hover:border-amber-400",
          iconBg: "bg-amber-100 text-amber-700",
        },
        outstanding > 0 && {
          to: "/admin/finances",
          icon: Banknote,
          title: tr(
            `${formatTND(outstanding, locale)} COD à encaisser`,
            `${formatTND(outstanding, locale)} للتحصيل`,
          ),
          sub: tr("Commandes livrées non réglées", "طلبات مسلّمة غير محصّلة"),
          tone: "border-sky-200 bg-sky-50/80 text-sky-950 hover:border-sky-400",
          iconBg: "bg-sky-100 text-sky-700",
        },
        d.lowStock > 0 && {
          to: "/admin/inventory",
          icon: AlertTriangle,
          title: tr(`${d.lowStock} variante(s) en stock faible`, `${d.lowStock} منتج بمخزون منخفض`),
          sub: tr("Vérifier le réapprovisionnement", "مراجعة التموين"),
          tone: "border-orange-200 bg-orange-50/80 text-orange-950 hover:border-orange-400",
          iconBg: "bg-orange-100 text-orange-700",
        },
        d.pendingReturns > 0 && {
          to: "/admin/returns",
          icon: RotateCcw,
          title: tr(
            `${d.pendingReturns} retour(s) à traiter`,
            `${d.pendingReturns} إرجاع للمعالجة`,
          ),
          sub: tr("Demandes clients en attente", "طلبات إرجاع قيد الانتظار"),
          tone: "border-violet-200 bg-violet-50/80 text-violet-950 hover:border-violet-400",
          iconBg: "bg-violet-100 text-violet-700",
        },
      ].filter((x): x is Exclude<typeof x, false> => Boolean(x))
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={LayoutDashboard}
        title={tr("Tableau de bord", "لوحة القيادة")}
        description={tr(
          "Cockpit opérationnel des 30 derniers jours — ventes, livraisons et alertes.",
          "مركز العمليات لآخر 30 يوماً — المبيعات، التوصيل والتنبيهات.",
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/analytics">{tr("Analytics & BI", "التحليلات وBI")}</Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/admin/orders">
                <ShoppingBag className="h-4 w-4" />
                {tr("Gérer les commandes", "إدارة الطلبات")}
              </Link>
            </Button>
          </div>
        }
      />

      <AdminMorningBriefing />

      {q.isLoading || !d ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          {/* "À traiter maintenant" Priority Action Strip */}
          {actionItems.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {tr("À traiter maintenant", "مهام عاجلة الآن")}
              </p>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {actionItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.title}
                      to={item.to as never}
                      className={cn(
                        "group flex items-center gap-3 rounded-xl border p-3.5 transition-all",
                        item.tone,
                      )}
                    >
                      <span
                        className={cn(
                          "grid h-9 w-9 shrink-0 place-items-center rounded-lg",
                          item.iconBg,
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{item.title}</p>
                        <p className="truncate text-xs opacity-80">{item.sub}</p>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100 rtl:rotate-180" />
                    </Link>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-950">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <p className="font-medium">
                {tr(
                  "Tout est sous contrôle : aucune commande en attente ni alerte urgente.",
                  "كل شيء على ما يرام: لا توجد طلبات معلّقة أو تنبيهات عاجلة.",
                )}
              </p>
            </div>
          )}

          {/* Core KPI Grid */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <AdminKpiCard
              icon={ShoppingBag}
              label={tr("Commandes actives (30 j)", "الطلبات النشطة (30 يوماً)")}
              value={live.length}
              hint={`${d.pending} ${tr("en attente", "في الانتظار")} · ${inProgress.length} ${tr("en cours", "قيد التنفيذ")}`}
              tone="primary"
              to="/admin/orders"
            />
            <AdminKpiCard
              icon={Truck}
              label={tr("Ventes livrées (30 j)", "المبيعات المسلّمة (30 يوماً)")}
              value={formatTND(deliveredSales, locale)}
              hint={`${delivered.length} ${tr(delivered.length > 1 ? "commandes livrées" : "commande livrée", "طلبات مسلّمة")}`}
              tone="success"
              to="/admin/delivery"
            />
            <AdminKpiCard
              icon={Banknote}
              label={tr("Espèces encaissées", "النقد المحصّل")}
              value={formatTND(collected, locale)}
              hint={`${tr("Reste à encaisser", "متبقي للتحصيل")} : ${formatTND(outstanding, locale)}`}
              tone="info"
              to="/admin/finances"
            />
            <AdminKpiCard
              icon={AlertTriangle}
              label={tr("Alertes stock faible", "تنبيهات المخزون")}
              value={d.lowStock}
              hint={tr("variantes sous le seuil", "متغيرات تحت الحد")}
              tone={d.lowStock > 0 ? "warning" : "success"}
              to="/admin/inventory"
            />
          </div>

          {/* Chart + Catalog Summary */}
          <div className="grid gap-5 lg:grid-cols-3">
            <AdminSectionCard
              className="lg:col-span-2"
              title={tr(
                "Évolution des commandes (14 derniers jours)",
                "تطور الطلبات (آخر 14 يوماً)",
              )}
              description={tr(
                "Commandes passées vs livrées (hors annulations et retours)",
                "الطلبات المسجلة مقابل المسلّمة (بدون الملغاة والمرتجعة)",
              )}
            >
              <ChartContainer config={chartConfig} className="h-64 w-full min-w-0">
                <BarChart data={days}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    width={28}
                    fontSize={11}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  <Bar dataKey="placed" fill="var(--color-placed)" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="delivered" fill="var(--color-delivered)" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ChartContainer>
            </AdminSectionCard>

            <div className="grid gap-4">
              <AdminKpiCard
                icon={Package}
                label={tr("Catalogue produits", "المنتجات")}
                value={d.products}
                hint={`${d.published} ${tr("publiés en boutique", "منشورة في المتجر")}`}
                tone="primary"
                to="/admin/products"
              />
              <AdminKpiCard
                icon={FolderTree}
                label={tr("Catégories", "الأقسام")}
                value={d.categories}
                hint={tr("Structure & attributs", "الهيكل والخصائص")}
                tone="violet"
                to="/admin/categories"
              />
              <AdminKpiCard
                icon={RotateCcw}
                label={tr("Retours en attente", "مرتجعات قيد الانتظار")}
                value={d.pendingReturns}
                hint={tr("Demandes SAV à examiner", "طلبات خدمة ما بعد البيع")}
                tone={d.pendingReturns > 0 ? "warning" : "neutral"}
                to="/admin/returns"
              />
            </div>
          </div>

          {/* Latest Orders Table */}
          <AdminSectionCard
            icon={ShoppingBag}
            title={tr("Dernières commandes", "آخر الطلبات")}
            description={tr(
              "Cliquez sur une référence pour ouvrir le suivi détaillé",
              "اضغط على المرجع لفتح التتبع المفصل",
            )}
            noPadding
            actions={
              <Button asChild variant="outline" size="sm">
                <Link to="/admin/orders">
                  {tr("Voir toutes les commandes", "عرض كل الطلبات")}
                  <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </Link>
              </Button>
            }
          >
            {d.orders.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={ShoppingBag}
                  title={tr("Aucune commande pour l'instant", "لا توجد طلبات بعد")}
                  description={
                    d.categories === 0
                      ? tr(
                          "Commencez par créer vos catégories et leurs attributs.",
                          "ابدأ بإنشاء الأقسام وخصائصها.",
                        )
                      : tr(
                          "Les commandes apparaîtront ici dès qu'un client commandera.",
                          "ستظهر الطلبات هنا فور قيام حريف بالطلب.",
                        )
                  }
                  action={
                    isAdmin && d.categories === 0 ? (
                      <Button asChild>
                        <Link to="/admin/categories">{tr("Créer une catégorie", "إنشاء قسم")}</Link>
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b bg-muted/35 text-start text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5 text-start">{tr("Référence", "المرجع")}</th>
                      <th className="px-4 py-2.5 text-start">{tr("Client", "الحريف")}</th>
                      <th className="px-4 py-2.5 text-start">{tr("Statut", "الحالة")}</th>
                      <th className="hidden px-4 py-2.5 text-start sm:table-cell">
                        {tr("Paiement", "الدفع")}
                      </th>
                      <th className="hidden px-4 py-2.5 text-start md:table-cell">
                        {tr("Date", "التاريخ")}
                      </th>
                      <th className="px-5 py-2.5 text-end">{tr("Total", "المجموع")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {d.orders.slice(0, 8).map((o) => (
                      <tr key={o.id} className="transition-colors hover:bg-muted/25">
                        <td className="px-5 py-3">
                          <Link
                            to="/admin/orders/$orderId"
                            params={{ orderId: o.id }}
                            className="font-mono font-bold text-primary hover:underline"
                          >
                            {o.reference}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{o.customer_name}</p>
                          <p className="text-xs text-muted-foreground">{o.city}</p>
                        </td>
                        <td className="px-4 py-3">
                          <OrderStatusBadge status={o.status as OrderStatus} />
                        </td>
                        <td className="hidden px-4 py-3 sm:table-cell">
                          <PaymentStatusBadge status={o.payment_status as PaymentStatus} />
                        </td>
                        <td className="hidden px-4 py-3 text-xs text-muted-foreground tabular-nums md:table-cell">
                          {formatDate(o.created_at, locale, true)}
                        </td>
                        <td className="px-5 py-3 text-end font-semibold tabular-nums">
                          {formatTND(o.total, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminSectionCard>
        </>
      )}
    </div>
  );
}
