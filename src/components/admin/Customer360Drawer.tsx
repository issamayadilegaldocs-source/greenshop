import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Building2, FileText, RotateCcw, ShoppingBag, Star, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatTND } from "@/lib/format";

type Customer360Data = {
  profile: { id?: string; full_name?: string; phone?: string };
  stats?: { total_spent_tnd: number; order_count: number; avg_basket_tnd: number };
  orders: Array<{
    id: string;
    reference: string;
    status: string;
    total: number;
    created_at: string;
  }>;
  returns: Array<{
    id: string;
    order_id: string;
    status: string;
    reason: string;
    created_at: string;
  }>;
  sav_repairs: Array<{
    id: string;
    ticket_number: string;
    product_name: string;
    status: string;
    under_warranty: boolean;
  }>;
  quotes: Array<{ id: string; quote_number: string; status: string; total_tnd: number }>;
  loyalty?: { points_balance: number; lifetime_points: number } | null;
  b2b_account?: {
    company_name: string;
    status: string;
    credit_limit_tnd: number;
    credit_used_tnd: number;
    payment_terms_days: number;
  } | null;
  notes?: Array<{ id: string; note: string; created_at: string }>;
};

export function Customer360Drawer({
  customerId,
  onClose,
}: {
  customerId: string | null;
  onClose: () => void;
}) {
  const { locale, tr } = useI18n();

  const q = useQuery({
    queryKey: ["admin", "customer-360", customerId],
    enabled: Boolean(customerId),
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("get_customer_360", {
        _customer_id: customerId,
      });
      if (error) throw error;
      return data as Customer360Data;
    },
  });

  const d = q.data;

  return (
    <Sheet open={Boolean(customerId)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>
            {d?.profile?.full_name || tr("Fiche client 360°", "ملف الحريف الشامل")}
          </SheetTitle>
        </SheetHeader>

        {q.isLoading && (
          <p className="py-8 text-center text-xs text-muted-foreground">
            {tr("Chargement…", "جاري التحميل…")}
          </p>
        )}

        {q.isError && (
          <p className="py-6 text-xs text-destructive">
            {tr("Accès refusé ou erreur de chargement.", "تعذر التحميل أو الصلاحية غير متوفرة.")}
          </p>
        )}

        {d && (
          <div className="mt-4 space-y-5 text-sm">
            {/* Summary KPIs */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border p-2.5">
                <p className="text-[11px] text-muted-foreground">
                  {tr("Total dépensé", "إجمالي الإنفاق")}
                </p>
                <p className="font-bold tabular-nums">
                  {formatTND(Number(d.stats?.total_spent_tnd ?? 0), locale)}
                </p>
              </div>
              <div className="rounded-lg border p-2.5">
                <p className="text-[11px] text-muted-foreground">{tr("Commandes", "الطلبات")}</p>
                <p className="font-bold tabular-nums">{d.stats?.order_count ?? 0}</p>
              </div>
              <div className="rounded-lg border p-2.5">
                <p className="text-[11px] text-muted-foreground">
                  {tr("Panier moyen", "متوسط السلة")}
                </p>
                <p className="font-bold tabular-nums">
                  {formatTND(Number(d.stats?.avg_basket_tnd ?? 0), locale)}
                </p>
              </div>
            </div>

            {/* Loyalty & B2B */}
            <div className="grid gap-2 sm:grid-cols-2">
              {d.loyalty && (
                <div className="rounded-lg border bg-muted/20 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Star className="h-3.5 w-3.5 text-amber-500" />
                    {tr("Fidélité", "الولاء")}
                  </p>
                  <p className="mt-1">
                    {d.loyalty.points_balance} {tr("points disponibles", "نقطة متاحة")} (
                    {d.loyalty.lifetime_points} {tr("cumulés", "إجمالي")})
                  </p>
                </div>
              )}
              {d.b2b_account && (
                <div className="rounded-lg border bg-muted/20 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Building2 className="h-3.5 w-3.5 text-[#154734]" />
                    {d.b2b_account.company_name} ({d.b2b_account.status})
                  </p>
                  <p className="mt-1">
                    {tr("Encours :", "المستخدم:")}{" "}
                    {formatTND(Number(d.b2b_account.credit_used_tnd), locale)} /{" "}
                    {formatTND(Number(d.b2b_account.credit_limit_tnd), locale)} (
                    {d.b2b_account.payment_terms_days} j)
                  </p>
                </div>
              )}
            </div>

            {/* Orders */}
            <section className="space-y-1.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-muted-foreground">
                <ShoppingBag className="h-3.5 w-3.5" />
                {tr("Commandes", "الطلبات")} ({d.orders.length})
              </h3>
              <div className="divide-y rounded-lg border">
                {d.orders.slice(0, 8).map((o) => (
                  <Link
                    key={o.id}
                    to="/admin/orders/$orderId"
                    params={{ orderId: o.id }}
                    onClick={onClose}
                    className="flex items-center justify-between px-3 py-2 text-xs hover:bg-muted/40"
                  >
                    <span className="font-semibold">{o.reference}</span>
                    <span>{formatDate(o.created_at, locale)}</span>
                    <Badge variant="outline">{o.status}</Badge>
                    <span className="font-semibold tabular-nums">
                      {formatTND(Number(o.total), locale)}
                    </span>
                  </Link>
                ))}
              </div>
            </section>

            {/* Returns & SAV */}
            {(d.returns.length > 0 || d.sav_repairs.length > 0) && (
              <section className="space-y-1.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-muted-foreground">
                  <Wrench className="h-3.5 w-3.5" />
                  {tr("Retours & SAV", "المرتجعات والصيانة")}
                </h3>
                <div className="divide-y rounded-lg border text-xs">
                  {d.returns.map((r) => (
                    <div key={r.id} className="flex items-center justify-between px-3 py-2">
                      <span className="flex items-center gap-1">
                        <RotateCcw className="h-3 w-3" /> {r.reason}
                      </span>
                      <Badge variant="outline">{r.status}</Badge>
                    </div>
                  ))}
                  {d.sav_repairs.map((s) => (
                    <Link
                      key={s.id}
                      to="/admin/reference-hub"
                      onClick={onClose}
                      className="flex items-center justify-between px-3 py-2 hover:bg-muted/40"
                    >
                      <span>
                        {s.ticket_number} · {s.product_name}
                      </span>
                      <Badge variant="outline">{s.status}</Badge>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Quotes */}
            {d.quotes.length > 0 && (
              <section className="space-y-1.5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase text-muted-foreground">
                  <FileText className="h-3.5 w-3.5" />
                  {tr("Devis", "عروض الأسعار")} ({d.quotes.length})
                </h3>
                <div className="divide-y rounded-lg border text-xs">
                  {d.quotes.map((qt) => (
                    <Link
                      key={qt.id}
                      to="/admin/reference-hub"
                      onClick={onClose}
                      className="flex items-center justify-between px-3 py-2 hover:bg-muted/40"
                    >
                      <span className="font-semibold">{qt.quote_number}</span>
                      <Badge variant="outline">{qt.status}</Badge>
                      <span className="tabular-nums">
                        {formatTND(Number(qt.total_tnd), locale)}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
