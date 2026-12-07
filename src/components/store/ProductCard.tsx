import { Link } from "@tanstack/react-router";
import { Heart, Plus, Star } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { ProductCardData } from "@/lib/shop.functions";
import { pickLocale, useI18n } from "@/lib/i18n";
import { useWishlist } from "@/lib/wishlist";
import { useB2bPricing } from "@/lib/commerce/use-b2b-pricing";
import { formatPromoBadge } from "@/lib/commerce/reference-features";
import {
  buildResponsiveSrcSet,
  buildTransformedImageUrl,
  getConfiguredImageCdnProvider,
} from "@/lib/image-transform";
import { cn } from "@/lib/utils";
import { PriceTag, discountPercent } from "./PriceTag";
import { QuickViewDialog } from "./QuickViewDialog";
import { QuickSizes } from "./QuickSizes";
import { tilt } from "./tilt";

/** Serve a lighter rendition for grid cards via configured CDN provider (NF-18) or Pexels fallback. */
const thumb = (url: string, w = 520) => {
  const provider = getConfiguredImageCdnProvider();
  if (provider !== "none") return buildTransformedImageUrl(url, { width: w, provider });
  return url.replace("w=900", `w=${w}`);
};
// Phones get the smaller copy: the grid shows two cards per row there.
const srcSet = (url: string) => {
  const provider = getConfiguredImageCdnProvider();
  if (provider !== "none") return buildResponsiveSrcSet(url, [400, 520, 800], provider);
  return `${thumb(url, 400)} 400w, ${thumb(url, 520)} 520w`;
};
const SIZES = "(max-width: 768px) 50vw, 25vw";

export function ProductCard({ product, eager }: { product: ProductCardData; eager?: boolean }) {
  const { locale, tr } = useI18n();
  const wishlist = useWishlist();
  const b2b = useB2bPricing();
  const [quickOpen, setQuickOpen] = useState(false);
  const [popping, setPopping] = useState(false);
  const [hovered, setHovered] = useState(false);
  const saved = wishlist.has(product.id);
  const name = pickLocale(product, "name", locale);
  const displayTitle = product.brand ? `${product.brand} - ${name}` : name;
  const baseUnit = product.promo_price ?? product.price;
  const b2bRes = b2b.resolvePrice(baseUnit, { productId: product.id });
  const effectivePromo = b2bRes.isB2bPrice ? b2bRes.priceTnd : product.promo_price;
  const off = discountPercent(product.price, effectivePromo);
  const promoBadge =
    effectivePromo != null && effectivePromo < product.price
      ? formatPromoBadge({
          priceTnd: product.price,
          promoPriceTnd: effectivePromo,
          format: "percent",
          locale,
        })
      : null;

  async function onToggleWish(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    try {
      setPopping(true);
      setTimeout(() => setPopping(false), 380);
      const added = await wishlist.toggle(product.id);
      toast.success(
        added
          ? tr("Ajouté aux favoris", "أضيف إلى المفضلة")
          : tr("Retiré des favoris", "تمت الإزالة من المفضلة"),
      );
    } catch {
      /* ignore */
    }
  }

  function onQuickView(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setQuickOpen(true);
  }

  return (
    <>
      <Link
        to="/product/$slug"
        params={{ slug: product.slug }}
        className="group flex flex-col gap-2 bg-white transition-[transform,box-shadow] duration-150 ease-out"
        {...tilt}
      >
        <div
          className="relative aspect-[10/13] overflow-hidden bg-[#f8f8f8]"
          onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
          onPointerLeave={() => setHovered(false)}
        >
          {product.image ? (
            <>
              <img
                src={thumb(product.image)}
                srcSet={srcSet(product.image)}
                sizes={SIZES}
                alt={displayTitle}
                width={600}
                height={780}
                loading={eager ? "eager" : "lazy"}
                fetchPriority={eager ? "high" : undefined}
                decoding="async"
                className={cn(
                  "h-full w-full object-cover transition-all duration-500 group-hover:scale-[1.04]",
                  !eager && "animate-in fade-in",
                  product.hover_image && "group-hover:opacity-0",
                )}
              />
              {product.hover_image && (
                <img
                  src={thumb(product.hover_image)}
                  alt=""
                  aria-hidden
                  width={600}
                  height={780}
                  loading="lazy"
                  decoding="async"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-0 transition-all duration-500 group-hover:scale-[1.04] group-hover:opacity-100"
                />
              )}
            </>
          ) : (
            <span className="grid h-full w-full place-items-center font-display text-5xl font-light text-black/20">
              {name.charAt(0)}
            </span>
          )}
          <div className="absolute start-2.5 top-2.5 flex flex-col items-start gap-1">
            {off > 0 && promoBadge && (
              <span className="bg-[#c42020] px-2.5 py-1 text-[11px] font-bold text-white">
                {promoBadge}
              </span>
            )}
            {product.is_new && (
              <span className="bg-black px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-xs">
                {tr("NOUVEAU", "جديد")}
              </span>
            )}
            {!product.in_stock && (
              <span className="bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#666666] shadow-xs">
                {tr("Épuisé", "نفد المخزون")}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onQuickView}
            title={tr("Aperçu rapide & ajout panier", "معاينة سريعة")}
            aria-label={tr("Aperçu rapide", "معاينة سريعة")}
            className="absolute bottom-2.5 end-2.5 grid h-9 w-9 place-items-center bg-white/95 text-[#111111] shadow-sm transition hover:bg-black hover:text-white"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleWish}
            title={
              saved
                ? tr("Retirer des favoris", "إزالة من المفضلة")
                : tr("Ajouter aux favoris", "إضافة إلى المفضلة")
            }
            aria-label={
              saved
                ? tr("Retirer des favoris", "إزالة من المفضلة")
                : tr("Ajouter aux favoris", "إضافة إلى المفضلة")
            }
            className={cn(
              "absolute end-2.5 top-2.5 grid h-9 w-9 place-items-center bg-white/95 shadow-sm transition",
              saved ? "text-[#c42020]" : "text-[#222222] hover:bg-black hover:text-white",
              popping && "wl-heart-pop",
            )}
          >
            <Heart className={cn("h-4 w-4", saved && "fill-current")} />
          </button>
          {hovered && product.in_stock && (
            <QuickSizes
              slug={product.slug}
              onNeedOptions={() => {
                setHovered(false);
                setQuickOpen(true);
              }}
            />
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 px-0.5 pb-1">
          <p className="line-clamp-2 text-[13px] font-normal leading-[1.35] text-[#111111]">
            {displayTitle}
          </p>
          {product.rating_count > 0 && (
            <p className="inline-flex items-center gap-1 text-[11px] text-[#666666] tabular-nums">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              <span className="font-semibold text-[#222222]">{product.rating_avg.toFixed(1)}</span>
              <span>({product.rating_count})</span>
            </p>
          )}
          <div className="mt-auto flex items-center gap-1.5 pt-0.5">
            <PriceTag price={product.price} promo={effectivePromo} />
            {b2bRes.isB2bPrice && (
              <span className="rounded bg-[#154734]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#154734]">
                {tr("Pro", "شركات")}
              </span>
            )}
          </div>
        </div>
      </Link>
      <QuickViewDialog slug={product.slug} open={quickOpen} onOpenChange={setQuickOpen} />
    </>
  );
}

export function ProductGrid({
  products,
  columns = 4,
  tile,
}: {
  products: ProductCardData[];
  columns?: 3 | 4;
  /** Editorial block slotted among the cards (only in grids long enough to carry it). */
  tile?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-x-2 gap-y-5 md:grid-cols-3 md:gap-x-3",
        columns === 4
          ? "lg:grid-cols-4 lg:gap-x-3.5 lg:gap-y-6"
          : "lg:grid-cols-3 lg:gap-x-5 lg:gap-y-7",
      )}
    >
      {products.map((p, i) => (
        <Fragment key={p.id}>
          {tile && i === 5 && products.length >= 8 && tile}
          <ProductCard product={p} eager={i < 2} />
        </Fragment>
      ))}
    </div>
  );
}
