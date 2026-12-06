import { useQuery } from "@tanstack/react-query";
import { Package, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart";
import { formatTND } from "@/lib/format";
import { pickLocale, useI18n } from "@/lib/i18n";

type BundleComponent = {
  product_id: string;
  slug: string;
  name_fr: string;
  name_ar: string;
  price: number;
  variant_id: string | null;
  available: number;
};

type PublicBundle = {
  id: string;
  name_fr: string;
  name_ar: string;
  description_fr: string | null;
  bundle_price_tnd: number;
  compare_price_tnd: number;
  in_stock: boolean;
  components: BundleComponent[];
};

export function ProductBundlesBlock({ productId }: { productId?: string | null }) {
  const { locale, tr } = useI18n();
  const cart = useCart();

  const q = useQuery({
    queryKey: ["public", "product-bundles", productId ?? "all"],
    staleTime: 60_000,
    queryFn: async (): Promise<PublicBundle[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("get_product_bundles_for_product", {
        _product_id: productId ?? null,
      });
      if (error || !Array.isArray(data)) return [];
      return data as PublicBundle[];
    },
  });

  const bundles = q.data ?? [];
  if (bundles.length === 0) return null;

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <Package className="h-4 w-4 text-[#154734]" />
        {tr("Packs avantageux", "باقات اقتصادية")}
      </p>
      <div className="space-y-3">
        {bundles.map((b) => {
          const savings = Math.max(0, Number(b.compare_price_tnd) - Number(b.bundle_price_tnd));
          return (
            <div key={b.id} className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  {pickLocale(b as Record<string, unknown>, "name", locale)}
                </p>
                <div className="flex items-center gap-2">
                  {savings > 0 && (
                    <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      {tr("Économie", "وفّر")} {formatTND(savings, locale)}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground line-through">
                    {formatTND(Number(b.compare_price_tnd), locale)}
                  </span>
                  <span className="font-bold text-[#154734]">
                    {formatTND(Number(b.bundle_price_tnd), locale)}
                  </span>
                </div>
              </div>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {b.components.map((c) => (
                  <li key={c.product_id} className="flex justify-between">
                    <span>• {pickLocale(c as Record<string, unknown>, "name", locale)}</span>
                    {c.available <= 0 && (
                      <span className="font-medium text-destructive">
                        {tr("Épuisé", "نفد المخزون")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <div className="pt-1">
                {b.in_stock ? (
                  <Button
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={() => {
                      const comps = b.components.filter((c) => Boolean(c.variant_id));
                      if (comps.length === 0) return;
                      cart.addBundle(
                        {
                          bundleId: b.id,
                          name_fr: b.name_fr,
                          name_ar: b.name_ar,
                          bundlePrice: Number(b.bundle_price_tnd),
                          comparePrice: Number(b.compare_price_tnd),
                          components: comps.map((c) => ({
                            variantId: c.variant_id!,
                            productId: c.product_id,
                            slug: c.slug,
                            name_fr: c.name_fr,
                            name_ar: c.name_ar,
                            label_fr: b.name_fr,
                            label_ar: b.name_ar,
                            image: null,
                            unitPrice: Number(c.price),
                            componentQty: 1,
                          })),
                        },
                        1,
                      );
                      toast.success(tr("Pack ajouté au panier", "تمت إضافة الباقة إلى السلة"));
                    }}
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    {tr("Ajouter le pack au panier", "إضافة الباقة إلى السلة")}
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" className="w-full" disabled>
                    {tr("Indisponible (composant en rupture)", "غير متوفر حالياً")}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
