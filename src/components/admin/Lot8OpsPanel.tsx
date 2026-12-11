import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, RefreshCw, ShieldAlert, Truck, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatTND } from "@/lib/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;
const tbl = (name: string) => sb.from(name);

export function Lot8OpsPanel() {
  const { locale, tr } = useI18n();
  const qc = useQueryClient();

  const approvalsQ = useQuery({
    queryKey: ["admin", "price-floor-approvals"],
    queryFn: async () => {
      const { data, error } = await tbl("price_floor_approvals")
        .select("*, products(name_fr), product_variants(sku), profiles:requested_by(full_name)")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as Array<{
        id: string;
        product_id: string;
        variant_id?: string | null;
        field?: string;
        requested_price: number;
        floor_price: number;
        reason: string;
        status: string;
        created_at: string;
        products?: { name_fr?: string } | null;
        product_variants?: { sku?: string } | null;
        profiles?: { full_name?: string } | null;
      }>;
    },
  });

  const reportQ = useQuery({
    queryKey: ["admin", "partner-performance-30d"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("get_partner_performance_report", { _days: 30 });
      if (error) throw error;
      return data as {
        carriers: Array<{
          carrier_code: string;
          carrier_name: string;
          total_shipments: number;
          delivered: number;
          returned: number;
          delivery_rate_pct: number;
        }>;
        suppliers: Array<{
          supplier_id: string;
          supplier_name: string;
          purchase_orders: number;
          total_purchased_tnd: number;
        }>;
      };
    },
  });

  const failuresQ = useQuery({
    queryKey: ["admin", "carrier-sync-failures"],
    queryFn: async () => {
      const { data, error } = await tbl("carrier_sync_failures")
        .select("*")
        .neq("status", "resolved")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as Array<{
        id: string;
        carrier_code: string;
        operation: string;
        error_message: string;
        attempts: number;
        status: string;
      }>;
    },
  });

  const reviewMut = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await sb.rpc("review_price_floor_approval", {
        _approval_id: id,
        _approve: approve,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Décision enregistrée", "تم تسجيل القرار"));
      void qc.invalidateQueries({ queryKey: ["admin", "price-floor-approvals"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  const replayMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await sb.rpc("record_carrier_failure_replay", {
        _failure_id: id,
        _success: true,
        _error: null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(tr("Événement transporteur rejoué et résolu", "تمت إعادة المحاولة وحل الخطأ"));
      void qc.invalidateQueries({ queryKey: ["admin", "carrier-sync-failures"] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            {tr("Demandes d'approbation sous prix plancher", "طلبات الموافقة تحت السعر الأدنى")}
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y text-sm">
          {(approvalsQ.data ?? []).length === 0 ? (
            <p className="py-3 text-xs text-muted-foreground">
              {tr("Aucune demande en attente.", "لا توجد طلبات معلقة.")}
            </p>
          ) : (
            (approvalsQ.data ?? []).map((a) => {
              const gapPct =
                Number(a.floor_price) > 0
                  ? Math.round(
                      ((Number(a.requested_price) - Number(a.floor_price)) /
                        Number(a.floor_price)) *
                        100,
                    )
                  : 0;
              return (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      {a.products?.name_fr ?? a.product_id}
                      {a.product_variants?.sku ? ` · ${a.product_variants.sku}` : ""}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        (
                        {a.field === "promo_price"
                          ? tr("Prix promo", "سعر العرض")
                          : tr("Prix", "السعر")}
                        )
                      </span>
                    </p>
                    <p className="text-xs">
                      {formatTND(Number(a.requested_price), locale)}{" "}
                      <span className="text-muted-foreground">
                        ({tr("minimum", "الأدنى")} {formatTND(Number(a.floor_price), locale)} ·{" "}
                        {gapPct}%)
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {a.reason}
                      {a.profiles?.full_name ? ` — ${a.profiles.full_name}` : ""} ·{" "}
                      {new Date(a.created_at).toLocaleDateString(
                        locale === "ar" ? "ar-TN" : "fr-TN",
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{a.status}</Badge>
                    {a.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => reviewMut.mutate({ id: a.id, approve: true })}
                        >
                          <Check className="me-1 h-3.5 w-3.5" />
                          {tr("Valider", "موافقة")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => reviewMut.mutate({ id: a.id, approve: false })}
                        >
                          <X className="me-1 h-3.5 w-3.5" />
                          {tr("Refuser", "رفض")}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Truck className="h-4 w-4 text-[#154734]" />
            {tr(
              "Performance partenaires (30 jours) & file transporteurs",
              "أداء الشركاء (30 يوماً)",
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
              {tr("Transporteurs", "شركات التوصيل")}
            </p>
            <div className="divide-y rounded-lg border">
              {(reportQ.data?.carriers ?? []).map((c) => (
                <div
                  key={c.carrier_code}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <span className="font-medium">{c.carrier_name}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {c.delivered}/{c.total_shipments} {tr("livrés", "تم تسليمها")} (
                    {c.delivery_rate_pct}%) · {c.returned} {tr("retours", "مرتجع")}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {(failuresQ.data ?? []).length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-destructive">
                {tr("File d'échecs API transporteurs", "أخطاء ربط شركات التوصيل")}
              </p>
              <div className="divide-y rounded-lg border">
                {(failuresQ.data ?? []).map((f) => (
                  <div
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium">
                        {f.carrier_code} · {f.operation} ({f.attempts}x)
                      </p>
                      <p className="text-muted-foreground">{f.error_message}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => replayMut.mutate(f.id)}>
                      <RefreshCw className="me-1 h-3.5 w-3.5" />
                      {tr("Rejouer", "إعادة المحاولة")}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
