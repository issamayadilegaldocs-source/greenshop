import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { useI18n } from "@/lib/i18n";
import { productQuery } from "@/lib/shop.functions";
import { isSizeAxis } from "@/lib/size-memory";
import { cn } from "@/lib/utils";

/** Hover panel on a product card: pick a size, add to cart without opening the product. */
export function QuickSizes({ slug, onNeedOptions }: { slug: string; onNeedOptions: () => void }) {
  const { tr, locale } = useI18n();
  const cart = useCart();
  const { data } = useQuery(productQuery(slug));
  const axis = data?.axes.find(isSizeAxis);
  if (!data || !axis) return null;
  // Another real choice (colour…) exists: never guess it, hand over to the quick view.
  const ambiguous = data.axes.some((a) => a.id !== axis.id && a.options.length > 1);

  function pick(e: React.MouseEvent, optionId: string) {
    e.preventDefault();
    e.stopPropagation();
    if (ambiguous) return onNeedOptions();
    const v = data!.variants.find((x) => x.options[axis!.id] === optionId && x.available > 0);
    if (!v) return;
    cart.add(
      {
        variantId: v.id,
        productId: data!.product.id,
        slug: data!.product.slug,
        name_fr: data!.product.name_fr,
        name_ar: data!.product.name_ar,
        label_fr: v.label_fr,
        label_ar: v.label_ar,
        image: data!.images[0]?.url ?? null,
        unitPrice: v.promo_price ?? v.price,
      },
      1,
    );
    toast.success(tr("Ajouté au panier", "أضيف إلى السلة"));
    cart.openDrawer();
  }

  return (
    <div
      className="absolute inset-x-2 bottom-2 z-10 bg-white p-2.5 shadow-md"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <p className="text-[11px] font-semibold text-black">
        {tr("Ajout rapide — choisir la taille", "إضافة سريعة — اختر المقاس")}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {axis.options.map((o) => {
          const inStock = data.variants.some((v) => v.options[axis.id] === o.id && v.available > 0);
          return (
            <button
              key={o.id}
              type="button"
              disabled={!inStock}
              onClick={(e) => pick(e, o.id)}
              className={cn(
                "h-9 min-w-10 border px-2 text-xs font-semibold",
                inStock
                  ? "border-[#cccccc] text-black hover:border-black hover:bg-black hover:text-white"
                  : "border-dashed border-[#cccccc] text-[#999999] line-through",
              )}
            >
              {(locale === "ar" && o.label_ar) || o.label_fr || o.value}
            </button>
          );
        })}
      </div>
    </div>
  );
}
