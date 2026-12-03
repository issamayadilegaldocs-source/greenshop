import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { canAccessAdminPath } from "@/lib/admin-rbac";
import { useI18n } from "@/lib/i18n";

const head = { count: "exact" as const, head: true };

/** Purchases, supplier due dates and support (cahier des charges §11.1). */
export function DashboardFollowUp() {
  const { tr } = useI18n();
  const auth = useAuth();
  const q = useQuery({
    queryKey: ["admin", "dashboard", "follow-up"],
    queryFn: async () => {
      const soon = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
      const open = ["SENT", "CONFIRMED", "PARTIALLY_RECEIVED"];
      const orders = () => supabase.from("purchase_orders").select("id", head).in("status", open);
      const [imports, local, receipts, due, tickets] = await Promise.all([
        orders().eq("origin_type", "IMPORT"),
        orders().eq("origin_type", "LOCAL"),
        orders().lte("expected_at", soon),
        supabase
          .from("supplier_invoices")
          .select("id", head)
          .in("status", ["unpaid", "partial"])
          .lte("due_date", soon),
        supabase.from("support_tickets").select("id", head).in("status", ["open"]),
      ]);
      // A role without access to one area simply does not see its figure.
      const n = (r: { count: number | null; error: unknown }) => (r.error ? null : r.count);
      return {
        imports: n(imports),
        local: n(local),
        receipts: n(receipts),
        due: n(due),
        tickets: n(tickets),
      };
    },
  });
  const d = q.data;
  if (!d) return null;
  const rows = [
    ["/admin/purchases", d.imports, tr("Achats import en cours", "مشتريات استيراد جارية")],
    ["/admin/purchases", d.local, tr("Achats locaux en cours", "مشتريات محلية جارية")],
    [
      "/admin/purchases",
      d.receipts,
      tr("Réceptions en retard ou sous 7 j", "استلامات متأخرة أو خلال 7 أيام"),
    ],
    [
      "/admin/suppliers",
      d.due,
      tr("Factures échues ou dues sous 7 j", "فواتير مستحقة خلال 7 أيام"),
    ],
    ["/admin/support", d.tickets, tr("Réclamations ouvertes", "شكاوى مفتوحة")],
  ] as const;
  const visible = rows.filter(([to, n]) => n !== null && canAccessAdminPath(to, auth));
  if (!visible.length) return null;
  return (
    <ul className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
      {visible.map(([to, n, label]) => (
        <li key={label}>
          <Link to={to} className="block rounded-xl border bg-card p-4 hover:bg-muted">
            <span className="text-2xl font-extrabold tabular-nums">{n}</span>
            <span className="block text-[13px] font-semibold text-muted-foreground">{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
