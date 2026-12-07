import { DailyAlerts } from "@/components/admin/DailyAlerts";
import { DashboardMargin } from "@/components/admin/DashboardMargin";
import { fetchAllRows } from "@/lib/fetch-all";
import { useStoredState } from "@/hooks/use-stored-state";
import { DashboardFollowUp } from "@/components/admin/DashboardFollowUp";
import { keepPreviousData } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DraftOrderDialog } from "@/components/admin/orders/DraftOrderDialog";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Boxes,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Phone,
  RotateCcw,
  ShoppingBag,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/admin/AdminShell";
import { AdminMorningBriefing } from "@/components/admin/dashboard/AdminMorningBriefing";
import { HomeSwitch } from "@/components/admin/dashboard/HomeSwitch";
import { SimpleDashboardView } from "@/components/admin/dashboard/SimpleDashboardView";
import { useAdminSimpleMode } from "@/hooks/use-admin-mode";
import { useSystemHealth } from "@/components/admin/system/use-system-health";
import { PANEL, TONE, TONE_DOT, type Tone } from "@/components/admin/ui";
import { OrderStatusBadge } from "@/components/store/OrderStatus";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { canAccessAdminPath } from "@/lib/admin-rbac";
import { useI18n } from "@/lib/i18n";
import { formatAge, formatDate, formatTND } from "@/lib/format";
import type { OrderStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  head: () => ({
    meta: [
      { title: "Accueil — Administration Maison Noura" },
      {
        name: "description",
        content: "Tâches du jour, chiffres et santé de la boutique.",
      },
      { property: "og:title", content: "Accueil — Administration Maison Noura" },
      { property: "og:description", content: "Administration Maison Noura." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DashboardPage,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type OrderRow = {
  id: string;
  reference: string;
  customer_name: string;
  city: string;
  created_at: string;
  status: OrderStatus;
  payment_status: string;
  total: number;
};

const liveOrders = (columns: string, opts?: { count: "exact"; head: true }) =>
  db.from("orders").select(columns, opts).is("archived_at", null);

const countStatus = (...statuses: OrderStatus[]) =>
  liveOrders("id", { count: "exact", head: true }).in("status", statuses);

function useDashboardData(days: number) {
  return useQuery({
    queryKey: ["admin", "dashboard", days],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const since = new Date(Date.now() - 2 * days * 86400_000).toISOString();
      const [orders, inventory, oldest, returns, ...counts] = await Promise.all([
        fetchAllRows<OrderRow, Error>((from, to) =>
          liveOrders("id,reference,customer_name,city,created_at,status,payment_status,total")
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        ),
        supabase.from("inventory").select("available,low_stock_threshold"),
        liveOrders("created_at").eq("status", "pending").order("created_at").limit(1),
        supabase
          .from("returns")
          .select("id", { count: "exact", head: true })
          .eq("status", "requested"),
        countStatus("pending"),
        countStatus("unreachable"),
        countStatus("confirmed", "preparing"),
        countStatus("ready_to_ship"),
        countStatus("shipped", "out_for_delivery"),
        countStatus("refused"),
        countStatus("return_in_progress"),
      ]);
      for (const r of [orders, inventory, oldest, returns, ...counts]) if (r.error) throw r.error;
      // Purchasing is optional for the role: a refused read just hides the card.
      const [po, settings] = await Promise.all([
        db
          .from("purchase_orders")
          .select("total_tnd")
          .eq("status", "DRAFT")
          .is("approved_by", null),
        db.from("store_settings").select("purchase_approval_threshold_tnd").maybeSingle(),
      ]);
      const threshold = settings.data?.purchase_approval_threshold_tnd;
      const toApprove =
        threshold == null
          ? 0
          : ((po.data ?? []) as { total_tnd: number }[]).filter(
              (p) => Number(p.total_tnd) >= Number(threshold),
            ).length;
      const n = (i: number): number => counts[i]?.count ?? 0;
      return {
        orders: (orders.data ?? []) as OrderRow[],
        lowStock: (inventory.data ?? []).filter((i) => i.available <= i.low_stock_threshold).length,
        oldestPending: (oldest.data?.[0]?.created_at as string | undefined) ?? null,
        returns: returns.count ?? 0,
        pending: n(0),
        unreachable: n(1),
        preparing: n(2),
        ready: n(3),
        shipping: n(4),
        refused: n(5),
        returning: n(6),
        toApprove,
      };
    },
  });
}

function periodStats(orders: OrderRow[], from: number, to: number) {
  const list = orders.filter((o) => {
    const t = new Date(o.created_at).getTime();
    return t >= from && t < to;
  });
  const sum = (l: OrderRow[]) => l.reduce((s, o) => s + Number(o.total), 0);
  const delivered = list.filter((o) => o.status === "delivered");
  const failed = list.filter((o) =>
    ["refused", "return_in_progress", "returned"].includes(o.status),
  ).length;
  const closed = delivered.length + failed;
  const valid = list.filter(
    (o) => !["cancelled", "refused", "return_in_progress", "returned"].includes(o.status),
  );
  return {
    count: list.length,
    basket: valid.length ? sum(valid) / valid.length : 0,
    sales: sum(delivered),
    collected: sum(delivered.filter((o) => o.payment_status === "paid")),
    outstanding: sum(delivered.filter((o) => o.payment_status === "unpaid")),
    delivered: delivered.length,
    rate: closed ? Math.round((delivered.length / closed) * 100) : null,
  };
}

type Task = {
  count: number;
  label: string;
  sub: string;
  priority: string;
  tone: Tone;
  icon: LucideIcon;
  cta: string;
  to: string;
};

function DashboardPage() {
  const { tr, locale } = useI18n();
  const [draftOpen, setDraftOpen] = useState(false);
  const auth = useAuth();
  const { simpleMode } = useAdminSimpleMode();
  const [days, setDays] = useStoredState<"7" | "30" | "90">("dashboard.days", "30");
  const period = Number(days);
  const q = useDashboardData(period);
  const showSystem = canAccessAdminPath("/admin/system", auth);
  const health = useSystemHealth(showSystem);

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  const d = q.data;
  const name =
    (auth.user?.user_metadata?.["full_name"] as string | undefined)?.split(" ")[0] ||
    auth.user?.email?.split("@")[0] ||
    "";

  const now = Date.now();
  const cur = periodStats(d?.orders ?? [], now - period * 86400_000, now + 60_000);
  const prev = periodStats(d?.orders ?? [], now - 2 * period * 86400_000, now - period * 86400_000);

  const allTasks: Task[] = d
    ? [
        {
          count: d.pending,
          label: tr("à confirmer", "للتأكيد"),
          sub: d.oldestPending
            ? tr(
                `La plus ancienne attend depuis ${formatAge(d.oldestPending, "fr")}.`,
                `أقدم طلبية تنتظر منذ ${formatAge(d.oldestPending, "ar")}.`,
              )
            : "",
          priority: tr("Urgent", "عاجل"),
          tone: "err",
          icon: ShoppingBag,
          cta: tr("Ouvrir la file", "فتح القائمة"),
          to: "/admin/queue",
        },
        {
          count: d.unreachable,
          label: tr("injoignables", "غير متاحين"),
          sub: tr("Clients à rappeler avant annulation.", "حرفاء يجب معاودة الاتصال بهم."),
          priority: tr("Aujourd'hui", "اليوم"),
          tone: "warn",
          icon: Phone,
          cta: tr("Rappeler", "معاودة الاتصال"),
          to: "/admin/queue",
        },
        {
          count: d.lowStock,
          label: tr("stocks bas", "مخزون منخفض"),
          sub: tr("Variantes sous leur seuil d'alerte.", "متغيرات تحت حد التنبيه."),
          priority: tr("Cette semaine", "هذا الأسبوع"),
          tone: "warn",
          icon: Boxes,
          cta: tr("Préparer un réappro", "تحضير التموين"),
          to: "/admin/inventory",
        },
        {
          count: d.toApprove,
          label: tr("achats à valider", "مشتريات للمصادقة"),
          sub: tr("Bons en attente d'une 2e personne.", "أوامر شراء تنتظر شخصاً ثانياً."),
          priority: tr("Validation", "مصادقة"),
          tone: "info",
          icon: ClipboardList,
          cta: tr("Valider", "مصادقة"),
          to: "/admin/purchases",
        },
        {
          count: d.returns,
          label: tr("retours à traiter", "مرتجعات للمعالجة"),
          sub: tr("Demandes clients en attente.", "طلبات حرفاء قيد الانتظار."),
          priority: tr("Cette semaine", "هذا الأسبوع"),
          tone: "info",
          icon: RotateCcw,
          cta: tr("Examiner", "فحص"),
          to: "/admin/returns",
        },
      ]
    : [];
  const tasks = allTasks.filter((t) => t.count > 0 && canAccessAdminPath(t.to, auth));
  const taskTotal = tasks.reduce((s, t) => s + t.count, 0);

  const salesDelta = prev.sales ? Math.round(((cur.sales - prev.sales) / prev.sales) * 100) : null;
  const rateDelta = cur.rate != null && prev.rate != null ? cur.rate - prev.rate : null;
  const signed = (v: number) => (v > 0 ? `+${v}` : String(v));
  const trend = (v: number | null): Tone => (v == null ? "neutral" : v < 0 ? "err" : "ok");

  const kpis: { label: string; value: string; delta: string; tone: Tone; hint: string }[] = [
    {
      label: tr("Ventes livrées", "المبيعات المسلّمة"),
      value: formatTND(cur.sales, locale),
      delta: salesDelta == null ? "—" : `${signed(salesDelta)} %`,
      tone: trend(salesDelta),
      hint: tr(`vs ${period} j précédents`, "مقارنة بالفترة السابقة"),
    },
    {
      label: tr("Espèces encaissées", "النقد المحصّل"),
      value: formatTND(cur.collected, locale),
      delta: cur.sales ? `${Math.round((cur.collected / cur.sales) * 100)} %` : "—",
      tone: "neutral",
      hint: tr("du montant livré", "من المبلغ المسلّم"),
    },
    {
      label: tr("Reste à encaisser", "متبقي للتحصيل"),
      value: formatTND(cur.outstanding, locale),
      delta: String(cur.delivered),
      tone: cur.outstanding > 0 ? "warn" : "ok",
      hint: tr("commandes livrées", "طلبية مسلّمة"),
    },
    {
      label: tr("Taux de livraison", "نسبة التسليم"),
      value: cur.rate == null ? "—" : `${cur.rate} %`,
      delta: rateDelta == null ? "—" : `${signed(rateDelta)} pts`,
      tone: trend(rateDelta),
      hint: tr(`vs ${period} j précédents`, "مقارنة بالفترة السابقة"),
    },
  ];

  kpis.push(
    {
      label: tr("Commandes", "الطلبات"),
      value: String(cur.count),
      delta: signed(cur.count - prev.count),
      tone: trend(cur.count - prev.count),
      hint: tr(`vs ${period} j précédents`, "مقارنة بالفترة السابقة"),
    },
    {
      label: tr("Panier moyen", "متوسط السلة"),
      value: formatTND(cur.basket, locale),
      delta: prev.basket ? `${signed(Math.round((cur.basket / prev.basket - 1) * 100))} %` : "—",
      tone: prev.basket ? trend(cur.basket - prev.basket) : "neutral",
      hint: tr("commandes valides", "طلبيات صالحة"),
    },
  );

  const flow = d
    ? [
        { view: "pending", count: d.pending, label: tr("Nouvelles", "جديدة") },
        { view: "confirmed", count: d.preparing, label: tr("Confirmées", "مؤكدة") },
        { view: "ready_to_ship", count: d.ready, label: tr("Prêtes à expédier", "جاهزة للشحن") },
        { view: "__in_transit__", count: d.shipping, label: tr("En livraison", "قيد التوصيل") },
        {
          view: "delivered",
          count: cur.delivered,
          label: tr(`Livrées (${period} j)`, `مسلّمة (${period} يوماً)`),
        },
      ]
    : [];
  const flowMax = Math.max(1, ...flow.map((f) => f.count));
  const exceptions: { count: number; label: string; tone: Tone; view: string }[] = d
    ? [
        {
          count: d.unreachable,
          label: tr("injoignables", "غير متاحين"),
          tone: "warn",
          view: "unreachable",
        },
        { count: d.refused, label: tr("refusées", "مرفوضة"), tone: "err", view: "refused" },
        {
          count: d.returning,
          label: tr("retours en cours", "إرجاع جارٍ"),
          tone: "info",
          view: "return_in_progress",
        },
      ]
    : [];

  const h = health.data;
  const mfaOn = h?.mfa?.filter((m) => m.enrolled).length ?? 0;
  const failed = h?.failedAutomations?.length;
  const healthRows: { label: string; value: string; tone: Tone }[] = h
    ? [
        {
          label: tr("Dernière sauvegarde", "آخر نسخة احتياطية"),
          value: h.backup
            ? `${h.backup.status === "success" ? "OK" : tr("Échec", "فشل")} · ${formatDate(h.backup.created_at, locale)}`
            : "—",
          tone: !h.backup ? "neutral" : h.backup.status === "success" ? "ok" : "err",
        },
        {
          label: tr("Double authentification", "المصادقة الثنائية"),
          value: h.mfa ? `${mfaOn} / ${h.mfa.length}` : "—",
          tone: !h.mfa ? "neutral" : mfaOn === h.mfa.length ? "ok" : "warn",
        },
        {
          label: tr("Automatisations (48 h)", "الأتمتة (48 ساعة)"),
          value: failed == null ? "—" : failed ? tr(`${failed} en échec`, `${failed} فشل`) : "OK",
          tone: failed == null ? "neutral" : failed ? "err" : "ok",
        },
        {
          label: tr("Clé IA", "مفتاح الذكاء"),
          value:
            h.aiConfigured == null
              ? "—"
              : h.aiConfigured
                ? tr("Active", "مفعّل")
                : tr("Absente", "غير موجود"),
          tone: h.aiConfigured == null ? "neutral" : h.aiConfigured ? "ok" : "warn",
        },
      ]
    : [];

  if (simpleMode && d) {
    return (
      <>
        <DraftOrderDialog open={draftOpen} onOpenChange={setDraftOpen} />
        <SimpleDashboardView
          firstName={name}
          period={period}
          counts={{
            queue: d.pending + d.unreachable,
            pending: d.pending,
            lowStock: d.lowStock,
            returns: d.returns,
          }}
          stats={{
            orderCount: cur.count,
            sales: cur.sales,
            collected: cur.collected,
            deliveryRate: cur.rate,
          }}
          tasks={tasks.map((t) => ({
            count: t.count,
            label: t.label,
            sub: t.sub,
            cta: t.cta,
            to: t.to,
            urgent: t.tone === "err",
          }))}
          recentOrders={d.orders.slice(0, 6)}
          onNewOrder={() => setDraftOpen(true)}
        />
      </>
    );
  }

  return (
    <div className="space-y-7">
      <div className="hidden flex-wrap items-end justify-between gap-4 sm:flex">
        <div className="space-y-1.5">
          <p className="hidden text-[13px] font-semibold text-muted-foreground sm:block">
            {new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-FR", {
              dateStyle: "full",
            }).format(new Date())}
          </p>
          <h1 className="hidden text-3xl font-extrabold leading-tight tracking-tight sm:block">
            {tr(`Bonjour ${name}`, `مرحباً ${name}`)}
          </h1>
          <p className="hidden text-[15px] text-muted-foreground sm:block">
            {!d
              ? "…"
              : taskTotal
                ? tr(
                    `${taskTotal} tâches vous attendent. Le reste tourne normalement.`,
                    `${taskTotal} مهمة في انتظارك. الباقي يسير بشكل عادي.`,
                  )
                : tr("Aucune tâche urgente. Tout tourne normalement.", "لا توجد مهام عاجلة.")}
          </p>
        </div>
        <div className="hidden flex-wrap items-center gap-2.5 sm:flex">
          {canAccessAdminPath("/admin/queue", auth) && <HomeSwitch current="owner" />}
          {auth.can("orders.manage") && (
            <Button className="h-11 font-bold" onClick={() => setDraftOpen(true)}>
              <Plus className="h-4 w-4" />
              {tr("Nouvelle commande", "طلبية جديدة")}
            </Button>
          )}
        </div>
        <DraftOrderDialog open={draftOpen} onOpenChange={setDraftOpen} />
      </div>

      {!d ? (
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          <section aria-labelledby="todo-title" className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="todo-title" className="text-[17px] font-bold">
                {tr("À traiter maintenant", "للمعالجة الآن")}
              </h2>
              <span className="text-[13px] text-muted-foreground">
                {tr("Trié par urgence", "مرتبة حسب الأولوية")}
              </span>
            </div>
            {tasks.length === 0 ? (
              <p className={cn(PANEL, "flex items-center gap-3 p-4 text-sm font-medium")}>
                <CheckCircle2 className="h-5 w-5 text-success" />
                {tr("Aucune tâche en attente.", "لا توجد مهام معلّقة.")}
              </p>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                {tasks.map((t, i) => (
                  <article
                    key={t.label}
                    className={cn(
                      PANEL,
                      "relative flex items-center gap-3 p-4 sm:flex-col sm:items-stretch",
                    )}
                  >
                    <div className="hidden items-center justify-between sm:flex">
                      <span
                        className={cn("grid h-10 w-10 place-items-center rounded-lg", TONE[t.tone])}
                      >
                        <t.icon className="h-5 w-5" />
                      </span>
                      <span
                        className={cn("rounded-full px-2.5 py-1 text-xs font-bold", TONE[t.tone])}
                      >
                        {t.priority}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-base font-bold">
                        <span className="me-1.5 text-3xl font-extrabold tabular-nums">
                          {t.count}
                        </span>
                        {t.label}
                      </p>
                      <p className="text-[13px] leading-snug text-muted-foreground">{t.sub}</p>
                    </div>
                    <Link
                      to={t.to}
                      className={cn(
                        "flex items-center justify-center gap-1.5 text-sm font-bold after:absolute after:inset-0 sm:mt-auto sm:h-11 sm:rounded-lg sm:border sm:border-primary sm:after:hidden",
                        i === 0
                          ? "sm:bg-primary sm:text-primary-foreground"
                          : "sm:bg-card sm:hover:bg-muted",
                      )}
                    >
                      <span className="sr-only sm:not-sr-only">{t.cta}</span>
                      <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                    </Link>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="kpi-title" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="kpi-title" className="text-[17px] font-bold">
                {tr(`Chiffres des ${period} derniers jours`, `أرقام آخر ${period} يوماً`)}
              </h2>
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                aria-label={tr("Période", "الفترة")}
                value={days}
                onChange={(e) => setDays(e.target.value as "7" | "30" | "90")}
              >
                <option value="7">{tr("7 jours", "7 أيام")}</option>
                <option value="30">{tr("30 jours", "30 يوماً")}</option>
                <option value="90">{tr("90 jours", "90 يوماً")}</option>
              </select>
              {canAccessAdminPath("/admin/analytics", auth) && (
                <Link to="/admin/analytics" className="text-[13px] font-semibold hover:underline">
                  {tr("Analytics détaillés", "التحليلات المفصلة")}
                </Link>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-3">
              {kpis.map((k) => (
                <div key={k.label} className={cn(PANEL, "space-y-2 p-4")}>
                  <p className="text-[13px] font-semibold text-muted-foreground">{k.label}</p>
                  <p className="text-2xl font-extrabold tracking-tight tabular-nums">{k.value}</p>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className={cn("rounded-full px-2 py-0.5 font-bold", TONE[k.tone])}>
                      {k.delta}
                    </span>
                    {k.hint}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <DashboardMargin days={period} />

          <DashboardFollowUp />
          <DailyAlerts />

          <div className="flex flex-wrap items-start gap-5">
            <div className="min-w-0 flex-[2_1_560px] space-y-5">
              <section aria-labelledby="flow-title" className={cn(PANEL, "space-y-4 p-5")}>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 id="flow-title" className="text-[17px] font-bold">
                    {tr("Où en sont les commandes", "وضعية الطلبات")}
                  </h2>
                  <Link to="/admin/orders" className="text-[13px] font-semibold hover:underline">
                    {tr("Toutes les commandes", "كل الطلبات")}
                  </Link>
                </div>
                <ol className="grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-2.5">
                  {flow.map((f) => (
                    <li key={f.label}>
                      <Link
                        to="/admin/orders"
                        search={{ view: f.view }}
                        className="flex h-full flex-col gap-1.5 rounded-lg bg-background p-3 hover:bg-muted"
                      >
                        <span className="text-2xl font-extrabold tabular-nums">{f.count}</span>
                        <span className="text-[13px] font-semibold text-muted-foreground">
                          {f.label}
                        </span>
                        <span className="mt-auto h-1 overflow-hidden rounded bg-border">
                          <span
                            className="block h-1 bg-primary"
                            style={{ width: `${(f.count / flowMax) * 100}%` }}
                          />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="me-1 text-[13px] font-semibold text-muted-foreground">
                    {tr("Exceptions", "استثناءات")}
                  </span>
                  {exceptions.map((e) => (
                    <Link
                      key={e.label}
                      to="/admin/orders"
                      search={{ view: e.view }}
                      className={cn(
                        "flex h-8 items-center rounded-full px-3 text-[13px] font-bold",
                        TONE[e.tone],
                      )}
                    >
                      {e.count} {e.label}
                    </Link>
                  ))}
                </div>
              </section>

              <section aria-labelledby="last-title" className={cn(PANEL, "overflow-hidden")}>
                <div className="flex items-baseline justify-between gap-3 px-5 pb-3 pt-4">
                  <h2 id="last-title" className="text-[17px] font-bold">
                    {tr("Dernières commandes", "آخر الطلبات")}
                  </h2>
                  <Link to="/admin/orders" className="text-[13px] font-semibold hover:underline">
                    {tr("Voir la liste", "عرض القائمة")}
                  </Link>
                </div>
                {d.orders.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      icon={ShoppingBag}
                      title={tr("Aucune commande pour l'instant", "لا توجد طلبات بعد")}
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-sm">
                      <thead className="border-b text-xs text-muted-foreground">
                        <tr>
                          {[
                            tr("N°", "الرقم"),
                            tr("Client", "الحريف"),
                            tr("Ville", "المدينة"),
                            tr("Montant", "المبلغ"),
                            tr("Statut", "الحالة"),
                            tr("Il y a", "منذ"),
                          ].map((label) => (
                            <th
                              key={label}
                              className={cn(
                                "px-3 py-2.5 text-start font-semibold first:ps-5",
                                (label === tr("Montant", "المبلغ") ||
                                  label === tr("Il y a", "منذ")) &&
                                  "text-end",
                              )}
                            >
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {d.orders.slice(0, 6).map((o) => (
                          <tr key={o.id} className="hover:bg-muted/40">
                            <td className="px-3 py-3 ps-5 font-bold">
                              <Link
                                to="/admin/orders/$orderId"
                                params={{ orderId: o.id }}
                                className="hover:underline"
                              >
                                {o.reference}
                              </Link>
                            </td>
                            <td className="px-3 py-3">{o.customer_name}</td>
                            <td className="px-3 py-3 text-muted-foreground">{o.city}</td>
                            <td className="px-3 py-3 text-end font-semibold tabular-nums">
                              {formatTND(o.total, locale)}
                            </td>
                            <td className="px-3 py-3">
                              <OrderStatusBadge status={o.status} />
                            </td>
                            <td className="px-3 py-3 pe-5 text-end text-muted-foreground">
                              {formatAge(o.created_at, locale)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>

            <div className="min-w-0 flex-[1_1_320px] space-y-5">
              <AdminMorningBriefing />
              {showSystem && (
                <section aria-labelledby="health-title" className={cn(PANEL, "p-5")}>
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <h2 id="health-title" className="text-[17px] font-bold">
                      {tr("Santé du système", "صحة النظام")}
                    </h2>
                    {h?.score != null && (
                      <span className="text-[13px] font-bold">Score {h.score} / 100</span>
                    )}
                  </div>
                  {healthRows.map((r) => (
                    <div key={r.label} className="flex items-center gap-2.5 border-b py-2.5">
                      <span
                        aria-hidden="true"
                        className={cn("h-2.5 w-2.5 shrink-0 rounded-full", TONE_DOT[r.tone])}
                      />
                      <span className="flex-1 text-sm">{r.label}</span>
                      <span className="text-[13px] font-semibold">{r.value}</span>
                    </div>
                  ))}
                  <Link
                    to="/admin/system"
                    className="mt-3 flex h-11 items-center justify-center rounded-lg border border-input text-sm font-bold hover:bg-muted"
                  >
                    {tr("Ouvrir l'espace Système", "فتح فضاء النظام")}
                  </Link>
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
