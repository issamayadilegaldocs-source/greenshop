import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Heart, Loader2, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountShell } from "@/components/store/AccountShell";
import { ProductGrid } from "@/components/store/ProductCard";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { getProductsByIds } from "@/lib/catalog.functions";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/wishlist")({
  head: () => ({
    meta: [
      { title: "Mes favoris — Maison Noura" },
      {
        name: "description",
        content: "Retrouvez vos articles favoris sauvegardés chez Maison Noura.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WishlistPage,
});

function WishlistPage() {
  const { tr } = useI18n();
  const wishlist = useWishlist();
  const cart = useCart();
  const [addingAll, setAddingAll] = useState(false);

  const q = useQuery({
    queryKey: ["public", "wishlist-products", wishlist.ids],
    enabled: wishlist.ids.length > 0,
    queryFn: () => getProductsByIds({ data: { ids: wishlist.ids } }),
  });

  const inStockProducts = (q.data ?? []).filter((p) => p.in_stock);

  async function addAllToCart() {
    if (!inStockProducts.length) return;
    setAddingAll(true);
    try {
      const productIds = inStockProducts.map((p) => p.id);
      const { data: variants, error } = await supabase
        .from("product_variants")
        .select("id, product_id, price, promo_price, is_active, inventory(available)")
        .in("product_id", productIds)
        .eq("is_active", true);
      if (error) throw error;

      const byProduct = new Map<
        string,
        { id: string; price: number | null; promo_price: number | null; available: number }
      >();
      for (const v of (variants ?? []) as unknown as {
        id: string;
        product_id: string;
        price: number | null;
        promo_price: number | null;
        inventory: { available: number } | { available: number }[] | null;
      }[]) {
        const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
        const avail = inv?.available ?? 0;
        if (avail > 0 && !byProduct.has(v.product_id)) {
          byProduct.set(v.product_id, {
            id: v.id,
            price: v.price,
            promo_price: v.promo_price,
            available: avail,
          });
        }
      }

      let added = 0;
      for (const p of inStockProducts) {
        const chosen = byProduct.get(p.id);
        if (!chosen) continue;
        cart.add(
          {
            variantId: chosen.id,
            productId: p.id,
            slug: p.slug,
            name_fr: p.name_fr,
            name_ar: p.name_ar,
            label_fr: "",
            label_ar: "",
            image: p.image,
            unitPrice: chosen.promo_price ?? chosen.price ?? p.promo_price ?? p.price,
          },
          1,
        );
        added++;
      }

      if (added > 0) {
        toast.success(
          tr(`${added} article(s) ajouté(s) au panier !`, `تمت إضافة ${added} منتج إلى السلة!`),
        );
        cart.openDrawer();
      } else {
        toast.info(tr("Aucun article disponible en stock.", "لا توجد منتجات متوفرة حالياً."));
      }
    } catch {
      toast.error(tr("Impossible d'ajouter les favoris au panier.", "تعذّرت إضافة المفضلة للسلة."));
    } finally {
      setAddingAll(false);
    }
  }

  return (
    <AccountShell active="wishlist">
      <div className="space-y-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div>
            <h1 className="flex items-center gap-2.5 text-xl font-semibold text-black">
              <Heart className="h-5 w-5 fill-[#c42020] text-[#c42020]" />
              {tr("Mes favoris", "المفضلة")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {tr(`${wishlist.count} article(s) enregistré(s)`, `${wishlist.count} منتج محفوظ`)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {inStockProducts.length > 0 && (
              <Button
                type="button"
                size="sm"
                disabled={addingAll}
                onClick={() => void addAllToCart()}
                className="rounded-lg bg-[#154734] text-white hover:bg-[#103829]"
              >
                {addingAll ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShoppingBag className="h-4 w-4" />
                )}
                {tr(
                  `Tout ajouter au panier (${inStockProducts.length})`,
                  `إضافة الكل للسلة (${inStockProducts.length})`,
                )}
              </Button>
            )}
            <Button asChild variant="outline" size="sm" className="rounded-lg">
              <Link to="/shop">{tr("Continuer mes achats", "مواصلة التسوق")}</Link>
            </Button>
          </div>
        </div>

        {wishlist.ids.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
            <Heart className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-lg font-medium">
              {tr("Votre liste de favoris est vide", "قائمة المفضلة فارغة")}
            </p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {tr(
                "Cliquez sur le cœur sur n'importe quel produit pour le retrouver facilement ici.",
                "انقر على أيقونة القلب على أي منتج لحفظه والعودة إليه بسهولة.",
              )}
            </p>
            <Button asChild className="mt-2 rounded-lg">
              <Link to="/shop">{tr("Découvrir la boutique", "تصفح المتجر")}</Link>
            </Button>
          </div>
        ) : q.isLoading ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {Array.from({ length: Math.min(4, wishlist.ids.length) }).map((_, i) => (
              <Skeleton key={i} className="aspect-[3/4] rounded-xl" />
            ))}
          </div>
        ) : (
          <ProductGrid products={q.data ?? []} />
        )}
      </div>
    </AccountShell>
  );
}
