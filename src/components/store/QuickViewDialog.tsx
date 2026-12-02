import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Minus, Plus, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCart } from "@/lib/cart";
import { pickLocale, useI18n } from "@/lib/i18n";
import { productQuery, type PublicVariant } from "@/lib/shop.functions";
import { cn } from "@/lib/utils";
import { PriceTag, discountPercent } from "./PriceTag";

export function QuickViewDialog({
  slug,
  open,
  onOpenChange,
}: {
  slug: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { locale, tr } = useI18n();
  const cart = useCart();
  const q = useQuery({
    ...productQuery(slug ?? ""),
    enabled: open && !!slug,
  });
  const detail = q.data;
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (!detail) return;
    const first = detail.variants.find((v) => v.available > 0) ?? detail.variants[0];
    setSelected(first ? { ...first.options } : {});
    setQty(1);
  }, [detail]);

  const activeVariant: PublicVariant | undefined = detail
    ? (detail.variants.find((v) =>
        detail.axes.every((a) => !selected[a.id] || v.options[a.id] === selected[a.id]),
      ) ?? detail.variants[0])
    : undefined;

  const price = activeVariant?.price ?? detail?.product.price ?? 0;
  const promo = activeVariant ? activeVariant.promo_price : (detail?.product.promo_price ?? null);
  const off = discountPercent(price, promo);
  const available = activeVariant?.available ?? 0;
  const mainImage = detail?.images[0]?.url ?? null;

  function onAddToCart() {
    if (!detail || !activeVariant || available <= 0) return;
    cart.add(
      {
        variantId: activeVariant.id,
        productId: detail.product.id,
        slug: detail.product.slug,
        name_fr: detail.product.name_fr,
        name_ar: detail.product.name_ar,
        label_fr: activeVariant.label_fr,
        label_ar: activeVariant.label_ar,
        image: mainImage,
        unitPrice: activeVariant.promo_price ?? activeVariant.price,
      },
      qty,
    );
    toast.success(tr("Ajouté au panier", "أضيف إلى السلة"));
    onOpenChange(false);
    cart.openDrawer();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="animate-fade-slide max-w-2xl gap-0 overflow-hidden rounded-none p-0">
        {q.isLoading || !detail ? (
          <div className="flex h-72 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="grid sm:grid-cols-[260px_1fr]">
            <div className="relative aspect-[10/13] bg-[#f8f8f8] sm:aspect-auto sm:h-full">
              {mainImage ? (
                <img
                  src={mainImage}
                  alt={pickLocale(detail.product, "name", locale)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-4xl font-light text-muted-foreground">
                  {pickLocale(detail.product, "name", locale).charAt(0)}
                </div>
              )}
              {off > 0 && (
                <span className="absolute start-3 top-3 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#c42020]">
                  -{off}%
                </span>
              )}
            </div>
            <div className="flex flex-col p-5 sm:p-6">
              <DialogHeader className="text-start">
                {detail.product.brand && (
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#666666]">
                    {detail.product.brand}
                  </p>
                )}
                <DialogTitle className="text-lg font-light leading-snug text-black">
                  {pickLocale(detail.product, "name", locale)}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {tr("Aperçu rapide du produit", "معاينة سريعة للمنتج")}
                </DialogDescription>
              </DialogHeader>

              <div className="mt-3">
                <PriceTag price={price} promo={promo} size="md" />
              </div>

              {detail.axes.length > 0 && (
                <div className="mt-4 space-y-3">
                  {detail.axes.map((axis) => (
                    <div key={axis.id}>
                      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#222222]">
                        {pickLocale(axis, "name", locale)}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {axis.options.map((o) => {
                          const on = selected[axis.id] === o.id;
                          const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                          if (axis.type === "color") {
                            return (
                              <button
                                key={o.id}
                                type="button"
                                title={label}
                                aria-label={label}
                                onClick={() => setSelected((s) => ({ ...s, [axis.id]: o.id }))}
                                className={cn(
                                  "grid h-7 w-7 place-items-center rounded-full border-2",
                                  on ? "border-black" : "border-[#e5e5e5]",
                                )}
                              >
                                <span
                                  className="h-5 w-5 rounded-full border"
                                  style={{ backgroundColor: o.color_hex ?? undefined }}
                                />
                              </button>
                            );
                          }
                          return (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() => setSelected((s) => ({ ...s, [axis.id]: o.id }))}
                              className={cn(
                                "h-8 min-w-10 rounded-full border px-3 text-xs font-semibold transition",
                                on
                                  ? "border-black bg-black text-white"
                                  : "border-[#cfcfcf] bg-white text-[#222222] hover:border-black",
                              )}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <p className="mt-3 text-xs text-[#666666]">
                {available > 0
                  ? tr(`En stock (${available})`, `متوفر (${available})`)
                  : tr("Épuisé", "نفد المخزون")}
              </p>

              <div className="mt-auto space-y-2.5 pt-5">
                <div className="flex items-center gap-2">
                  <div className="flex h-10 items-center border border-[#cfcfcf]">
                    <button
                      type="button"
                      className="grid h-10 w-9 place-items-center hover:bg-[#f8f8f8]"
                      onClick={() => setQty((n) => Math.max(1, n - 1))}
                      aria-label="-"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-medium tabular-nums">{qty}</span>
                    <button
                      type="button"
                      className="grid h-10 w-9 place-items-center hover:bg-[#f8f8f8]"
                      onClick={() => setQty((n) => Math.min(Math.max(1, available), n + 1))}
                      aria-label="+"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <Button
                    type="button"
                    disabled={available <= 0}
                    onClick={onAddToCart}
                    className="btn-animation h-10 flex-1 rounded-none bg-black text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#1a1a1a]"
                  >
                    <ShoppingBag className="me-1.5 h-4 w-4" />
                    {tr("Ajouter au panier", "أضف إلى السلة")}
                  </Button>
                </div>
                <Link
                  to="/product/$slug"
                  params={{ slug: detail.product.slug }}
                  onClick={() => onOpenChange(false)}
                  className="block text-center text-xs font-medium text-[#222222] underline underline-offset-4 hover:text-black"
                >
                  {tr("Voir la fiche produit", "عرض صفحة المنتج")}
                </Link>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
