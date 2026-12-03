import { Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { canAccessAdminPath } from "@/lib/admin-rbac";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Switch between the two role homes; hidden when the role can open only one. */
export function HomeSwitch({ current }: { current: "owner" | "agent" }) {
  const { tr } = useI18n();
  const auth = useAuth();
  const views = [
    { id: "owner", to: "/admin/dashboard", label: tr("Gérante", "المسيّرة") },
    { id: "agent", to: "/admin/queue", label: tr("Agent commandes", "عون الطلبات") },
  ].filter((v) => canAccessAdminPath(v.to, auth));
  if (views.length < 2) return null;
  return (
    <nav
      aria-label={tr("Vue de l'accueil", "عرض الرئيسية")}
      className="flex gap-1 rounded-xl bg-muted p-1"
    >
      {views.map((v) => (
        <Link
          key={v.id}
          to={v.to}
          aria-current={v.id === current ? "page" : undefined}
          className={cn(
            "flex h-9 items-center rounded-lg px-3.5 text-sm",
            v.id === current
              ? "bg-card font-bold shadow-xs"
              : "font-semibold text-muted-foreground hover:text-foreground",
          )}
        >
          {v.label}
        </Link>
      ))}
    </nav>
  );
}
