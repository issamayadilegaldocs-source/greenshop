import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StoreLayout } from "@/components/store/StoreLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import { RETURN_STATUS_LABELS, type ReturnStatus } from "@/lib/orders";

export const Route = createFileRoute("/_authenticated/my-returns")({
  head: () => ({
    meta: [
      { title: "Mes retours — Maison Noura" },
      {
        name: "description",
        content: "Suivez vos demandes de retour et remboursements Maison Noura.",
      },
      { property: "og:title", content: "Mes retours — Maison Noura" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MyReturnsPage,
});

type ClientReturnRow = {
  id: string;
  reference: string;
  order_id: string;
  status: ReturnStatus;
  resolution_type?: "refund" | "exchange" | null;
  exchange_note?: string | null;
  exchange_order_id?: string | null;
  reason: string;
  description: string | null;
  admin_note: string | null;
  refund_amount: number;
  created_at: string;
  processed_at: string | null;
  orders: { reference: string; total: number } | null;
  exchange_order?: { reference: string; phone?: string | null } | null;
  return_items: {
    id: string;
    quantity: number;
    condition: string | null;
    processed_at: string | null;
    order_items: {
      product_name: string;
      variant_label: string | null;
      unit_price: number;
      image_url: string | null;
    } | null;
  }[];
  return_status_history: {
    id: string;
    from_status: ReturnStatus | null;
    to_status: ReturnStatus;
    note: string | null;
    created_at: string;
  }[];
};

const CONDITION_LABELS: Record<string, [string, string]> = {
  resalable: ["Remis en stock", "معاد للمخزون"],
  damaged: ["Endommagé", "تالف"],
  unsellable: ["Non revendable", "غير قابل للبيع"],
};

function returnBadgeClass(status: ReturnStatus): string {
  switch (status) {
    case "requested":
      return "bg-amber-100 text-amber-900 hover:bg-amber-100";
    case "approved":
    case "received":
      return "bg-sky-100 text-sky-900 hover:bg-sky-100";
    case "processed":
      return "bg-emerald-100 text-emerald-900 hover:bg-emerald-100";
    case "rejected":
      return "bg-rose-100 text-rose-900 hover:bg-rose-100";
    default:
      return "";
  }
}

function MyReturnsPage() {
  const { t, tr, locale } = useI18n();
  const { user } = useAuth();

  const returnsQ = useQuery({
    queryKey: ["my-returns", user?.id],
    enabled: !!user,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("returns")
        .select(
          `id, reference, order_id, status, resolution_type, exchange_note, exchange_order_id, reason, description, admin_note, refund_amount, created_at, processed_at,
           orders!returns_order_id_fkey(reference, total),
           exchange_order:orders!returns_exchange_order_id_fkey(reference, phone),
           return_items(id, quantity, condition, processed_at, order_items(product_name, variant_label, unit_price, image_url)),
           return_status_history(id, from_status, to_status, note, created_at)`,
        )
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ClientReturnRow[];
    },
  });

  return (
    <StoreLayout>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">{tr("Mes retours", "مرتجعاتي")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {tr(
                "Suivez l'avancement de vos demandes de retour et remboursements.",
                "تابعوا حالة طلبات الإرجاع والمبالغ المستردة.",
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/my-orders">
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                {t("account.orders")}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/track-order">{t("nav.track")}</Link>
            </Button>
          </div>
        </div>

        {returnsQ.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
          </div>
        ) : returnsQ.isError ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm">
            <p className="font-medium text-destructive">{dbErrorMessage(returnsQ.error)}</p>
            <Button
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => void returnsQ.refetch()}
            >
              {t("common.retry")}
            </Button>
          </div>
        ) : !returnsQ.data?.length ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
            <RotateCcw className="h-8 w-8 text-muted-foreground" />
            <p className="mt-3 font-medium">
              {tr("Vous n'avez aucune demande de retour.", "لا توجد لديكم طلبات إرجاع حالياً.")}
            </p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              {tr(
                "Pour retourner un article d'une commande livrée, ouvrez « Mes commandes » et cliquez sur « Demander un retour ».",
                "لإرجاع منتج من طلب مسلّم، افتح «طلباتي» واضغط على «طلب إرجاع».",
              )}
            </p>
            <Button asChild className="mt-4">
              <Link to="/my-orders">{t("account.orders")}</Link>
            </Button>
          </div>
        ) : (
          <ul className="space-y-4">
            {returnsQ.data.map((ret) => {
              const history = [...(ret.return_status_history ?? [])].sort(
                (a, b) => +new Date(a.created_at) - +new Date(b.created_at),
              );
              return (
                <li key={ret.id} className="rounded-2xl border bg-card p-5 shadow-card space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-primary">
                          {ret.reference}
                        </span>
                        <Badge className={`border-0 font-medium ${returnBadgeClass(ret.status)}`}>
                          {tr(
                            RETURN_STATUS_LABELS[ret.status][0],
                            RETURN_STATUS_LABELS[ret.status][1],
                          )}
                        </Badge>
                        {ret.resolution_type === "exchange" && (
                          <Badge className="border-0 bg-violet-100 text-violet-900 hover:bg-violet-100">
                            {tr("Échange", "استبدال")}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDate(ret.created_at, locale, true)}
                        {ret.orders?.reference
                          ? ` · ${tr("Commande", "طلب")}: ${ret.orders.reference}`
                          : ""}
                      </p>
                      <p className="mt-2 text-sm font-medium">{ret.reason}</p>
                      {ret.exchange_note && (
                        <p className="mt-1 rounded-lg bg-violet-50 px-2.5 py-1.5 text-xs text-violet-900 dark:bg-violet-950/30 dark:text-violet-200">
                          <strong>{tr("Échange souhaité :", "الاستبدال المطلوب:")}</strong>{" "}
                          {ret.exchange_note}
                        </p>
                      )}
                      {ret.exchange_order?.reference && (
                        <p className="mt-1 text-xs text-primary">
                          {tr("Commande d'échange :", "طلب الاستبدال:")}{" "}
                          <Link
                            to="/track-order"
                            search={{
                              ref: ret.exchange_order.reference,
                              phone: ret.exchange_order.phone ?? "",
                            }}
                            className="font-mono font-semibold underline"
                          >
                            {ret.exchange_order.reference}
                          </Link>
                        </p>
                      )}
                      {ret.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{ret.description}</p>
                      )}
                      {ret.admin_note && (
                        <p className="mt-1.5 rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs">
                          <strong>{tr("Note équipe :", "ملاحظة الفريق:")}</strong> {ret.admin_note}
                        </p>
                      )}
                    </div>
                    {ret.refund_amount > 0 && (
                      <div className="text-end">
                        <p className="text-xs text-muted-foreground">
                          {tr("Montant remboursé / crédité", "المبلغ المسترجع")}
                        </p>
                        <p className="text-lg font-bold text-emerald-700">
                          {formatTND(ret.refund_amount, locale)}
                        </p>
                      </div>
                    )}
                  </div>

                  {ret.return_items?.length > 0 && (
                    <ul className="divide-y rounded-xl border bg-muted/20">
                      {ret.return_items.map((ri) => {
                        const condLabel = ri.condition
                          ? (CONDITION_LABELS[ri.condition] ?? [ri.condition, ri.condition])
                          : null;
                        return (
                          <li key={ri.id} className="flex items-center gap-3 px-3 py-2 text-xs">
                            {ri.order_items?.image_url ? (
                              <img
                                src={ri.order_items.image_url}
                                alt=""
                                className="h-10 w-10 shrink-0 rounded-lg object-cover"
                              />
                            ) : (
                              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                                —
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium">
                                {ri.order_items?.product_name ?? tr("Article", "منتج")}
                              </p>
                              <p className="text-muted-foreground">
                                {ri.order_items?.variant_label
                                  ? `${ri.order_items.variant_label} · `
                                  : ""}
                                ×{ri.quantity}
                              </p>
                            </div>
                            {condLabel && (
                              <Badge variant="outline" className="text-[10px]">
                                {tr(condLabel[0], condLabel[1])}
                              </Badge>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {history.length > 0 && (
                    <div className="border-t pt-3">
                      <p className="mb-2 text-xs font-semibold text-muted-foreground">
                        {tr("Suivi du retour", "مسار الإرجاع")}
                      </p>
                      <ol className="space-y-1.5 text-xs">
                        {history.map((h) => (
                          <li key={h.id} className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant="secondary"
                              className={`border-0 text-[10px] ${returnBadgeClass(h.to_status)}`}
                            >
                              {tr(
                                RETURN_STATUS_LABELS[h.to_status][0],
                                RETURN_STATUS_LABELS[h.to_status][1],
                              )}
                            </Badge>
                            <span className="text-muted-foreground">
                              {formatDate(h.created_at, locale, true)}
                            </span>
                            {h.note && <span className="text-foreground">· {h.note}</span>}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </StoreLayout>
  );
}
