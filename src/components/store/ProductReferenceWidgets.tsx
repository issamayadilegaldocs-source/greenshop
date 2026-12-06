import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CreditCard, FileText, MapPin, ShieldCheck, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  computeExpressDispatchPromise,
  computeInstallmentSchedule,
} from "@/lib/commerce/reference-features";
import { getAppConfig } from "@/lib/config-center";
import { formatTND } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";

type StoreAvailRow = {
  warehouse_id: string;
  name_fr: string;
  name_ar: string | null;
  city: string;
  quantity: number;
  status: "in_stock" | "low_stock" | "order_48h" | "out_of_stock";
  dispatch_delay_fr: string;
  dispatch_delay_ar: string;
};

type InstallmentPartnerRow = {
  id: string;
  name: string;
  durations_months: number[];
  annual_rate_pct: number;
  min_amount_tnd: number;
  category_ids?: string[] | null;
  conditions_fr: string | null;
  conditions_ar: string | null;
};

/**
 * Storefront product page widgets for Lot 4 (F-51, F-53, F-54, F-55, F-60):
 * - F-53: Express 24h dispatch promise (Africa/Tunis cut-off)
 * - F-51: Per-store/warehouse availability (hidden unless features.pos_availability.enabled)
 * - F-54: Installment payment simulator (only partners with signed convention)
 * - F-55: Quick "Demander un devis" button
 * - F-60: Warranty badge + link to online SAV tracking
 */
export function ProductReferenceWidgets({
  productId,
  categoryId,
  priceTnd,
  warrantyText,
}: {
  productId: string;
  categoryId?: string | null;
  priceTnd: number;
  warrantyText?: string | null;
}) {
  const { tr, locale } = useI18n();
  const posCfg = getAppConfig("features.pos_availability");
  const expressCfg = getAppConfig("features.express_delivery");
  const instCfg = getAppConfig("features.installments");
  const quotesCfg = getAppConfig("features.quotes");
  const savCfg = getAppConfig("features.sav_warranty");

  const [selectedMonths, setSelectedMonths] = useState<number>(6);

  const availQ = useQuery({
    queryKey: ["public", "product-store-avail", productId],
    enabled: posCfg.enabled,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("get_product_store_availability", {
        _product_id: productId,
      });
      if (error) return [] as StoreAvailRow[];
      return (Array.isArray(data) ? data : []) as StoreAvailRow[];
    },
  });

  const partnersQ = useQuery({
    queryKey: ["public", "installment-partners"],
    enabled: instCfg.enabled && priceTnd >= instCfg.min_order_tnd,
    queryFn: async () => {
      // RLS ensures only active partners with has_signed_convention = true are returned (F-54).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("installment_partners")
        .select("*")
        .order("name");
      if (error) return [] as InstallmentPartnerRow[];
      return (data ?? []) as InstallmentPartnerRow[];
    },
  });

  const expressPromise = expressCfg.enabled
    ? computeExpressDispatchPromise({
        cutoffHourTunis: expressCfg.cutoff_hour_tunis,
        workingDays: expressCfg.working_days,
        mode: "express",
        baseFeeTnd: 7,
        expressSurchargeTnd: expressCfg.surcharge_tnd,
        subtotalTnd: priceTnd,
        expressFreeThresholdTnd: expressCfg.free_threshold_tnd,
      })
    : null;

  const eligiblePartners = (partnersQ.data ?? []).filter((p) => {
    if (priceTnd < Number(p.min_amount_tnd ?? 0)) return false;
    if (p.category_ids && p.category_ids.length > 0) {
      if (!categoryId || !p.category_ids.includes(categoryId)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-3 pt-2">
      {/* F-53: Express 24h dispatch promise */}
      {expressPromise && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <div>
            <p className="font-semibold">
              {tr("Expédié sous 24 h (Express disponible)", "شحن خلال 24 ساعة (توصيل سريع متاح)")}
            </p>
            <p className="text-emerald-800">
              {locale === "ar" ? expressPromise.promiseAr : expressPromise.promiseFr}
            </p>
          </div>
        </div>
      )}

      {/* F-51: Per-store / warehouse availability */}
      {posCfg.enabled && (availQ.data?.length ?? 0) > 0 && (
        <div className="space-y-2 rounded-xl border bg-card p-3.5 text-xs">
          <p className="flex items-center gap-1.5 font-semibold">
            <MapPin className="h-3.5 w-3.5 text-primary" />
            {tr("Disponibilité par point de vente", "التوفر حسب نقطة البيع")}
          </p>
          <ul className="divide-y">
            {availQ.data!.map((st) => (
              <li key={st.warehouse_id} className="flex items-center justify-between gap-2 py-1.5">
                <div>
                  <span className="font-medium">
                    {pickLocale(st as Record<string, unknown>, "name", locale)} ({st.city})
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    {locale === "ar" ? st.dispatch_delay_ar : st.dispatch_delay_fr}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    st.status === "in_stock"
                      ? "bg-emerald-100 text-emerald-800"
                      : st.status === "low_stock"
                        ? "bg-amber-100 text-amber-900"
                        : st.status === "order_48h"
                          ? "bg-sky-100 text-sky-900"
                          : "bg-red-100 text-red-800"
                  }`}
                >
                  {st.status === "in_stock"
                    ? tr("En stock", "متوفر")
                    : st.status === "low_stock"
                      ? tr("Stock limité", "كمية محدودة")
                      : st.status === "order_48h"
                        ? tr("Commande 48 h", "طلب خلال 48 ساعة")
                        : tr("Épuisé", "نفد المخزون")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* F-54: Installment payment simulator (only signed partners) */}
      {instCfg.enabled && eligiblePartners.length > 0 && (
        <div className="space-y-2.5 rounded-xl border bg-card p-3.5 text-xs">
          <p className="flex items-center gap-1.5 font-semibold">
            <CreditCard className="h-3.5 w-3.5 text-primary" />
            {tr("Paiement en plusieurs fois (partenaires agréés)", "الدفع بالتقسيط")}
          </p>
          {eligiblePartners.map((p) => {
            const durations = p.durations_months?.length ? p.durations_months : [3, 6, 9, 12];
            const activeM = durations.includes(selectedMonths) ? selectedMonths : durations[0]!;
            const sched = computeInstallmentSchedule({
              priceTnd,
              months: activeM,
              annualRatePct: Number(p.annual_rate_pct),
            });
            return (
              <div key={p.id} className="space-y-1.5 rounded-lg bg-muted/40 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-semibold">{p.name}</span>
                  <div className="flex gap-1">
                    {durations.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSelectedMonths(m)}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          activeM === m
                            ? "bg-primary text-primary-foreground"
                            : "bg-background border"
                        }`}
                      >
                        {m} {tr("mois", "أشهر")}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="font-medium text-foreground">
                  {formatTND(sched.monthlyTnd, locale)} / {tr("mois", "شهر")} ·{" "}
                  <span className="text-muted-foreground">
                    {tr("Total :", "المجموع:")} {formatTND(sched.totalTnd, locale)}
                  </span>
                </p>
                {(locale === "ar" ? p.conditions_ar || p.conditions_fr : p.conditions_fr) && (
                  <p className="text-[11px] text-muted-foreground">
                    {locale === "ar" ? p.conditions_ar || p.conditions_fr : p.conditions_fr}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* F-60 & F-55: Warranty badge + Quote request link */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3.5 py-2.5 text-xs">
        {savCfg.enabled && (
          <Link to="/sav" className="inline-flex items-center gap-1.5 font-medium hover:underline">
            <ShieldCheck className="h-4 w-4 text-primary" />
            {warrantyText?.trim()
              ? warrantyText
              : tr(
                  `Garantie ${savCfg.default_warranty_months} mois · Suivi SAV en ligne`,
                  `ضمان ${savCfg.default_warranty_months} شهراً · متابعة الصيانة`,
                )}
          </Link>
        )}
        {quotesCfg.enabled && (
          <Button asChild size="sm" variant="outline" className="h-7 text-xs">
            <Link to="/devis">
              <FileText className="me-1 h-3.5 w-3.5" />
              {tr("Demander un devis", "طلب عرض سعر")}
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
