import { Link, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Brain,
  Building2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  Factory,
  FolderTree,
  Instagram,
  LayoutDashboard,
  Headset,
  Loader2,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  Moon,
  Package,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Ship,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  Tag,
  Target,
  Truck,
  Users,
  Wallet,
  Workflow,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Logo } from "@/components/store/Logo";
import { LanguageToggle } from "@/components/store/LanguageToggle";
import { useSignOut } from "@/components/store/AccountMenu";
import { DraftOrderDialog } from "@/components/admin/orders/DraftOrderDialog";
import { AdminCommandPalette, type CommandNavEntry } from "@/components/admin/ui";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { canAccessAdminPath } from "@/lib/admin-rbac";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type AdminPath =
  | "/admin/dashboard"
  | "/admin/audit-total"
  | "/admin/analytics"
  | "/admin/ai-center"
  | "/admin/automations"
  | "/admin/categories"
  | "/admin/products"
  | "/admin/inventory"
  | "/admin/warehouses"
  | "/admin/pos"
  | "/admin/suppliers"
  | "/admin/purchases"
  | "/admin/imports"
  | "/admin/ai-writer"
  | "/admin/social-studio"
  | "/admin/marketing"
  | "/admin/promos"
  | "/admin/blog"
  | "/admin/influencers"
  | "/admin/settings"
  | "/admin/orders"
  | "/admin/delivery"
  | "/admin/customers"
  | "/admin/support"
  | "/admin/returns"
  | "/admin/reviews"
  | "/admin/finances"
  | "/admin/notifications";

type BadgeKey = "pendingOrders" | "pendingReturns" | "lowStock" | "pendingReviews";

type NavItem = {
  to: AdminPath;
  icon: typeof LayoutDashboard;
  fr: string;
  ar: string;
  badgeKey?: BadgeKey;
};

type NavSection = {
  id: string;
  group: [string, string];
  defaultOpen?: boolean;
  items: NavItem[];
};

const NAV: NavSection[] = [
  {
    id: "ops",
    group: ["Opérations du jour", "العمليات اليومية"],
    defaultOpen: true,
    items: [
      { to: "/admin/dashboard", icon: LayoutDashboard, fr: "Tableau de bord", ar: "لوحة القيادة" },
      {
        to: "/admin/orders",
        icon: ShoppingBag,
        fr: "Commandes",
        ar: "الطلبات",
        badgeKey: "pendingOrders",
      },
      { to: "/admin/delivery", icon: Truck, fr: "Livraison & COD", ar: "التوصيل والتحصيل" },
      {
        to: "/admin/returns",
        icon: RotateCcw,
        fr: "Retours",
        ar: "الإرجاع",
        badgeKey: "pendingReturns",
      },
      { to: "/admin/pos", icon: Store, fr: "Caisse Magasin (POS)", ar: "نقطة البيع POS" },
    ],
  },
  {
    id: "catalog",
    group: ["Catalogue & Stock", "الكتالوج والمخزون"],
    defaultOpen: true,
    items: [
      { to: "/admin/products", icon: Package, fr: "Produits", ar: "المنتجات" },
      {
        to: "/admin/categories",
        icon: FolderTree,
        fr: "Catégories & attributs",
        ar: "الأقسام والخصائص",
      },
      {
        to: "/admin/inventory",
        icon: Boxes,
        fr: "Stock",
        ar: "المخزون",
        badgeKey: "lowStock",
      },
      {
        to: "/admin/warehouses",
        icon: Building2,
        fr: "Entrepôts & Retrait",
        ar: "المستودعات والسحب",
      },
    ],
  },
  {
    id: "crm",
    group: ["Clients & Relation", "الحرفاء والعلاقات"],
    defaultOpen: false,
    items: [
      { to: "/admin/customers", icon: Users, fr: "Clients & CRM", ar: "الحرفاء وCRM" },
      { to: "/admin/support", icon: Headset, fr: "Service client", ar: "خدمة الحرفاء" },
      {
        to: "/admin/reviews",
        icon: MessageSquareText,
        fr: "Avis clients",
        ar: "تقييمات الحرفاء",
        badgeKey: "pendingReviews",
      },
      { to: "/admin/notifications", icon: Bell, fr: "Notifications", ar: "الإشعارات" },
    ],
  },
  {
    id: "marketing",
    group: ["Marketing & Contenu", "التسويق والمحتوى"],
    defaultOpen: false,
    items: [
      {
        to: "/admin/promos",
        icon: Tag,
        fr: "Promos, Flash & Fidélité",
        ar: "العروض والولاء والدفع",
      },
      { to: "/admin/marketing", icon: Target, fr: "Marketing & Meta", ar: "التسويق وMeta" },
      {
        to: "/admin/influencers",
        icon: Instagram,
        fr: "Influenceurs & Affiliation",
        ar: "المؤثرون والعمولات",
      },
      { to: "/admin/blog", icon: BookOpen, fr: "Blog SEO & CMS", ar: "المدونة وCMS" },
      { to: "/admin/ai-writer", icon: Sparkles, fr: "Rédaction IA", ar: "التحرير بالذكاء" },
      {
        to: "/admin/social-studio",
        icon: Megaphone,
        fr: "Studio Social & Vidéo",
        ar: "استوديو الإعلانات",
      },
    ],
  },
  {
    id: "erp",
    group: ["Finances & ERP", "المالية والتزويد"],
    defaultOpen: false,
    items: [
      { to: "/admin/finances", icon: Wallet, fr: "Finances & P&L", ar: "المالية والأرباح" },
      { to: "/admin/analytics", icon: BarChart3, fr: "Analytics & BI", ar: "التحليلات وBI" },
      {
        to: "/admin/suppliers",
        icon: Factory,
        fr: "Fournisseurs & Paiements",
        ar: "الموردون والمدفوعات",
      },
      {
        to: "/admin/purchases",
        icon: ClipboardList,
        fr: "Achats (PO) & Réappro",
        ar: "أوامر الشراء والتموين",
      },
      {
        to: "/admin/imports",
        icon: Ship,
        fr: "Imports & Landed Cost",
        ar: "الشحنات وتكلفة الهبوط",
      },
    ],
  },
  {
    id: "system",
    group: ["IA & Système", "الذكاء والنظام"],
    defaultOpen: false,
    items: [
      {
        to: "/admin/ai-center",
        icon: Brain,
        fr: "Centre IA & Approbations",
        ar: "مركز الذكاء والموافقات",
      },
      { to: "/admin/automations", icon: Workflow, fr: "Automatisations", ar: "الأتمتة الآلية" },
      { to: "/admin/audit-total", icon: ShieldAlert, fr: "Audit Total", ar: "التدقيق الشامل" },
      {
        to: "/admin/settings",
        icon: Settings,
        fr: "Paramètres & Sécurité",
        ar: "الإعدادات والأمان",
      },
    ],
  },
];

function useAdminNavBadges(enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "nav-badges"],
    enabled,
    staleTime: 45_000,
    refetchInterval: 90_000,
    queryFn: async (): Promise<Record<BadgeKey, number>> => {
      const [pendingOrders, pendingReturns, invRes, pendingReviews] = await Promise.all([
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
        supabase.from("inventory").select("available,low_stock_threshold"),
        supabase
          .from("reviews")
          .select("id", { count: "exact", head: true })
          .eq("status", "hidden"),
      ]);
      const lowStock = (invRes.data ?? []).filter(
        (i) => i.available <= i.low_stock_threshold,
      ).length;
      return {
        pendingOrders: pendingOrders.count ?? 0,
        pendingReturns: pendingReturns.count ?? 0,
        lowStock,
        pendingReviews: pendingReviews.count ?? 0,
      };
    },
  });
}

function SidebarNav({
  onNavigate,
  badges,
}: {
  onNavigate?: (() => void) | undefined;
  badges?: Record<BadgeKey, number> | undefined;
}) {
  const { tr } = useI18n();
  const auth = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const visibleSections = useMemo(
    () =>
      NAV.map((section) => ({
        ...section,
        items: section.items.filter((item) => canAccessAdminPath(item.to, auth)),
      })).filter((section) => section.items.length > 0),
    [auth],
  );

  const activeSectionId = useMemo(
    () => visibleSections.find((s) => s.items.some((i) => pathname.startsWith(i.to)))?.id ?? "ops",
    [visibleSections, pathname],
  );

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const s of NAV) {
      initial[s.id] = Boolean(s.defaultOpen);
    }
    return initial;
  });

  useEffect(() => {
    setOpenGroups((prev) => (prev[activeSectionId] ? prev : { ...prev, [activeSectionId]: true }));
  }, [activeSectionId]);

  const toggleGroup = (id: string) => setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <nav className="admin-sidebar-scroll flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
      {visibleSections.map((section) => {
        const isOpen = openGroups[section.id] ?? true;
        const sectionBadgeCount = section.items.reduce(
          (sum, item) => sum + (item.badgeKey ? (badges?.[item.badgeKey] ?? 0) : 0),
          0,
        );
        return (
          <div key={section.id} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup(section.id)}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/55 transition-colors hover:bg-sidebar-accent/40 hover:text-sidebar-foreground"
            >
              <span className="truncate">{tr(section.group[0], section.group[1])}</span>
              <span className="flex items-center gap-1.5">
                {!isOpen && sectionBadgeCount > 0 && (
                  <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 tabular-nums">
                    {sectionBadgeCount}
                  </span>
                )}
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-200",
                    !isOpen && "-rotate-90",
                  )}
                />
              </span>
            </button>

            {isOpen && (
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const label = tr(item.fr, item.ar);
                  const active =
                    item.to === "/admin/orders"
                      ? pathname.startsWith("/admin/orders")
                      : item.to === "/admin/products"
                        ? pathname.startsWith("/admin/products")
                        : pathname === item.to || pathname.startsWith(`${item.to}/`);
                  const count = item.badgeKey ? (badges?.[item.badgeKey] ?? 0) : 0;
                  const badgeTone =
                    item.badgeKey === "pendingOrders"
                      ? "bg-amber-400 text-slate-950"
                      : item.badgeKey === "lowStock"
                        ? "bg-orange-400/90 text-slate-950"
                        : "bg-sidebar-primary/25 text-sidebar-primary";
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        onClick={onNavigate}
                        className={cn(
                          "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-all",
                          active
                            ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-xs"
                            : "text-sidebar-foreground hover:bg-sidebar-accent/55 hover:text-sidebar-accent-foreground",
                        )}
                      >
                        {active && (
                          <span
                            className="absolute inset-y-1.5 start-0 w-1 rounded-e-full bg-sidebar-primary"
                            aria-hidden="true"
                          />
                        )}
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0 transition-colors",
                            active
                              ? "text-sidebar-primary"
                              : "text-sidebar-foreground/70 group-hover:text-sidebar-accent-foreground",
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                        {count > 0 && (
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums",
                              badgeTone,
                            )}
                          >
                            {count > 99 ? "99+" : count}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function SidebarFooter() {
  const { user, isAdmin } = useAuth();
  const { tr } = useI18n();
  const signOut = useSignOut();
  return (
    <div className="border-t border-sidebar-border p-3">
      <div className="flex items-center gap-2.5 rounded-lg bg-sidebar-accent/40 px-2.5 py-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sidebar-primary text-xs font-bold text-sidebar-primary-foreground">
          {(user?.email ?? "?").charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-sidebar-accent-foreground">
            {user?.email}
          </p>
          <p className="text-[11px] text-sidebar-foreground/65">
            {isAdmin ? tr("Administrateur", "مسؤول") : tr("Équipe", "فريق")}
          </p>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-8 shrink-0 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          onClick={signOut}
          aria-label={tr("Déconnexion", "تسجيل الخروج")}
          title={tr("Déconnexion", "تسجيل الخروج")}
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { tr, locale } = useI18n();
  const auth = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const canViewRoute = canAccessAdminPath(pathname, auth);
  const canCreateOrder = auth.isAdmin || auth.can("orders.manage");
  const qc = useQueryClient();

  const [cmdOpen, setCmdOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [adminDark, setAdminDark] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("maison-noura.admin.dark.v1") === "1") {
        setAdminDark(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Scope .admin-theme (+ optional .admin-dark) on <html> so Radix portals inherit admin tokens too
  useEffect(() => {
    document.documentElement.classList.add("admin-theme");
    return () => {
      document.documentElement.classList.remove("admin-theme", "admin-dark");
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("admin-dark", adminDark);
    try {
      window.localStorage.setItem("maison-noura.admin.dark.v1", adminDark ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [adminDark]);

  const badgesQ = useAdminNavBadges(!auth.loading && canViewRoute);

  const flatNavItems = useMemo<CommandNavEntry[]>(() => {
    const out: CommandNavEntry[] = [];
    for (const s of NAV) {
      for (const i of s.items) {
        if (canAccessAdminPath(i.to, auth)) {
          out.push({
            to: i.to,
            fr: i.fr,
            ar: i.ar,
            groupFr: s.group[0],
            groupAr: s.group[1],
            icon: i.icon,
          });
        }
      }
    }
    return out;
  }, [auth]);

  const activeBreadcrumb = useMemo(() => {
    for (const s of NAV) {
      for (const i of s.items) {
        if (pathname === i.to || pathname.startsWith(`${i.to}/`)) {
          const isDetail = pathname.length > i.to.length + 1;
          return {
            group: tr(s.group[0], s.group[1]),
            page: tr(i.fr, i.ar),
            to: i.to,
            detail: isDetail
              ? i.to === "/admin/orders"
                ? tr("Détail commande", "تفاصيل الطلب")
                : i.to === "/admin/products"
                  ? pathname.endsWith("/new")
                    ? tr("Nouveau produit", "منتج جديد")
                    : tr("Fiche produit", "بطاقة المنتج")
                  : tr("Détail", "تفاصيل")
              : null,
          };
        }
      }
    }
    return null;
  }, [pathname, tr]);

  const purgeMut = useMutation({
    mutationFn: () => purgeStorefrontCache({ data: {} }),
    onSuccess: (res) => {
      void qc.invalidateQueries();
      toast.success(
        tr(
          `Cache vidé (${res.expiredTags.length} groupes actualisés)`,
          `تم تحديث الذاكرة المؤقتة (${res.expiredTags.length} مجموعات)`,
        ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div
      className={cn(
        "admin-theme min-h-screen bg-background text-foreground",
        adminDark && "admin-dark",
      )}
    >
      <AdminCommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        navItems={flatNavItems}
        onNewDraftOrder={canCreateOrder ? () => setDraftOpen(true) : undefined}
        currentPath={pathname}
      />
      {canCreateOrder && <DraftOrderDialog open={draftOpen} onOpenChange={setDraftOpen} />}

      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-sidebar-border/80 px-4">
          <Logo inverted className="text-lg sm:text-xl" />
          <span className="rounded-md bg-sidebar-primary/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sidebar-primary">
            Admin
          </span>
        </div>
        <SidebarNav badges={badgesQ.data} />
        <SidebarFooter />
      </aside>

      <div className="min-w-0 lg:ps-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2.5 border-b border-border bg-card/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/85 md:px-6">
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side={locale === "ar" ? "right" : "left"}
              className="flex w-72 flex-col border-0 bg-sidebar p-0"
            >
              <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
                <Logo inverted className="text-lg" />
                <span className="rounded-md bg-sidebar-primary/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sidebar-primary">
                  Admin
                </span>
              </div>
              <SidebarNav badges={badgesQ.data} onNavigate={() => setMobileNavOpen(false)} />
              <SidebarFooter />
            </SheetContent>
          </Sheet>

          {/* Dynamic breadcrumb */}
          <div className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
            {activeBreadcrumb ? (
              <>
                <span className="truncate text-xs font-medium text-muted-foreground">
                  {activeBreadcrumb.group}
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 rtl:rotate-180" />
                {activeBreadcrumb.detail ? (
                  <>
                    <Link
                      to={activeBreadcrumb.to}
                      className="truncate text-xs font-medium text-muted-foreground hover:text-primary"
                    >
                      {activeBreadcrumb.page}
                    </Link>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 rtl:rotate-180" />
                    <span className="truncate text-xs font-semibold text-foreground">
                      {activeBreadcrumb.detail}
                    </span>
                  </>
                ) : (
                  <span className="truncate text-xs font-semibold text-foreground">
                    {activeBreadcrumb.page}
                  </span>
                )}
              </>
            ) : (
              <span className="text-xs font-medium text-muted-foreground">
                {tr("Espace administration", "فضاء الإدارة")}
              </span>
            )}
          </div>

          <div className="ms-auto flex items-center gap-2">
            {/* Global Command Search Ctrl+K */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCmdOpen(true)}
              className="h-8 gap-2 border-border bg-muted/40 px-2.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground md:w-56 md:justify-between"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline truncate">{tr("Rechercher…", "بحث سريع…")}</span>
              </span>
              <kbd className="hidden rounded border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground md:inline-block">
                Ctrl K
              </kbd>
            </Button>

            {canCreateOrder && (
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5 px-2.5 text-xs"
                onClick={() => setDraftOpen(true)}
                title={tr("Nouvelle commande (WhatsApp / Tél)", "طلبية جديدة (واتساب / هاتف)")}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{tr("Commande", "طلبية")}</span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs"
              disabled={purgeMut.isPending}
              onClick={() => purgeMut.mutate()}
              title={tr(
                "Vider le cache serveur et actualiser la boutique",
                "مسح الذاكرة المؤقتة وتحديث المتجر",
              )}
            >
              {purgeMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5 text-amber-500" />
              )}
              <span className="hidden 2xl:inline">{tr("Cache", "الكاش")}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setAdminDark((d) => !d)}
              aria-label={
                adminDark
                  ? tr("Activer le mode clair", "تفعيل الوضع الفاتح")
                  : tr("Activer le mode sombre", "تفعيل الوضع الداكن")
              }
              title={
                adminDark ? tr("Mode clair", "الوضع الفاتح") : tr("Mode sombre", "الوضع الداكن")
              }
            >
              {adminDark ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </Button>

            <LanguageToggle />

            <Button asChild variant="outline" size="sm" className="h-8 px-2.5 text-xs">
              <a href="/" target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{tr("Boutique", "المتجر")}</span>
              </a>
            </Button>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] overflow-x-clip p-4 md:p-6">
          {auth.loading ? (
            <div className="flex min-h-[40vh] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : !canViewRoute ? (
            <EmptyState
              icon={ShieldAlert}
              title={tr("Accès restreint", "وصول مقيد")}
              description={tr(
                "Votre rôle ne dispose pas des permissions nécessaires pour accéder à cette section.",
                "دورك لا يملك الصلاحيات اللازمة للوصول إلى هذا القسم.",
              )}
              action={
                <Button asChild variant="outline">
                  <Link to="/admin/dashboard">
                    {tr("Retour au tableau de bord", "العودة إلى لوحة القيادة")}
                  </Link>
                </Button>
              }
            />
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  icon: Icon,
  badge,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  icon?: typeof BarChart3;
  badge?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-border/80 pb-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary ring-1 ring-primary/15">
            <Icon className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {title}
            </h1>
            {badge}
          </div>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof BarChart3;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center shadow-card">
      <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary-soft text-primary ring-1 ring-primary/15">
        <Icon className="h-6 w-6" />
      </span>
      <p className="mt-4 text-base font-semibold text-foreground">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { tr } = useI18n();
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-6 text-sm">
      <p className="font-semibold text-rose-900">
        {tr("Impossible de charger les données", "تعذر تحميل البيانات")}
      </p>
      <p className="mt-1 text-rose-800/80">{dbErrorMessage(error)}</p>
      {onRetry && (
        <Button size="sm" variant="outline" className="mt-3 bg-card" onClick={onRetry}>
          {tr("Réessayer", "إعادة المحاولة")}
        </Button>
      )}
    </div>
  );
}
