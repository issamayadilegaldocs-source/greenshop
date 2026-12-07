import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  LayoutTemplate,
  Package,
  PackagePlus,
  Phone,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Tag,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { OrderStatusBadge } from "@/components/store/OrderStatus";
import { useAuth } from "@/hooks/use-auth";
import { useAdminSimpleMode } from "@/hooks/use-admin-mode";
import { canAccessAdminPath } from "@/lib/admin-rbac";
import { formatDate, formatTND } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { OrderStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";

type SimpleOrderRow = {
  id: string;
  reference: string;
  customer_name: string;
  city: string;
  created_at: string;
  status: OrderStatus;
  total: number;
};

type SimpleTask = {
  count: number;
  label: string;
  sub: string;
  cta: string;
  to: string;
  urgent?: boolean;
};

export function SimpleDashboardView({
  firstName,
  period,
  counts,
  stats,
  tasks,
  recentOrders,
  onNewOrder,
}: {
  firstName: string;
  period: number;
  counts: {
    queue: number;
    pending: number;
    lowStock: number;
    returns: number;
  };
  stats: {
    orderCount: number;
    sales: number;
    collected: number;
    deliveryRate: number | null;
  };
  tasks: SimpleTask[];
  recentOrders: SimpleOrderRow[];
  onNewOrder: () => void;
}) {
  const { tr, locale } = useI18n();
  const auth = useAuth();
  const { setSimpleMode } = useAdminSimpleMode();
  const canCreateOrder = auth.isAdmin || auth.can("orders.manage");
  const canManageProducts = auth.isAdmin || auth.can("products.manage");

  const quickActions = [
    {
      to: "/admin/queue",
      icon: Phone,
      title: tr("Confirmer les commandes", "تأكيد الطلبيات"),
      desc: tr("Appeler les nouveaux clients", "اتصل بالحرفاء الجدد"),
      badge: counts.queue,
      urgent: counts.queue > 0,
      color: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    },
    {
      to: "/admin/orders",
      icon: ShoppingBag,
      title: tr("Gérer les commandes", "إدارة الطلبات"),
      desc: tr("Préparer, expédier, imprimer", "تحضير وشحن وطباعة"),
      badge: counts.pending,
      urgent: false,
      color: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    },
    {
      to: "/admin/homepage",
      icon: LayoutTemplate,
      title: tr("Modifier le site", "تعديل الموقع"),
      desc: tr("Photos, bannières, glisser-déposer", "صور ولافتات بالسحب والإفلات"),
      badge: 0,
      urgent: false,
      color: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    },
    {
      to: "/admin/products",
      icon: Package,
      title: tr("Gérer les produits", "إدارة المنتجات"),
      desc: tr("Prix, photos, nouveaux articles", "الأسعار والصور والمنتجات"),
      badge: 0,
      urgent: false,
      color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
    {
      to: "/admin/inventory",
      icon: Boxes,
      title: tr("Vérifier le stock", "مراقبة المخزون"),
      desc: tr("Articles presque en rupture", "المنتجات القريبة من النفاد"),
      badge: counts.lowStock,
      urgent: counts.lowStock > 0,
      color: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
    {
      to: "/admin/promos",
      icon: Tag,
      title: tr("Promos & Soldes", "العروض والتخفيضات"),
      desc: tr("Codes promo et remises", "أكواد الخصم والتخفيضات"),
      badge: 0,
      urgent: false,
      color: "bg-pink-500/10 text-pink-600 dark:text-pink-400",
    },
  ].filter((a) => canAccessAdminPath(a.to, auth));

  const todayStr = new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <div className="space-y-7">
      {/* 1. Friendly Hero Greeting + 2 Big Primary Actions */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5 shadow-card md:p-6">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
            <Sparkles className="h-3 w-3" />
            {tr("Mode Simple activé", "الوضع المبسّط مفعّل")}
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            {tr(`Bonjour ${firstName || ""}`, `مرحباً ${firstName || ""}`)}
          </h1>
          <p className="text-sm capitalize text-muted-foreground">{todayStr}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canCreateOrder && (
            <Button size="lg" className="h-11 gap-2 rounded-xl font-bold shadow-xs" onClick={onNewOrder}>
              <Plus className="h-4 w-4" />
              {tr("Nouvelle commande", "طلبية جديدة")}
            </Button>
          )}
          {canManageProducts && (
            <Button
              size="lg"
              variant="outline"
              asChild
              className="h-11 gap-2 rounded-xl font-bold"
            >
              <Link to="/admin/products/$productId" params={{ productId: "new" }}>
                <PackagePlus className="h-4 w-4" />
                {tr("Ajouter un produit", "إضافة منتج")}
              </Link>
            </Button>
          )}
        </div>
      </section>

      {/* 2. Giant Visual Action Tiles ("Que voulez-vous faire ?") */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-foreground">
          {tr("Que voulez-vous faire ?", "ماذا تريد أن تفعل الآن؟")}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickActions.map((act) => {
            const Icon = act.icon;
            return (
              <Link
                key={act.to}
                to={act.to as string}
                className="group relative flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-card transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
              >
                <span
                  className={cn(
                    "grid h-12 w-12 shrink-0 place-items-center rounded-2xl transition group-hover:scale-105",
                    act.color,
                  )}
                >
                  <Icon className="h-6 w-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold text-foreground">{act.title}</p>
                    {act.badge > 0 && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums",
                          act.urgent
                            ? "bg-destructive text-destructive-foreground"
                            : "bg-muted text-foreground",
                        )}
                      >
                        {act.badge}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{act.desc}</p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary rtl:rotate-180" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Clear Checklist ("À faire maintenant") */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-foreground">
          {tr("À faire maintenant", "المهام المطلوبة الآن")}
        </h2>
        {tasks.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
            <div>
              <p className="text-sm font-bold">
                {tr("Tout est à jour !", "كل شيء محدث ولا توجد مهام عاجلة!")}
              </p>
              <p className="text-xs opacity-80">
                {tr(
                  "Aucune commande en attente ni alerte urgente pour le moment.",
                  "لا توجد طلبيات معلقة أو تنبيهات عاجلة حالياً.",
                )}
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {tasks.map((t, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-4 rounded-2xl border bg-card p-4 shadow-card"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-foreground">
                    <span className="me-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-destructive/15 px-1.5 text-xs font-extrabold text-destructive">
                      {t.count}
                    </span>
                    {t.label}
                  </p>
                  {t.sub && <p className="mt-1 text-xs text-muted-foreground">{t.sub}</p>}
                </div>
                <Button size="sm" asChild className="shrink-0 rounded-xl font-semibold">
                  <Link to={t.to as string}>{t.cta}</Link>
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. 4 Simple Visual Numbers (Zero Jargon) */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-foreground">
          {tr(`Résultats des ${period} derniers jours`, `نتائج آخر ${period} يوماً`)}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>{tr("Commandes reçues", "الطلبات المستلمة")}</span>
              <ShoppingBag className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground">
              {stats.orderCount}
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>{tr("Ventes livrées", "المبيعات المسلّمة")}</span>
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground">
              {formatTND(stats.sales, locale)}
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>{tr("Argent encaissé", "المبالغ المحصّلة")}</span>
              <Wallet className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground">
              {formatTND(stats.collected, locale)}
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-4 shadow-card">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>{tr("Livraisons réussies", "نسبة التسليم")}</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-foreground">
              {stats.deliveryRate == null ? "—" : `${stats.deliveryRate}%`}
            </p>
            {stats.deliveryRate != null && (
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    stats.deliveryRate >= 75
                      ? "bg-emerald-500"
                      : stats.deliveryRate >= 50
                        ? "bg-amber-500"
                        : "bg-rose-500",
                  )}
                  style={{ width: `${Math.min(100, stats.deliveryRate)}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5. Recent Orders Visual List */}
      {recentOrders.length > 0 && canAccessAdminPath("/admin/orders", auth) && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-foreground">
              {tr("Dernières commandes", "أحدث الطلبيات")}
            </h2>
            <Link
              to="/admin/orders"
              className="text-xs font-semibold text-primary hover:underline"
            >
              {tr("Voir toutes les commandes →", "عرض كل الطلبيات ←")}
            </Link>
          </div>
          <div className="divide-y rounded-2xl border bg-card shadow-card">
            {recentOrders.slice(0, 6).map((o) => (
              <Link
                key={o.id}
                to="/admin/orders/$orderId"
                params={{ orderId: o.id }}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-muted/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-foreground">
                    {o.customer_name}{" "}
                    <span className="font-mono text-xs font-normal text-muted-foreground">
                      #{o.reference}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {o.city} · {formatDate(o.created_at, locale)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <OrderStatusBadge status={o.status} />
                  <span className="text-sm font-extrabold tabular-nums text-foreground">
                    {formatTND(o.total, locale)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 6. Subtle link to switch to Complete / Expert Mode */}
      <div className="flex justify-center pt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setSimpleMode(false)}
          className="gap-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {tr(
            "Passer en Mode Complet (marges, graphiques avancés, santé système)",
            "التبديل إلى الوضع الكامل (الهوامش، الإحصائيات المتقدمة، النظام)",
          )}
        </Button>
      </div>
    </div>
  );
}
