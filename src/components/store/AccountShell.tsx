import { Link } from "@tanstack/react-router";
import { ChevronRight, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { StoreLayout } from "./StoreLayout";
import { useSignOut } from "./AccountMenu";

export type AccountSection = "orders" | "returns" | "addresses" | "profile" | "wishlist";

/** Customer-area frame: grey backdrop, profile card, menu with chevrons and a content panel. */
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
    { key: "orders", to: "/my-orders", label: tr("Mes commandes", "طلباتي") },
    { key: "returns", to: "/my-returns", label: tr("Mes retours", "مرتجعاتي") },
    { key: "addresses", to: "/my-account", label: tr("Adresses de livraison", "عناوين التوصيل") },
    { key: "profile", to: "/my-account", label: tr("Profil utilisateur", "الملف الشخصي") },
    { key: "wishlist", to: "/wishlist", label: tr("Mes favoris", "المفضلة") },
  ] as const;

  const row =
    "flex items-center justify-between px-5 py-3.5 text-[13px] transition hover:bg-muted/60";

  return (
    <StoreLayout>
      <div className="-mb-16 bg-[#f5f5f5] pb-20 pt-8">
        <div className="mx-auto grid w-full gap-4 px-4 lg:w-[96%] lg:grid-cols-[354px_minmax(0,1fr)]">
          <aside className="space-y-3 lg:self-start">
            <div className="flex items-center gap-4 rounded-2xl bg-white p-5">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-black text-sm font-semibold text-white">
                {initials || "?"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{name}</p>
                <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                <p className="text-[11px] italic text-muted-foreground">
                  {tr("Complétez pour une expérience personnalisée", "أكمل بياناتك لتجربة مخصصة")}
                </p>
              </div>
              <Link
                to="/my-account"
                aria-label={tr("Profil", "الملف")}
                className="text-muted-foreground"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
            <nav className="divide-y overflow-hidden rounded-2xl bg-white">
              {items.map((it) => (
                <Link
                  key={it.key}
                  to={it.to}
                  className={cn(row, active === it.key && "bg-muted/60 font-semibold")}
                >
                  {it.label}
                  <ChevronRight className="h-4 w-4 text-muted-foreground rtl:rotate-180" />
                </Link>
              ))}
            </nav>
            <div className="overflow-hidden rounded-2xl bg-white">
              <button
                type="button"
                onClick={() => void signOut()}
                className={cn(row, "w-full text-start text-red-500")}
              >
                {tr("Déconnexion", "تسجيل الخروج")}
                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </div>
          </aside>
          <div className="min-h-[60vh] min-w-0 rounded-2xl bg-white p-6">{children}</div>
        </div>
      </div>
    </StoreLayout>
  );
}
