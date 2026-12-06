import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Flame } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getAppConfig } from "@/lib/config-center";
import { formatTND } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";
import { useTrackingConsent } from "./TrackingConsent";

type TrendingItem = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string;
  price: number;
  promo_price: number | null;
  image: string | null;
  recent_units: number;
};

/** B6: Public 7-day Trending block driven by app_settings('storefront.trending_block'). */
export function TrendingProductsBlock() {
  const { locale, tr } = useI18n();
  const consent = useTrackingConsent();
  const cfg = getAppConfig("storefront.trending_block");

  const q = useQuery({
    queryKey: ["public", "trending-products", cfg.days, cfg.limit],
    enabled: cfg.enabled,
    staleTime: 120_000,
    queryFn: async (): Promise<TrendingItem[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("get_trending_products", {
        _days: cfg.days,
        _limit: cfg.limit,
      });
      if (error || !Array.isArray(data)) return [];
      return data as TrendingItem[];
    },
  });

  const items = q.data ?? [];
  if (!cfg.enabled || items.length === 0) return null;

  const trackClick = (productId: string) => {
    if (consent !== "yes") return;
    // Fire-and-forget in background without blocking navigation
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    void (supabase as any).rpc("record_recommendation_event", {
      _block_key: "home_trends",
      _event_type: "click",
      _consented: true,
      _product_id: productId,
      _revenue_tnd: 0,
    });
  };

  return (
    <section className="mx-auto max-w-[1400px] px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Flame className="h-5 w-5 text-orange-500" />
          {tr("Tendances du moment", "الأكثر رواجاً الآن")}
        </h2>
        <Link to="/shop" className="text-xs font-semibold underline underline-offset-4">
          {tr("Tout voir", "عرض الكل")}
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((p) => (
          <Link
            key={p.id}
            to="/product/$slug"
            params={{ slug: p.slug }}
            onClick={() => trackClick(p.id)}
            className="group flex flex-col gap-2 rounded-xl border bg-white p-2.5 transition hover:shadow-sm"
          >
            <div className="aspect-[10/13] overflow-hidden rounded-lg bg-[#f8f8f8]">
              {p.image && (
                <img
                  src={p.image}
                  alt={pickLocale(p as Record<string, unknown>, "name", locale)}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              )}
            </div>
            <p className="line-clamp-2 text-xs font-medium text-foreground">
              {pickLocale(p as Record<string, unknown>, "name", locale)}
            </p>
            <p className="mt-auto text-sm font-bold text-[#154734] tabular-nums">
              {formatTND(Number(p.promo_price ?? p.price), locale)}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
