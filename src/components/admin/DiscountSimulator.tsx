import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/admin/AdminShell";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { formatTND } from "@/lib/format";
import { getAppConfig } from "@/lib/config-center";
import { simulateDiscount } from "@/lib/growth/discount-simulation";
import { useI18n } from "@/lib/i18n";

/** Read only: shows what a discount would do to margins before anyone creates it. */
export function DiscountSimulator() {
  const { tr, locale } = useI18n();
  const limit = Math.max(100, Number(getAppConfig("reports.max_rows")) || 1000);
  const [pct, setPct] = useState(15);
  const [category, setCategory] = useState("");
  const q = useQuery({
    queryKey: ["admin", "discount-simulation", limit],
    queryFn: async () => {
      const [variants, costs, floor, categories] = await Promise.all([
        supabase
          .from("product_variants")
          .select(
            "id, sku, price, promo_price, products!inner(category_id, status, price, promo_price)",
          )
          .eq("is_active", true)
          .eq("products.status", "published")
          .limit(limit),
        supabase.from("variant_costs").select("variant_id, cost").limit(5000),
        supabase.from("price_floor_settings").select("margin_pct").single(),
        supabase.from("categories").select("id, name_fr, name_ar").order("name_fr"),
      ]);
      const error = variants.error ?? costs.error ?? floor.error ?? categories.error;
      if (error) throw error;
      const cost = new Map(costs.data!.map((c) => [c.variant_id, Number(c.cost)]));
      return {
        floorPct: Number(floor.data!.margin_pct),
        categories: categories.data!,
        variants: variants.data!.map((v) => ({
          sku: v.sku,
          category: v.products.category_id,
          price: Number(v.promo_price ?? v.price ?? v.products.promo_price ?? v.products.price),
          cost: cost.get(v.id) ?? 0,
        })),
      };
    },
  });
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return null;
  const r = simulateDiscount(
    q.data.variants.filter((v) => !category || v.category === category),
    pct,
    q.data.floorPct,
  );
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          {tr("Remise %", "التخفيض %")}
          <Input
            type="number"
            min={0}
            max={90}
            className="w-20"
            value={pct}
            onChange={(e) => setPct(Math.min(90, Math.max(0, Number(e.target.value))))}
          />
        </label>
        <select
          className="h-9 rounded-md border bg-background px-2"
          value={category}
          aria-label={tr("Catégorie", "الصنف")}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">{tr("Toutes les catégories", "كل الأصناف")}</option>
          {q.data.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {locale === "ar" ? c.name_ar : c.name_fr}
            </option>
          ))}
        </select>
      </div>
      <p className="tabular-nums">
        {tr("Marge brute moyenne", "متوسط الهامش")} : {r.marginBefore.toFixed(1)} % →{" "}
        <b>{r.marginAfter.toFixed(1)} %</b> · {r.counted} {tr("variantes", "متغير")} ·{" "}
        {r.belowFloor.length} {tr("sous le seuil", "دون الحد")} ({q.data.floorPct} %) · {r.atLoss}{" "}
        {tr("à perte", "بخسارة")}
      </p>
      {r.unknownCost > 0 && (
        <p className="text-muted-foreground">
          {r.unknownCost} {tr("variantes sans coût, non comptées.", "متغير بدون تكلفة، غير محتسب.")}
        </p>
      )}
      <ul className="divide-y">
        {r.belowFloor.slice(0, 30).map((v) => (
          <li key={v.sku} className="flex flex-wrap justify-between gap-2 py-1.5">
            <span dir="ltr">{v.sku}</span>
            <span className={v.margin < 0 ? "text-destructive" : ""}>
              {formatTND(v.sale, locale)} · {tr("coût", "التكلفة")} {formatTND(v.cost, locale)}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {tr(
          "Indicatif : hors livraison, taxes et cumul avec d'autres avantages.",
          "تقديري: دون التوصيل والأداءات والامتيازات الأخرى.",
        )}
        {q.data.variants.length === limit &&
          ` ${tr(`${limit} variantes au maximum.`, `${limit} متغير كحد أقصى.`)}`}
      </p>
    </div>
  );
}
