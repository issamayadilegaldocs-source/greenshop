import { reportBrowserError } from "@/lib/ops/report-browser-error";
import { errorId } from "@/lib/ops/error-id";
import { Link, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  BarChart3,
  Bell,
  ChevronDown,
  ExternalLink,
  Inbox,
  LayoutDashboard,
  Loader2,
  Languages,
  LogOut,
  Menu,
  Moon,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldAlert,
  ShoppingBag,
  Sun,
  HelpCircle,
  Sparkles,
  SlidersHorizontal,
  X,
  Zap,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ALL_NAV,
  NAV,
  PAGE_GUIDES,
  SIMPLE_NAV,
  isPathIn,
  type AdminPath,
  type BadgeKey,
  type NavItem,
} from "@/components/admin/admin-nav";
import { useAdminSimpleMode } from "@/hooks/use-admin-mode";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Logo } from "@/components/store/Logo";
import { useSignOut } from "@/components/store/AccountMenu";
import { DraftOrderDialog } from "@/components/admin/orders/DraftOrderDialog";
import { AdminCommandPalette, type CommandNavEntry } from "@/components/admin/ui";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { canAccessAdminPath, canOpenAdminPage } from "@/lib/admin-rbac";
import { purgeStorefrontCache } from "@/lib/cache/cache.functions";
import { dbErrorMessage } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function useAdminNavBadges(enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "nav-badges"],
    enabled,
    staleTime: 45_000,
    refetchInterval: 90_000,
    queryFn: async (): Promise<Record<BadgeKey, number>> => {
      const orderCount = (status: string) =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any)
          .from("orders")
          .select("id", { count: "exact", head: true })
          .is("archived_at", null)
          .eq("status", status);
      const [pending, unreachable, pendingReturns, invRes, pendingReviews] = await Promise.all([
        orderCount("pending"),
        orderCount("unreachable"),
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
      return {
        queue: (pending.count ?? 0) + (unreachable.count ?? 0),
        pendingOrders: pending.count ?? 0,
        pendingReturns: pendingReturns.count ?? 0,
        lowStock: (invRes.data ?? []).filter((i) => i.available <= i.low_stock_threshold).length,
        pendingReviews: pendingReviews.count ?? 0,
      };
    },
  });
}

function useUnreadCount(userId: string | undefined) {
  return useQuery({
    queryKey: ["ops", "notifications", "unread", userId],
    enabled: Boolean(userId),
    refetchInterval: 90_000,
    queryFn: async () => {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId!)
        .is("read_at", null);
      return count ?? 0;
    },
  });
}

function NavLink({
  item,
  badges,
  onNavigate,
  compact,
}: {
  item: NavItem;
  badges?: Record<BadgeKey, number> | undefined;
  onNavigate?: (() => void) | undefined;
  compact?: boolean;
}) {
  const { tr } = useI18n();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const active = isPathIn(pathname, item.to);
  const count = item.badgeKey ? (badges?.[item.badgeKey] ?? 0) : 0;
  const Icon = item.icon;
  const label = tr(item.fr, item.ar);
  return (
    <Link
      to={item.to as string}
      onClick={onNavigate}
      title={compact ? label : undefined}
      aria-label={compact ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors",
        compact && "justify-center px-0",
        active
          ? "bg-sidebar-primary font-semibold text-sidebar-primary-foreground shadow-xs"
          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      )}
    >
      <Icon className="h-[17px] w-[17px] shrink-0" />
      {!compact && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {count > 0 && !compact && (
        <span
          className={cn(
            "min-w-[20px] shrink-0 rounded-full px-1.5 text-center text-[10px] font-bold leading-5 tabular-nums",
            active
              ? "bg-sidebar text-sidebar-accent-foreground"
              : item.urgent
                ? "bg-destructive/15 text-destructive"
                : "bg-sidebar-accent text-sidebar-accent-foreground",
          )}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
      {count > 0 && compact && (
        <span
          className={cn(
            "absolute end-1.5 top-1.5 h-2 w-2 rounded-full",
            item.urgent ? "bg-destructive" : "bg-primary",
          )}
        />
      )}
    </Link>
  );
}

const GROUPS_STORAGE_KEY = "maison-noura.admin.nav-groups.v2";

function SidebarNav({
  onNavigate,
  badges,
  compact,
  onNewOrder,
}: {
  onNavigate?: (() => void) | undefined;
  badges?: Record<BadgeKey, number> | undefined;
  compact?: boolean;
  onNewOrder?: (() => void) | undefined;
}) {
  const { tr } = useI18n();
  const auth = useAuth();
  const { simpleMode, setSimpleMode } = useAdminSimpleMode();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [query, setQuery] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(GROUPS_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Record<string, boolean>;
    } catch {
      /* ignore */
    }
    return {};
  });

  // Always auto-expand whichever section owns the active route
  const activeSectionId = useMemo(
    () => NAV.find((s) => s.items.some((i) => isPathIn(pathname, i.to)))?.id ?? null,
    [pathname],
  );

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => {
      const currentlyOpen = prev[id] ?? id === activeSectionId;
      const next = { ...prev, [id]: !currentlyOpen };
      try {
        window.localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const canAddProduct = auth.isAdmin || auth.can("products.manage");

  // Filtered flat results when user types in sidebar search
  const normalizedQuery = query.trim().toLowerCase();
  const filteredItems = useMemo(() => {
    if (!normalizedQuery) return [];
    return ALL_NAV.filter((item) => {
      if (!canAccessAdminPath(item.to, auth)) return false;
      const hay =
        `${item.fr} ${item.ar} ${item.keywords ?? ""} ${item.group[0]} ${item.group[1]}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [normalizedQuery, auth]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Quick action buttons & Mode Simple/Complet switch (hidden in compact rail mode) */}
      {!compact && (
        <div className="space-y-2 border-b border-sidebar-border px-3 pb-3 pt-1">
          {/* Simple vs Complete mode pill */}
          <div className="grid grid-cols-2 rounded-lg border border-sidebar-border bg-background/60 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setSimpleMode(true)}
              className={cn(
                "flex items-center justify-center gap-1 rounded-md py-1 transition",
                simpleMode
                  ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Sparkles className="h-3 w-3" />
              {tr("Simple", "مبسّط")}
            </button>
            <button
              type="button"
              onClick={() => setSimpleMode(false)}
              className={cn(
                "flex items-center justify-center gap-1 rounded-md py-1 transition",
                !simpleMode
                  ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <SlidersHorizontal className="h-3 w-3" />
              {tr("Complet", "كامل")}
            </button>
          </div>

          {(onNewOrder || canAddProduct) && (
            <div className="grid grid-cols-2 gap-1.5">
              {onNewOrder && (
                <button
                  type="button"
                  onClick={() => {
                    onNavigate?.();
                    onNewOrder();
                  }}
                  className="flex h-8 items-center justify-center gap-1.5 rounded-lg bg-sidebar-primary px-2 text-xs font-semibold text-sidebar-primary-foreground transition hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tr("Commande", "طلبية")}</span>
                </button>
              )}
              {canAddProduct && (
                <Link
                  to="/admin/products/$productId"
                  params={{ productId: "new" }}
                  onClick={onNavigate}
                  className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-sidebar-border bg-sidebar-accent/50 px-2 text-xs font-semibold text-sidebar-accent-foreground transition hover:bg-sidebar-accent"
                >
                  <PackagePlus className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tr("Produit", "منتج")}</span>
                </Link>
              )}
            </div>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("Filtrer le menu…", "ابحث في القائمة…")}
              aria-label={tr("Filtrer le menu", "ابحث في القائمة")}
              className="h-8 w-full rounded-lg border border-sidebar-border bg-background/70 pe-7 ps-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={tr("Effacer", "مسح")}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <nav
        aria-label={tr("Navigation principale", "التنقل الرئيسي")}
        className="admin-sidebar-scroll flex flex-1 flex-col gap-2 overflow-y-auto px-2.5 py-2.5"
      >
        {normalizedQuery && !compact ? (
          filteredItems.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              {tr("Aucun menu trouvé", "لا توجد نتائج")}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {filteredItems.map((item) => (
                <li key={item.to}>
                  <NavLink
                    item={item}
                    badges={badges}
                    onNavigate={() => {
                      setQuery("");
                      onNavigate?.();
                    }}
                  />
                </li>
              ))}
            </ul>
          )
        ) : simpleMode && !compact ? (
          <div className="flex flex-1 flex-col gap-1">
            <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {tr("Votre espace quotidien", "مساحتك اليومية")}
            </p>
            <ul className="space-y-1">
              {SIMPLE_NAV.filter((item) => canAccessAdminPath(item.to, auth)).map((item) => {
                const active = isPathIn(pathname, item.to);
                const count = item.badgeKey ? (badges?.[item.badgeKey] ?? 0) : 0;
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to as string}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors",
                        active
                          ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-xs"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                          active
                            ? "bg-white/15 text-sidebar-primary-foreground"
                            : "bg-sidebar-accent/70 text-sidebar-accent-foreground",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold leading-tight">
                          {tr(item.fr, item.ar)}
                        </span>
                        <span
                          className={cn(
                            "block truncate text-[11px]",
                            active ? "text-sidebar-primary-foreground/80" : "text-muted-foreground",
                          )}
                        >
                          {tr(item.hintFr, item.hintAr)}
                        </span>
                      </span>
                      {count > 0 && (
                        <span
                          className={cn(
                            "min-w-[22px] shrink-0 rounded-full px-1.5 text-center text-[11px] font-bold leading-5 tabular-nums",
                            active
                              ? "bg-sidebar text-sidebar-accent-foreground"
                              : item.urgent
                                ? "bg-destructive text-destructive-foreground"
                                : "bg-sidebar-accent text-sidebar-accent-foreground",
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
            <button
              type="button"
              onClick={() => setSimpleMode(false)}
              className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-sidebar-border px-3 py-2 text-xs font-medium text-muted-foreground transition hover:border-foreground/30 hover:bg-sidebar-accent/50 hover:text-foreground"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {tr("Afficher tous les outils", "إظهار جميع الأدوات")}
            </button>
          </div>
        ) : (
          NAV.map((section) => {
            const items = section.items.filter((i) => canAccessAdminPath(i.to, auth));
            if (!items.length) return null;

            const isEssential = Boolean(section.alwaysOpen);
            const isOpen = compact
              ? isEssential || section.id === activeSectionId
              : isEssential || (openGroups[section.id] ?? section.id === activeSectionId);

            // Sum pending badges in this section so collapsed groups still show alerts
            const sectionBadgeCount = items.reduce(
              (sum, i) => sum + (i.badgeKey ? (badges?.[i.badgeKey] ?? 0) : 0),
              0,
            );
            const hasUrgent = items.some(
              (i) => i.urgent && i.badgeKey && (badges?.[i.badgeKey] ?? 0) > 0,
            );
            const SectionIcon = section.icon;

            if (compact) {
              return (
                <div key={section.id} className="space-y-0.5">
                  {section.id !== "essentials" && (
                    <div className="my-1.5 border-t border-sidebar-border/70" />
                  )}
                  <ul className="space-y-0.5">
                    {items.map((item) => (
                      <li key={item.to}>
                        <NavLink item={item} badges={badges} onNavigate={onNavigate} compact />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            }

            return (
              <div
                key={section.id}
                className={cn(!isEssential && "border-t border-sidebar-border/50 pt-1.5")}
              >
                {isEssential ? (
                  <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {tr(section.group[0], section.group[1])}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleGroup(section.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[11px] font-bold uppercase tracking-wide text-muted-foreground transition hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                  >
                    <SectionIcon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    <span className="min-w-0 flex-1 truncate">
                      {tr(section.group[0], section.group[1])}
                    </span>
                    {!isOpen && sectionBadgeCount > 0 && (
                      <span
                        className={cn(
                          "min-w-[18px] rounded-full px-1.5 text-center text-[10px] font-bold leading-4 tabular-nums",
                          hasUrgent
                            ? "bg-destructive/15 text-destructive"
                            : "bg-sidebar-accent text-sidebar-accent-foreground",
                        )}
                      >
                        {sectionBadgeCount > 99 ? "99+" : sectionBadgeCount}
                      </span>
                    )}
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 transition-transform duration-150",
                        !isOpen && "-rotate-90 rtl:rotate-90",
                      )}
                    />
                  </button>
                )}
                {isOpen && (
                  <ul className="mt-0.5 space-y-0.5">
                    {items.map((item) => (
                      <li key={item.to}>
                        <NavLink item={item} badges={badges} onNavigate={onNavigate} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })
        )}
      </nav>
    </div>
  );
}

function SidebarBrand({
  compact,
  onToggleCompact,
}: {
  compact?: boolean;
  onToggleCompact?: (() => void) | undefined;
}) {
  const { tr } = useI18n();
  return (
    <div
      className={cn(
        "flex h-14 shrink-0 items-center justify-between gap-2 px-4",
        compact && "justify-center px-2",
      )}
    >
      {compact ? (
        <button
          type="button"
          onClick={onToggleCompact}
          title={tr("Déplier le menu", "توسيع القائمة")}
          aria-label={tr("Déplier le menu", "توسيع القائمة")}
          className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          <PanelLeftOpen className="h-[18px] w-[18px] rtl:rotate-180" />
        </button>
      ) : (
        <>
          <div className="min-w-0">
            <Logo className="text-base text-sidebar-accent-foreground sm:text-base" />
            <span className="block text-[11px] text-muted-foreground">
              {tr("Espace gestion", "لوحة الإدارة")}
            </span>
          </div>
          {onToggleCompact && (
            <button
              type="button"
              onClick={onToggleCompact}
              title={tr("Réduire le menu", "تصغير القائمة")}
              aria-label={tr("Réduire le menu", "تصغير القائمة")}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <PanelLeftClose className="h-4 w-4 rtl:rotate-180" />
            </button>
          )}
        </>
      )}
    </div>
  );
}

function SidebarFooter({ menu, compact }: { menu: ReactNode; compact?: boolean }) {
  const { user, isAdmin, can } = useAuth();
  const { tr } = useI18n();
  const signOut = useSignOut();
  const name =
    (user?.user_metadata?.["full_name"] as string | undefined) || user?.email?.split("@")[0] || "?";
  const role = isAdmin
    ? tr("Accès complet", "صلاحيات كاملة")
    : can("orders.manage")
      ? tr("Agent commandes", "عون الطلبات")
      : tr("Équipe", "فريق");
  return (
    <div
      className={cn(
        "flex items-center gap-2 border-t border-sidebar-border px-3 py-2.5",
        compact && "justify-center px-2",
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 text-start hover:bg-sidebar-accent",
            compact && "flex-none justify-center",
          )}
          title={user?.email}
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sidebar-accent text-xs font-bold uppercase text-sidebar-accent-foreground">
            {name.slice(0, 2)}
          </span>
          {!compact && (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-bold text-sidebar-accent-foreground">
                {name}
              </span>
              <span className="block truncate text-[11px] text-muted-foreground">{role}</span>
            </span>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-56">
          {menu}
        </DropdownMenuContent>
      </DropdownMenu>
      {!compact && (
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-8 shrink-0 text-muted-foreground"
          onClick={signOut}
          aria-label={tr("Déconnexion", "تسجيل الخروج")}
          title={tr("Déconnexion", "تسجيل الخروج")}
        >
          <LogOut className="h-4 w-4 rtl:rotate-180" />
        </Button>
      )}
    </div>
  );
}

const MOBILE_TABS: Array<{
  to: AdminPath;
  icon: typeof Menu;
  fr: string;
  ar: string;
  badgeKey?: BadgeKey;
}> = [
  { to: "/admin/dashboard", icon: LayoutDashboard, fr: "Accueil", ar: "الرئيسية" },
  { to: "/admin/queue", icon: Inbox, fr: "Ma file", ar: "قائمتي", badgeKey: "queue" },
  { to: "/admin/orders", icon: ShoppingBag, fr: "Commandes", ar: "الطلبات" },
];

function MobileTabBar({
  badges,
  onMenu,
}: {
  badges?: Record<BadgeKey, number> | undefined;
  onMenu: () => void;
}) {
  const { tr } = useI18n();
  const auth = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const cell =
    "relative flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-bold";
  return (
    <nav
      aria-label={tr("Navigation mobile", "التنقل")}
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-card px-2 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {MOBILE_TABS.filter((t) => canAccessAdminPath(t.to, auth)).map((t) => {
        const count = t.badgeKey ? (badges?.[t.badgeKey] ?? 0) : 0;
        return (
          <Link
            key={t.to}
            to={t.to as string}
            className={cn(
              cell,
              isPathIn(pathname, t.to) ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <t.icon className="h-[22px] w-[22px]" />
            {tr(t.fr, t.ar)}
            {count > 0 && (
              <span className="absolute start-1/2 top-1 ms-1.5 min-w-[18px] rounded-full bg-destructive px-1 text-center text-[10px] leading-[18px] text-destructive-foreground">
                {count > 99 ? "99+" : count}
              </span>
            )}
          </Link>
        );
      })}
      <button type="button" onClick={onMenu} className={cn(cell, "text-muted-foreground")}>
        <Menu className="h-[22px] w-[22px]" />
        {tr("Menu", "القائمة")}
      </button>
    </nav>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { tr, locale, setLocale } = useI18n();
  const auth = useAuth();
  const { simpleMode } = useAdminSimpleMode();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [dismissedGuides, setDismissedGuides] = useState<Record<string, boolean>>({});
  const pageGuide = PAGE_GUIDES[pathname as AdminPath];
  const tab = useRouterState({
    select: (s) => (s.location.search as Record<string, unknown>)["tab"],
  });
  const canViewRoute = canOpenAdminPage(pathname, tab, auth);
  const canCreateOrder = auth.isAdmin || auth.can("orders.manage");
  const qc = useQueryClient();

  const [cmdOpen, setCmdOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [adminDark, setAdminDark] = useState(false);
  const [sidebarCompact, setSidebarCompact] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("maison-noura.admin.dark.v1") === "1") {
        setAdminDark(true);
      }
      if (window.localStorage.getItem("maison-noura.admin.sidebar-compact.v1") === "1") {
        setSidebarCompact(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const toggleSidebarCompact = () => {
    setSidebarCompact((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("maison-noura.admin.sidebar-compact.v1", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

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
  const unread = useUnreadCount(auth.user?.id).data ?? 0;

  const flatNavItems = useMemo<CommandNavEntry[]>(
    () =>
      ALL_NAV.filter((i) => canAccessAdminPath(i.to, auth)).map((i) => ({
        to: i.to,
        fr: i.fr,
        ar: i.ar,
        groupFr: i.group[0],
        groupAr: i.group[1],
        icon: i.icon,
      })),
    [auth],
  );

  const activeBreadcrumb = useMemo(() => {
    const i = ALL_NAV.find((n) => isPathIn(pathname, n.to));
    if (!i) return null;
    const isDetail = pathname.length > i.to.length + 1;
    return {
      group: tr(i.group[0], i.group[1]),
      page: tr(i.fr, i.ar),
      to: i.to as string,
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

  const accountMenu = (
    <>
      <DropdownMenuItem asChild>
        <Link to="/admin/settings" search={{ tab: "mfa" }}>
          <ShieldAlert className="h-4 w-4" />
          {tr("Sécurité & MFA", "الأمان وMFA")}
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setLocale(locale === "fr" ? "ar" : "fr")}>
        <Languages className="h-4 w-4" />
        {locale === "fr" ? "العربية" : "Français"}
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <a href="/" target="_blank" rel="noreferrer">
          <ExternalLink className="h-4 w-4" />
          {tr("Voir la boutique", "عرض المتجر")}
        </a>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setAdminDark((d) => !d)}>
        {adminDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        {adminDark ? tr("Mode clair", "الوضع الفاتح") : tr("Mode sombre", "الوضع الداكن")}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={purgeMut.isPending} onSelect={() => purgeMut.mutate()}>
        {purgeMut.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Zap className="h-4 w-4" />
        )}
        {tr("Vider le cache boutique", "مسح ذاكرة المتجر")}
      </DropdownMenuItem>
    </>
  );

  const mobileHome = pathname === "/admin/dashboard";
  const firstName =
    (auth.user?.user_metadata?.["full_name"] as string | undefined)?.split(" ")[0] ||
    auth.user?.email?.split("@")[0] ||
    "";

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

      <aside
        className={cn(
          "fixed inset-y-0 start-0 z-30 hidden flex-col border-e border-sidebar-border bg-sidebar transition-[width] duration-200 lg:flex",
          sidebarCompact ? "w-16" : "w-64",
        )}
      >
        <SidebarBrand compact={sidebarCompact} onToggleCompact={toggleSidebarCompact} />
        <SidebarNav
          badges={badgesQ.data}
          compact={sidebarCompact}
          onNewOrder={canCreateOrder ? () => setDraftOpen(true) : undefined}
        />
        <SidebarFooter menu={accountMenu} compact={sidebarCompact} />
      </aside>

      <div
        className={cn(
          "min-w-0 transition-[padding] duration-200",
          sidebarCompact ? "lg:ps-16" : "lg:ps-64",
        )}
      >
        <header
          className={cn(
            "sticky top-0 z-20 flex h-17 items-center gap-2 border-b border-border bg-card px-4 md:px-8",
            // These screens carry their own title bar on desktop; Ctrl+K still opens search.
            ["/admin/queue", "/admin/orders", "/admin/system", "/admin/homepage"].includes(
              pathname,
            ) && "lg:hidden",
          )}
        >
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetContent
              side={locale === "ar" ? "right" : "left"}
              className="flex w-72 flex-col border-0 bg-sidebar p-0"
            >
              <SidebarBrand />
              <SidebarNav
                badges={badgesQ.data}
                onNavigate={() => setMobileNavOpen(false)}
                onNewOrder={canCreateOrder ? () => setDraftOpen(true) : undefined}
              />
              <SidebarFooter menu={accountMenu} />
            </SheetContent>
          </Sheet>

          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary text-xs font-extrabold text-primary-foreground sm:hidden">
            MN
          </span>

          {mobileHome && (
            <div className="min-w-0 flex-1 sm:hidden">
              <p className="truncate text-base font-extrabold">
                {tr(`Bonjour ${firstName}`, `مرحباً ${firstName}`)}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {new Intl.DateTimeFormat(locale === "ar" ? "ar-TN" : "fr-FR", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                }).format(new Date())}
              </p>
            </div>
          )}

          {/* Global search (Ctrl+K): orders, customers, products, pages */}
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            aria-label={tr("Rechercher", "بحث")}
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center gap-2.5 rounded-lg border border-border bg-background text-sm text-muted-foreground transition-colors hover:border-input sm:ms-0 sm:w-auto sm:min-w-0 sm:max-w-xl sm:flex-1 sm:justify-start sm:px-3.5",
              !mobileHome && "ms-auto",
            )}
          >
            <Search className="h-[18px] w-[18px] shrink-0" />
            <span className="hidden min-w-0 flex-1 truncate text-start sm:inline">
              {tr("Commande, client, produit, page…", "طلبية، حريف، منتج، صفحة…")}
            </span>
            <kbd className="hidden rounded-md border border-input bg-card px-2 py-0.5 text-xs font-semibold md:inline-block">
              Ctrl K
            </kbd>
          </button>

          <div className="flex items-center gap-2 sm:ms-auto">
            {canCreateOrder && !["/admin/dashboard", "/admin/orders"].includes(pathname) && (
              <Button
                type="button"
                className="h-11 gap-2 px-3 font-bold md:px-4"
                onClick={() => setDraftOpen(true)}
                aria-label={tr("Nouvelle commande", "طلبية جديدة")}
              >
                <Plus className="h-[18px] w-[18px]" />
                <span className="hidden xl:inline">{tr("Nouvelle commande", "طلبية جديدة")}</span>
              </Button>
            )}

            <Button
              variant="outline"
              className="hidden h-11 px-3.5 font-semibold sm:inline-flex"
              onClick={() => setLocale(locale === "fr" ? "ar" : "fr")}
              aria-label={locale === "fr" ? "العربية" : "Français"}
            >
              FR · عربي
            </Button>

            {canAccessAdminPath("/admin/notifications", auth) && (
              <Button asChild variant="outline" size="icon" className="h-11 w-11">
                <Link
                  to="/admin/notifications"
                  className="relative"
                  aria-label={
                    unread
                      ? tr(`Notifications, ${unread} non lues`, `الإشعارات، ${unread} غير مقروءة`)
                      : tr("Notifications", "الإشعارات")
                  }
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {unread > 0 && (
                    <span className="absolute end-1 top-1 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-destructive-foreground">
                      {unread > 99 ? "99+" : unread}
                    </span>
                  )}
                </Link>
              </Button>
            )}
          </div>
        </header>

        <main
          className={cn(
            pathname === "/admin/homepage"
              ? "h-[calc(100vh-4.25rem)] overflow-hidden p-0 lg:h-screen"
              : "mx-auto max-w-7xl overflow-x-clip px-4 pb-24 pt-5 md:px-8 lg:pb-14 lg:pt-7",
          )}
        >
          {activeBreadcrumb &&
            !["/admin/dashboard", "/admin/queue", "/admin/system", "/admin/homepage"].includes(
              pathname,
            ) && (
              <nav
                aria-label={tr("Fil d'Ariane", "مسار التنقل")}
                className="mb-3 flex min-w-0 flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground"
              >
                <Link to="/admin" className="hover:text-foreground">
                  {tr("Accueil", "الرئيسية")}
                </Link>
                <span aria-hidden="true">/</span>
                <span>{activeBreadcrumb.group}</span>
                <span aria-hidden="true">/</span>
                {activeBreadcrumb.detail ? (
                  <>
                    <Link to={activeBreadcrumb.to} className="hover:text-foreground">
                      {activeBreadcrumb.page}
                    </Link>
                    <span aria-hidden="true">/</span>
                    <span className="font-semibold text-foreground">{activeBreadcrumb.detail}</span>
                  </>
                ) : (
                  <span className="font-semibold text-foreground">{activeBreadcrumb.page}</span>
                )}
              </nav>
            )}
          {simpleMode && pageGuide && !dismissedGuides[pathname] && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs text-foreground">
              <div className="flex items-center gap-2.5">
                <HelpCircle className="h-4 w-4 shrink-0 text-primary" />
                <p className="leading-relaxed">{tr(pageGuide.fr, pageGuide.ar)}</p>
              </div>
              <button
                type="button"
                onClick={() => setDismissedGuides((g) => ({ ...g, [pathname]: true }))}
                aria-label={tr("Fermer l'aide", "إغلاق المساعدة")}
                className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-background hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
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
                  <Link to="/admin">{tr("Retour à l'accueil", "العودة إلى الرئيسية")}</Link>
                </Button>
              }
            />
          ) : (
            children
          )}
        </main>
      </div>
      <MobileTabBar badges={badgesQ.data} onMenu={() => setMobileNavOpen(true)} />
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
  useEffect(() => reportBrowserError(error), [error]);
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-6 text-sm">
      <p className="font-semibold text-rose-900">
        {tr("Impossible de charger les données", "تعذر تحميل البيانات")}
      </p>
      <p className="mt-1 text-rose-800/80">{dbErrorMessage(error)}</p>
      <p className="mt-1 font-mono text-xs text-rose-800/80" dir="ltr">
        {errorId(error)}
      </p>
      {onRetry && (
        <Button size="sm" variant="outline" className="mt-3 bg-card" onClick={onRetry}>
          {tr("Réessayer", "إعادة المحاولة")}
        </Button>
      )}
    </div>
  );
}
