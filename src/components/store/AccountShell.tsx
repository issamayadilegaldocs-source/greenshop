import { Link } from "@tanstack/react-router";
import { ChevronRight, Heart, LogOut, MapPin, Package, RotateCcw, User } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { StoreLayout } from "./StoreLayout";
import { useSignOut } from "./AccountMenu";

export type AccountSection = "orders" | "returns" | "addresses" | "profile" | "wishlist";

/** Customer-area frame: responsive mobile tab bar + desktop sidebar with icons. */
export function AccountShell({
  active,
  children,
}: {
  active: AccountSection;
  children: ReactNode;
}) {
  const { tr } = useI18n();
  const { user } = useAuth();
  const signOut = useSignOut();
  const meta = (user?.user_metadata ?? {}) as { full_name?: string };
  const name = meta.full_name || user?.email?.split("@")[0] || "";
  const initials = name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");

  const items = [
    {
      key: "orders" as const,
      to: "/my-orders" as const,
      search: undefined,
      icon: Package,
      label: tr("Mes commandes", "طلباتي"),
    },
    {
      key: "returns" as const,
      to: "/my-returns" as const,
      search: undefined,
      icon: RotateCcw,
      label: tr("Mes retours", "مرتجعاتي"),
    },
    {
      key: "profile" as const,
      to: "/my-account" as const,
      search: { tab: "profile" as const },
      icon: User,
      label: tr("Mon profil", "ملفي الشخصي"),
    },
    {
      key: "addresses" as const,
      to: "/my-account" as const,
      search: { tab: "addresses" as const },
      icon: MapPin,
      label: tr("Mes adresses", "عناويني"),
    },
    {
      key: "wishlist" as const,
      to: "/wishlist" as const,
      search: undefined,
      icon: Heart,
      label: tr("Mes favoris", "المفضلة"),
    },
  ];

  const row =
    "flex items-center justify-between gap-2.5 px-4 py-3.5 text-[13px] transition hover:bg-muted/60";

  return (
    <StoreLayout>
      <div className="-mb-16 bg-[#f5f6f5] pb-20 pt-6 md:pt-8">
        <div className="mx-auto max-w-6xl px-4">
          {/* Compact Mobile Navigation Strip (content stays immediately visible!) */}
          <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {items.map((it) => {
              const Icon = it.icon;
              const isActive = active === it.key;
              return (
                <Link
                  key={it.key}
                  to={it.to}
                  search={it.search as never}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition",
                    isActive
                      ? "border-[#154734] bg-[#154734] text-white"
                      : "border-border bg-white text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {it.label}
                </Link>
              );
            })}
          </div>

          <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
            <aside className="hidden space-y-3 lg:block lg:self-start">
              <div className="flex items-center gap-3.5 rounded-xl border bg-white p-4 shadow-xs">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#154734] text-sm font-bold text-white">
                  {initials || "?"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-black">{name}</p>
                  <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                </div>
              </div>
              <nav className="divide-y overflow-hidden rounded-xl border bg-white shadow-xs">
                {items.map((it) => {
                  const Icon = it.icon;
                  const isActive = active === it.key;
                  return (
                    <Link
                      key={it.key}
                      to={it.to}
                      search={it.search as never}
                      className={cn(
                        row,
                        isActive && "bg-[#e8f3ee]/70 font-semibold text-[#154734]",
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className={cn(
                            "h-4 w-4",
                            isActive ? "text-[#154734]" : "text-muted-foreground",
                          )}
                        />
                        {it.label}
                      </span>
                      <ChevronRight className="h-4 w-4 text-muted-foreground rtl:rotate-180" />
                    </Link>
                  );
                })}
              </nav>
              <div className="overflow-hidden rounded-xl border bg-white shadow-xs">
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className={cn(
                    row,
                    "w-full text-start font-medium text-rose-600 hover:bg-rose-50/70",
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <LogOut className="h-4 w-4" />
                    {tr("Déconnexion", "تسجيل الخروج")}
                  </span>
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </button>
              </div>
            </aside>
            <div className="min-h-[60vh] min-w-0 rounded-xl border bg-white p-5 shadow-xs sm:p-6">
              {children}
            </div>
          </div>
        </div>
      </div>
    </StoreLayout>
  );
}
