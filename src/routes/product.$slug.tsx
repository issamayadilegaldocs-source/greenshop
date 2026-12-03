import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  Banknote,
  BadgeCheck,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Headset,
  Heart,
  Loader2,
  Minus,
  PackageX,
  RotateCcw,
  Ruler,
  Scale,
  Share2,
  Sparkles,
  Plus,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  Truck,
  Zap,
  ZoomIn,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { StoreLayout } from "@/components/store/StoreLayout";
import { JsonLd } from "@/components/store/JsonLd";
import { discountPercent } from "@/components/store/PriceTag";
import { FitInfo } from "@/components/store/FitInfo";
import { MIN_SPIN_FRAMES, Spin360 } from "@/components/store/Spin360";
import { isSizeAxis, readSizes, writeSizes } from "@/lib/size-memory";
import { ProductCard, ProductGrid } from "@/components/store/ProductCard";
import { ROW_ITEM, ScrollRow } from "@/components/store/ScrollRow";
import {
  absoluteAssetUrl,
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  canonicalUrl,
} from "@/lib/growth/seo";
import {
  getDeliveryQuote,
  homeProductsQuery,
  productQuery,
  subscribeBackInStock,
  type ProductDetail,
  type PublicVariant,
  type VariantAxis,
  type FacetOption,
  type Spec,
  type Review,
  type ProductImage,
} from "@/lib/shop.functions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  publicCategoriesQuery,
  storeSettingsQuery,
  type PublicCategory,
} from "@/lib/catalog.functions";
import { buildWhatsappExpressUrl } from "@/lib/commerce/conversion";
import { MAX_LINE_QTY, useCart } from "@/lib/cart";
import { slugifyBrand } from "@/lib/brand-slug";
import { useCompare } from "@/lib/compare";
import { recordRecentlyViewed, useWishlist } from "@/lib/wishlist";
import { pickLocale, useI18n } from "@/lib/i18n";
import { dbErrorMessage, formatDate, formatTND } from "@/lib/format";
import {
  getInStockProductAlternatives,
  getProductReviewDigest,
} from "@/lib/ai/product-reactive.functions";
import type { ReviewDigest } from "@/lib/ai/review-digest";
import { submitAiFeedback } from "@/lib/ai/feedback.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/product/$slug")({
  loader: async ({ context, params }) => {
    const [data] = await Promise.all([
      context.queryClient.ensureQueryData(productQuery(params.slug)),
      context.queryClient.ensureQueryData(publicCategoriesQuery()),
    ]);
    if (!data) throw notFound();
    const desc = (data.product.description_fr ?? "").replace(/\s+/g, " ").slice(0, 155);
    const effectivePrice =
      data.product.promo_price != null && data.product.promo_price < data.product.price
        ? data.product.promo_price
        : data.product.price;
    return {
      slug: data.product.slug,
      name: data.product.name_fr,
      description: desc,
      image: absoluteAssetUrl(data.images[0]?.url),
      price: Number(effectivePrice).toFixed(3),
    };
  },
  head: ({ loaderData }) => {
    const title = loaderData ? `${loaderData.name} — Maison Noura` : "Produit — Maison Noura";
    const description =
      loaderData?.description ||
      "Commandez chez Maison Noura, paiement à la livraison partout en Tunisie.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "product" },
        ...(loaderData?.slug
          ? [{ property: "og:url", content: canonicalUrl(`/product/${loaderData.slug}`) }]
          : []),
        ...(loaderData?.image ? [{ property: "og:image", content: loaderData.image }] : []),
        ...(loaderData?.price
          ? [
              { property: "product:price:amount", content: loaderData.price },
              { property: "product:price:currency", content: "TND" },
            ]
          : []),
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: loaderData?.slug
        ? [{ rel: "canonical", href: canonicalUrl(`/product/${loaderData.slug}`) }]
        : [],
    };
  },
  notFoundComponent: ProductNotFound,
  component: ProductPage,
});

function ProductNotFound() {
  const { tr } = useI18n();
  return (
    <StoreLayout>
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-24 text-center">
        <PackageX className="h-10 w-10 text-muted-foreground" />
        <h1 className="text-2xl font-semibold">{tr("Produit introuvable", "المنتج غير موجود")}</h1>
        <p className="text-muted-foreground">
          {tr(
            "Ce produit n'existe pas ou n'est plus disponible.",
            "هذا المنتج غير موجود أو لم يعد متوفراً.",
          )}
        </p>
        <Button asChild>
          <Link to="/shop">{tr("Retour à la boutique", "العودة إلى المتجر")}</Link>
        </Button>
      </div>
    </StoreLayout>
  );
}

function matches(v: PublicVariant, sel: Record<string, string>) {
  return Object.entries(sel).every(([a, o]) => v.options[a] === o);
}

function ProductPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(productQuery(slug));
  const { data: categories } = useSuspenseQuery(publicCategoriesQuery());
  if (!data) return <ProductNotFound />;
  const inStock = data.variants.some((v) => v.available > 0);
  return (
    <>
      <JsonLd
        data={[
          buildProductJsonLd({
            name: data.product.name_fr,
            description: data.product.description_fr,
            sku: data.product.sku,
            slug: data.product.slug,
            brand: data.product.brand,
            images: data.images.map((i) => i.url),
            priceTnd: data.product.price,
            promoPriceTnd: data.product.promo_price,
            inStock,
            ratingAvg: data.product.rating_avg,
            ratingCount: data.product.rating_count,
          }),
          buildBreadcrumbJsonLd([
            { name: "Accueil", path: "/" },
            { name: "Boutique", path: "/shop" },
            { name: data.product.name_fr, path: `/product/${data.product.slug}` },
          ]),
        ]}
      />
      <ProductView key={data.product.id} data={data} categories={categories} />
    </>
  );
}

function ProductView({ data, categories }: { data: ProductDetail; categories: PublicCategory[] }) {
  const { tr, locale } = useI18n();
  const { data: settings } = useQuery(storeSettingsQuery());
  const navigate = useNavigate();
  const cart = useCart();
  const wishlist = useWishlist();
  const compare = useCompare();
  const { product, images, specs, axes, variants, reviews, related } = data;
  const savedInWish = wishlist.has(product.id);
  const inCompare = compare.has(product.id);
  const [imageIndex, setImageIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [showSticky, setShowSticky] = useState(false);
  const buyGroupRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<Record<string, string>>(() => {
    const v = variants.find((x: PublicVariant) => x.available > 0) ?? variants[0];
    return v ? { ...v.options } : {};
  });
  const [qty, setQty] = useState(1);
  // A size is never silently chosen for the shopper: it comes from their memory or their click.
  const sizeAxis = axes.find(isSizeAxis);
  const [sizeChosen, setSizeChosen] = useState(!sizeAxis || sizeAxis.options.length <= 1);
  const [sizeError, setSizeError] = useState(false);
  const sizePickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sizeAxis) return;
    const mine = readSizes();
    const found = variants.find(
      (v: PublicVariant) =>
        v.available > 0 &&
        sizeAxis.options.some((o) => o.id === v.options[sizeAxis.id] && mine.includes(o.value)),
    );
    if (found) {
      setSelection({ ...found.options });
      setSizeChosen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    recordRecentlyViewed({
      id: product.id,
      slug: product.slug,
      name_fr: product.name_fr,
      name_ar: product.name_ar,
      brand: product.brand,
      price: product.price,
      promo_price: product.promo_price,
      image: images[0]?.url ?? null,
      rating_avg: product.rating_avg,
      rating_count: product.rating_count,
      is_featured: false,
      in_stock: variants.some((v) => v.available > 0),
    });
  }, [product, images, variants]);

  const variant = useMemo(() => {
    if (!axes.length) return variants[0];
    return variants.find((v: PublicVariant) =>
      axes.every((a: VariantAxis) => v.options[a.id] === selection[a.id]),
    );
  }, [axes, variants, selection]);

  const price = variant?.price ?? product.price;
  const promo = variant ? variant.promo_price : product.promo_price;
  const available = variant?.available ?? 0;
  const maxQty = Math.max(1, Math.min(available, MAX_LINE_QTY));
  const off = discountPercent(price, promo);
  const name = pickLocale(product, "name", locale);
  const description = pickLocale(product, "description", locale);
  const category = categories.find((c) => c.id === product.category_id);
  const ancestors = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    const chain: PublicCategory[] = [];
    let cur = category?.parent_id ? byId.get(category.parent_id) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    return chain;
  }, [categories, category]);

  useEffect(() => {
    const el = buyGroupRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setShowSticky(entry ? !entry.isIntersecting : false),
      { threshold: 0.1 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  function choose(axisId: string, optionId: string) {
    const next = { ...selection, [axisId]: optionId };
    if (variants.some((v: PublicVariant) => matches(v, next))) {
      setSelection(next);
    } else {
      const fallback =
        variants.find((v: PublicVariant) => v.options[axisId] === optionId && v.available > 0) ??
        variants.find((v: PublicVariant) => v.options[axisId] === optionId);
      if (fallback) setSelection({ ...fallback.options });
    }
    setQty(1);
    if (axisId === sizeAxis?.id) {
      setSizeChosen(true);
      setSizeError(false);
      const value = sizeAxis.options.find((o) => o.id === optionId)?.value;
      if (value) writeSizes([value, ...readSizes()]);
    }
  }

  const picked = sizeChosen || variants.every((v: PublicVariant) => v.available <= 0);

  function requireSize() {
    if (picked) return true;
    setSizeError(true);
    sizePickerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    return false;
  }

  function optionState(axisId: string, optionId: string) {
    const candidates = variants.filter((v: PublicVariant) =>
      matches(v, { ...selection, [axisId]: optionId }),
    );
    if (!candidates.length) return "unavailable" as const;
    return candidates.some((v: PublicVariant) => v.available > 0)
      ? ("ok" as const)
      : ("soldout" as const);
  }

  const [estimateCity, setEstimateCity] = useState("Tunis");
  const deliveryEstimateQ = useQuery({
    queryKey: ["public", "product-delivery-quote", estimateCity, (promo ?? price) * qty],
    queryFn: () =>
      getDeliveryQuote({ data: { city: estimateCity, subtotal: (promo ?? price) * qty } }),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  const isVariantOutOfStock = picked && (!variant || available <= 0);
  const otherInStockVariants = useMemo(
    () =>
      variants.filter((v: PublicVariant) => v.available > 0 && v.id !== variant?.id).slice(0, 4),
    [variants, variant?.id],
  );
  const inStockRelated = useMemo(() => related.filter((r) => r.in_stock).slice(0, 3), [related]);
  const oosAlternativesQ = useQuery({
    queryKey: ["public", "oos-alternatives", product.id, product.category_id, promo ?? price],
    queryFn: () =>
      getInStockProductAlternatives({
        data: {
          productId: product.id,
          categoryId: product.category_id,
          priceTnd: promo ?? price,
          limit: 3,
        },
      }),
    enabled: isVariantOutOfStock && inStockRelated.length < 3,
    staleTime: 180_000,
  });
  const oosAlternatives = useMemo(() => {
    const merged = [
      ...inStockRelated.map((p) => ({
        id: p.id,
        slug: p.slug,
        name_fr: p.name_fr,
        name_ar: p.name_ar,
        price: p.price,
        promo_price: p.promo_price,
        image: p.image,
      })),
      ...(oosAlternativesQ.data ?? []),
    ];
    return merged.filter((p, idx, arr) => arr.findIndex((x) => x.id === p.id) === idx).slice(0, 3);
  }, [inStockRelated, oosAlternativesQ.data]);

  const reviewDigestQ = useQuery({
    queryKey: ["public", "review-digest", product.id, reviews.length],
    queryFn: () =>
      getProductReviewDigest({
        data: { productId: product.id, productName: product.name_fr },
      }),
    enabled: reviews.length >= 3,
    staleTime: 300_000,
  });

  function addToCart(openMiniCart = true) {
    if (!requireSize() || !variant) return;
    const n = Math.min(qty, maxQty);
    cart.add(
      {
        variantId: variant.id,
        productId: product.id,
        slug: product.slug,
        name_fr: product.name_fr,
        name_ar: product.name_ar,
        label_fr: variant.label_fr,
        label_ar: variant.label_ar,
        image: images[0]?.url ?? null,
        unitPrice: variant.promo_price ?? variant.price,
      },
      n,
    );
    toast.success(tr("Ajouté au panier", "أضيف إلى السلة"), {
      description: [name, locale === "ar" ? variant.label_ar : variant.label_fr]
        .filter(Boolean)
        .join(" — "),
    });
    if (openMiniCart) cart.openDrawer();
  }

  function buyNow() {
    if (!requireSize() || !variant || available <= 0) return;
    addToCart(false);
    navigate({ to: "/cart", search: { step: "checkout" } });
  }

  return (
    <StoreLayout>
      <div className="mx-auto w-full px-4 py-8 lg:w-5/6">
        <nav
          className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-[#666666]"
          aria-label={tr("Fil d'Ariane", "مسار التنقل")}
        >
          <Link to="/" className="hover:text-black">
            {tr("Accueil", "الرئيسية")}
          </Link>
          {ancestors.map((a) => (
            <span key={a.id} className="inline-flex items-center gap-1.5">
              <span>/</span>
              <Link to="/shop" search={{ c: a.slug }} className="hover:text-black">
                {pickLocale(a, "name", locale)}
              </Link>
            </span>
          ))}
          {category && (
            <>
              <span>/</span>
              <Link to="/shop" search={{ c: category.slug }} className="hover:text-black">
                {pickLocale(category, "name", locale)}
              </Link>
            </>
          )}
          <span>/</span>
          <span className="font-semibold text-black">{name}</span>
        </nav>

        <div className="grid gap-8 lg:grid-cols-[3fr_2fr] lg:gap-12">
          {images.length >= MIN_SPIN_FRAMES ? (
            <Spin360 frames={images.map((i: ProductImage) => i.url)} alt={name} />
          ) : (
            <>
              {images.length > 1 && (
                <div className="hidden grid-cols-2 content-start gap-2 lg:grid">
                  {images.map((img: ProductImage, i: number) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => {
                        setImageIndex(i);
                        setLightboxOpen(true);
                      }}
                      aria-label={tr(`Agrandir la photo ${i + 1}`, `تكبير الصورة ${i + 1}`)}
                      className="relative aspect-[3/4] cursor-zoom-in overflow-hidden bg-[#f8f8f8]"
                    >
                      <img
                        src={img.url}
                        alt={img.alt ?? name}
                        loading={i < 2 ? "eager" : "lazy"}
                        className="h-full w-full object-cover"
                      />
                      {i === 0 && off > 0 && (
                        <span className="absolute start-0 top-3 bg-[#c42020] px-2.5 py-1 text-xs font-bold text-white">
                          -{off}%
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
              <div className={cn("space-y-3", images.length > 1 && "lg:hidden")}>
                <div className="group/gal relative aspect-[10/13] overflow-hidden bg-[#f8f8f8]">
                  {images[imageIndex] ? (
                    <img
                      src={images[imageIndex]!.url}
                      alt={images[imageIndex]!.alt ?? name}
                      width={900}
                      height={1170}
                      onClick={() => setLightboxOpen(true)}
                      className="h-full w-full cursor-zoom-in object-cover transition-transform duration-500 group-hover/gal:scale-[1.02]"
                    />
                  ) : (
                    <span className="grid h-full w-full place-items-center font-display text-8xl font-light text-black/20">
                      {name.charAt(0)}
                    </span>
                  )}
                  {off > 0 && (
                    <span className="absolute start-0 top-3 bg-[#c42020] px-2.5 py-1 text-[11px] font-bold uppercase text-white">
                      -{off}%
                    </span>
                  )}
                  {images.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      aria-label={tr("Agrandir l'image", "تكبير الصورة")}
                      className="absolute end-3 top-3 grid h-11 w-11 place-items-center bg-white/90 text-black shadow-sm transition hover:bg-black hover:text-white"
                    >
                      <ZoomIn className="h-4 w-4" />
                    </button>
                  )}
                  {images.length > 1 && (
                    <>
                      <span className="absolute bottom-3 start-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-black">
                        {imageIndex + 1} / {images.length}
                      </span>
                      <button
                        type="button"
                        aria-label={tr("Image précédente", "الصورة السابقة")}
                        onClick={() =>
                          setImageIndex((i) => (i - 1 + images.length) % images.length)
                        }
                        className="absolute start-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-black opacity-0 shadow-sm transition group-hover/gal:opacity-100 hover:bg-black hover:text-white"
                      >
                        <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                      </button>
                      <button
                        type="button"
                        aria-label={tr("Image suivante", "الصورة التالية")}
                        onClick={() => setImageIndex((i) => (i + 1) % images.length)}
                        className="absolute end-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-black opacity-0 shadow-sm transition group-hover/gal:opacity-100 hover:bg-black hover:text-white"
                      >
                        <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                      </button>
                    </>
                  )}
                </div>
                {images.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto">
                    {images.map((img: ProductImage, i: number) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setImageIndex(i)}
                        className={cn(
                          "h-20 w-20 shrink-0 overflow-hidden rounded-lg border-2",
                          i === imageIndex
                            ? "border-primary"
                            : "border-transparent opacity-70 hover:opacity-100",
                        )}
                        aria-label={tr(`Photo ${i + 1}`, `صورة ${i + 1}`)}
                      >
                        <img
                          src={img.url}
                          alt=""
                          width={80}
                          height={80}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          <div className="space-y-6 lg:sticky lg:top-[84px] lg:max-h-[calc(100vh-100px)] lg:self-start lg:overflow-y-auto lg:pe-2">
            <div className="space-y-2">
              {product.brand && (
                <Link
                  to="/brands/$slug"
                  params={{ slug: slugifyBrand(product.brand) }}
                  className="inline-block text-xs font-bold uppercase tracking-wider text-[#666666] hover:text-black"
                >
                  {product.brand}
                </Link>
              )}
              <h1 className="text-2xl font-light leading-tight text-black md:text-[28px]">
                {name}
              </h1>
              {product.rating_count > 0 && (
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Stars value={product.rating_avg} /> {product.rating_avg.toFixed(1)} ·{" "}
                  {product.rating_count} {tr("avis", "تقييم")}
                </p>
              )}
            </div>

            <div>
              <p className="flex flex-wrap items-center gap-3">
                <span className="text-base text-[#666666]">{tr("Prix", "السعر")} :</span>
                <span className="text-2xl font-bold text-black">
                  {formatTND(promo ?? price, locale)}
                </span>
                {off > 0 && (
                  <>
                    <span className="text-sm text-[#666666] line-through">
                      {formatTND(price, locale)}
                    </span>
                    <span className="bg-[#c42020] px-2.5 py-1 text-xs font-bold text-white">
                      -{off}%
                    </span>
                  </>
                )}
              </p>
              <p className="mt-1 text-xs text-[#666666]">{tr("Taxes incluses", "شامل الضرائب")}</p>
            </div>

            {description && (
              <p className="line-clamp-3 text-sm leading-relaxed text-[#666666]">{description}</p>
            )}

            {axes.map((axis: VariantAxis) => {
              const isSize = axis.id === sizeAxis?.id;
              const selected =
                !isSize || sizeChosen
                  ? axis.options.find((o: FacetOption) => o.id === selection[axis.id])
                  : undefined;
              if (isSize)
                return (
                  <div key={axis.id} ref={sizePickerRef} className="space-y-2">
                    <p className="text-sm font-medium">
                      {pickLocale(axis, "name", locale)} :{" "}
                      <span className="text-muted-foreground">
                        {selected
                          ? (locale === "ar" && selected.label_ar) ||
                            selected.label_fr ||
                            selected.value
                          : tr("choisir", "اختر")}
                      </span>
                    </p>
                    <div className="grid grid-cols-4 gap-2">
                      {axis.options.map((o: FacetOption) => {
                        const matching = variants.filter((v: PublicVariant) =>
                          matches(v, { ...selection, [axis.id]: o.id }),
                        );
                        const stock = matching.reduce((n, v) => n + Math.max(0, v.available), 0);
                        const on = selected?.id === o.id;
                        return (
                          <button
                            key={o.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => choose(axis.id, o.id)}
                            className={cn(
                              "flex h-14 flex-col items-center justify-center border text-sm font-semibold",
                              on ? "border-2 border-black" : "border-[#cccccc] hover:border-black",
                              stock <= 0 && "border-dashed bg-[#f8f8f8] text-[#666666]",
                            )}
                          >
                            <span>{(locale === "ar" && o.label_ar) || o.label_fr || o.value}</span>
                            {stock <= 0 ? (
                              <span className="text-[10px]">{tr("Me prévenir", "نبّهني")}</span>
                            ) : stock <= 5 ? (
                              <span className="text-[10px] text-[#c42020]">
                                {tr(`Plus que ${stock}`, `بقي ${stock}`)}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                    {sizeError && (
                      <p role="alert" className="text-sm font-semibold text-[#c42020]">
                        {tr("Choisissez une taille pour continuer.", "اختر المقاس للمتابعة.")}
                      </p>
                    )}
                  </div>
                );
              return (
                <div key={axis.id} className="space-y-2">
                  <p className="text-sm font-medium">
                    {pickLocale(axis, "name", locale)}
                    {selected && (
                      <span className="text-muted-foreground">
                        {" "}
                        :{" "}
                        {(locale === "ar" && selected.label_ar) ||
                          selected.label_fr ||
                          selected.value}
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {axis.options.map((o: FacetOption) => {
                      const state = optionState(axis.id, o.id);
                      const on = selection[axis.id] === o.id;
                      const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                      if (axis.type === "color") {
                        return (
                          <button
                            key={o.id}
                            type="button"
                            title={label}
                            aria-label={label}
                            aria-pressed={on}
                            onClick={() => choose(axis.id, o.id)}
                            className={cn(
                              "relative grid h-11 w-11 place-items-center rounded-full border-2 transition",
                              on ? "border-primary" : "border-border hover:border-primary/50",
                              state !== "ok" && "opacity-50",
                            )}
                          >
                            <span
                              className="h-7 w-7 rounded-full border"
                              style={{ backgroundColor: o.color_hex ?? undefined }}
                            />
                          </button>
                        );
                      }
                      return (
                        <button
                          key={o.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => choose(axis.id, o.id)}
                          className={cn(
                            "min-w-10 border px-3 py-2 text-sm font-medium transition",
                            on
                              ? "border-foreground bg-background text-foreground ring-1 ring-foreground"
                              : "bg-card hover:border-primary/50",
                            state !== "ok" && "text-muted-foreground line-through decoration-1",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {picked ? <StockLine variant={variant} /> : <span />}
              <button
                type="button"
                onClick={() => setSizeGuideOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#222222] underline underline-offset-4 hover:text-black"
              >
                <Ruler className="h-3.5 w-3.5" /> {tr("Guide des tailles", "دليل المقاسات")}
              </button>
            </div>

            <FitInfo specs={specs} />

            {isVariantOutOfStock &&
              (otherInStockVariants.length > 0 || oosAlternatives.length > 0) && (
                <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-950">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span>
                      {tr(
                        "Cette option est épuisée — alternatives disponibles immédiatement :",
                        "هذا الاختيار غير متوفر حالياً — بدائل متوفرة فوراً:",
                      )}
                    </span>
                  </div>

                  {otherInStockVariants.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-amber-900/80">
                        {tr(
                          "Autres options en stock sur cet article :",
                          "خيارات أخرى متوفرة من نفس المنتج:",
                        )}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {otherInStockVariants.map((altVar) => {
                          const altLabel =
                            (locale === "ar" ? altVar.label_ar : altVar.label_fr) || altVar.sku;
                          return (
                            <button
                              key={altVar.id}
                              type="button"
                              onClick={() => {
                                setSelection({ ...altVar.options });
                                setQty(1);
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-900 transition hover:border-emerald-500 hover:bg-emerald-50"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              {altLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {oosAlternatives.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-amber-900/80">
                        {tr("Articles similaires en stock :", "منتجات مشابهة متوفرة:")}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {oosAlternatives.map((alt) => (
                          <Link
                            key={alt.id}
                            to="/product/$slug"
                            params={{ slug: alt.slug }}
                            className="flex items-center gap-2 rounded-lg border bg-white p-2 transition hover:border-black"
                          >
                            {alt.image ? (
                              <img
                                src={alt.image}
                                alt=""
                                width={40}
                                height={40}
                                loading="lazy"
                                className="h-10 w-10 shrink-0 rounded object-cover"
                              />
                            ) : (
                              <span className="grid h-10 w-10 shrink-0 place-items-center rounded bg-muted text-[10px] font-semibold">
                                {(alt.name_fr || "?").charAt(0)}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium text-foreground">
                                {pickLocale(alt, "name", locale)}
                              </p>
                              <p className="font-bold text-black tabular-nums">
                                {formatTND(alt.promo_price ?? alt.price, locale)}
                              </p>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

            {isVariantOutOfStock && (
              <BackInStockForm
                key={variant?.id ?? "none"}
                productId={product.id}
                variantId={variant?.id ?? null}
                locale={locale}
              />
            )}

            <div ref={buyGroupRef} className="flex flex-wrap items-center gap-3">
              <div className="flex items-center border">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={qty <= 1}
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label={tr("Diminuer", "إنقاص")}
                >
                  <Minus />
                </Button>
                <span className="w-10 text-center font-medium tabular-nums" aria-live="polite">
                  {qty}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={qty >= maxQty}
                  onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                  aria-label={tr("Augmenter", "زيادة")}
                >
                  <Plus />
                </Button>
              </div>
              <Button
                size="lg"
                variant="outline"
                className="min-w-[200px] flex-1 h-12 rounded-none text-xs font-semibold uppercase"
                disabled={isVariantOutOfStock}
                onClick={() => addToCart(true)}
              >
                {picked && !variant
                  ? tr("Combinaison indisponible", "هذا الاختيار غير متوفر")
                  : isVariantOutOfStock
                    ? tr("Épuisé", "نفد المخزون")
                    : tr("Ajouter au panier", "أضف إلى السلة")}
              </Button>
              <Button
                type="button"
                size="lg"
                className="btn-animation min-w-[200px] flex-1 rounded-none bg-black text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#1a1a1a]"
                disabled={isVariantOutOfStock}
                onClick={buyNow}
              >
                <Zap className="h-4 w-4" />
                {tr("Acheter maintenant", "اشترِ الآن")}
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                onClick={async () => {
                  const added = await wishlist.toggle(product.id);
                  toast.success(
                    added
                      ? tr("Ajouté aux favoris", "أضيف إلى المفضلة")
                      : tr("Retiré des favoris", "تمت الإزالة من المفضلة"),
                  );
                }}
                aria-label={tr("Favoris", "المفضلة")}
                className={cn(savedInWish && "border-rose-300 text-rose-600")}
              >
                <Heart className={cn("h-4 w-4", savedInWish && "fill-current")} />
              </Button>
            </div>
            {cart.ready && cart.count > 0 && (
              <Link to="/cart" className="block text-sm font-medium text-primary hover:underline">
                {tr(`Voir mon panier (${cart.count})`, `عرض سلتي (${cart.count})`)} →
              </Link>
            )}
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => {
                  const added = compare.toggle({
                    id: product.id,
                    slug: product.slug,
                    name_fr: product.name_fr,
                    name_ar: product.name_ar,
                    brand: product.brand,
                    price,
                    promo_price: promo,
                    image: images[0]?.url ?? null,
                    sku: variant?.sku ?? product.sku,
                    warranty: product.warranty,
                    in_stock: available > 0,
                  });
                  toast.success(
                    added
                      ? tr("Ajouté au comparateur", "أضيف إلى المقارنة")
                      : tr("Retiré du comparateur", "أزيل من المقارنة"),
                  );
                }}
              >
                <Scale className="h-3.5 w-3.5" />{" "}
                {inCompare ? tr("Dans le comparateur", "في المقارنة") : tr("Comparer", "مقارنة")}
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={async () => {
                  const url = window.location.href;
                  try {
                    if (navigator.share && /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent))
                      await navigator.share({ title: name, url });
                    else {
                      await navigator.clipboard.writeText(url);
                      toast.success(tr("Lien copié", "تم نسخ الرابط"));
                    }
                  } catch (e) {
                    // Dismissed share sheet is fine; a refused clipboard shows the link instead.
                    if ((e as Error).name !== "AbortError") toast.message(url);
                  }
                }}
              >
                <Share2 className="h-3.5 w-3.5" /> {tr("Partager", "مشاركة")}
              </button>
            </div>
            {picked && variant && available > 0 && (
              <Button
                asChild
                variant="outline"
                className="w-full rounded-lg border-emerald-600/40 text-emerald-700 hover:bg-emerald-50"
              >
                <a
                  href={buildWhatsappExpressUrl({
                    supportPhone: settings?.support_phone || "22000000",
                    productName: name,
                    variantLabel:
                      (locale === "ar" ? variant.label_ar : variant.label_fr) ||
                      variant.sku ||
                      null,
                    qty,
                    unitPriceTnd: promo ?? price,
                    productUrl:
                      typeof window !== "undefined"
                        ? window.location.href
                        : `https://greenshop-drab.vercel.app/product/${product.slug}`,
                    locale,
                  })}
                  target="_blank"
                  rel="noreferrer"
                >
                  💬 {tr("Commander par WhatsApp (1 clic)", "طلب سريع عبر واتساب (ضغطة واحدة)")}
                </a>
              </Button>
            )}

            {/* COD Reassurance & Live Delivery Estimator */}
            <div className="space-y-3 bg-[#f6f6f6] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e5e5] pb-3">
                <span className="inline-flex items-center gap-1.5 font-semibold text-black">
                  <Truck className="h-4 w-4 text-black" />
                  {tr("Estimer la livraison :", "تقدير التوصيل:")}
                </span>
                <Select value={estimateCity} onValueChange={setEstimateCity}>
                  <SelectTrigger className="h-7 w-36 rounded-md bg-white text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(settings?.delivery_cities?.length
                      ? settings.delivery_cities
                      : [
                          "Tunis",
                          "Ariana",
                          "Ben Arous",
                          "Manouba",
                          "Nabeul",
                          "Sousse",
                          "Monastir",
                          "Sfax",
                          "Bizerte",
                          "Gabès",
                        ]
                    ).map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-black">
                <span className="font-semibold">
                  {deliveryEstimateQ.data
                    ? deliveryEstimateQ.data.fee === 0
                      ? tr("Livraison OFFERTE pour cet article", "توصيل مجاني لهذا المنتج")
                      : `${tr("Frais", "التكلفة")} : ${formatTND(deliveryEstimateQ.data.fee, locale)}`
                    : tr("Calcul en cours…", "جاري الحساب…")}
                </span>
                {deliveryEstimateQ.data?.eta_min_days != null && (
                  <span className="font-medium tabular-nums">
                    {deliveryEstimateQ.data.eta_min_days}
                    {deliveryEstimateQ.data.eta_max_days &&
                    deliveryEstimateQ.data.eta_max_days !== deliveryEstimateQ.data.eta_min_days
                      ? `–${deliveryEstimateQ.data.eta_max_days}`
                      : ""}{" "}
                    {tr("jours ouvrés", "أيام عمل")}
                  </span>
                )}
              </div>
              <div className="grid gap-1.5 pt-1 text-[#334155]">
                <p className="flex items-center gap-2">
                  <Banknote className="h-3.5 w-3.5 shrink-0 text-black" />
                  {tr("Paiement espèces à la réception (COD)", "الدفع نقداً عند الاستلام")}
                </p>
                <p className="flex items-center gap-2">
                  <RotateCcw className="h-3.5 w-3.5 shrink-0 text-black" />
                  {tr(
                    `Échange et retour sous ${settings?.return_window_days ?? 14} jours`,
                    `إرجاع واستبدال خلال ${settings?.return_window_days ?? 14} يوماً`,
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-5 border-t pt-5 text-[13px]">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide">
                  {tr("Informations produit", "معلومات المنتج")}
                </h2>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  <li>
                    <b className="text-foreground">SKU :</b> {variant?.sku ?? product.sku}
                  </li>
                  {category && (
                    <li>
                      <b className="text-foreground">{tr("Catégorie", "الفئة")} :</b>{" "}
                      <Link to="/shop" search={{ c: category.slug }} className="hover:underline">
                        {pickLocale(category, "name", locale)}
                      </Link>
                    </li>
                  )}
                </ul>
              </div>
              <div className="border-t pt-5">
                <h2 className="text-xs font-semibold uppercase tracking-wide">
                  {tr("Livraison & retours", "التوصيل والإرجاع")}
                </h2>
                <ul className="mt-3 grid gap-3 text-xs text-muted-foreground sm:grid-cols-3">
                  <li className="flex items-start gap-2">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0" />
                    {tr(
                      "Livraison 24–48h Grand Tunis · 48–72h Régions",
                      "توصيل خلال 24–48 ساعة تونس الكبرى · 48–72 ساعة باقي الولايات",
                    )}
                  </li>
                  <li className="flex items-start gap-2">
                    <RotateCcw className="mt-0.5 h-4 w-4 shrink-0" />
                    {tr(
                      `Retours & échanges sous ${settings?.return_window_days ?? 14} jours`,
                      `إرجاع واستبدال خلال ${settings?.return_window_days ?? 14} يوماً`,
                    )}
                  </li>
                  <li className="flex items-start gap-2">
                    <Headset className="mt-0.5 h-4 w-4 shrink-0" />
                    {tr(
                      "Service client Lun–Sam · 09h–19h",
                      "خدمة الحرفاء الإثنين–السبت · 09:00–19:00",
                    )}
                  </li>
                </ul>
              </div>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide">
                  {tr("Paiement sécurisé", "دفع آمن")}
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[10px] font-semibold uppercase">
                    <Banknote className="h-3 w-3" />{" "}
                    {tr("Espèces à la livraison (COD)", "نقداً عند الاستلام")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <ProductTabs
          description={description}
          brand={product.brand}
          specsRows={
            <>
              {product.model && <SpecRow k={tr("Modèle", "الطراز")} v={product.model} />}
              {specs.map((sp: Spec) => (
                <SpecRow
                  key={sp.name_fr}
                  k={pickLocale(sp, "name", locale)}
                  v={locale === "ar" ? sp.value_ar : sp.value_fr}
                />
              ))}
              {product.warranty && (
                <SpecRow k={tr("Garantie", "الضمان")} v={product.warranty} icon />
              )}
              <SpecRow k={tr("Référence", "المرجع")} v={variant?.sku ?? product.sku} />
            </>
          }
        />

        <section className="mt-16">
          <h2 className="text-2xl font-semibold">{tr("Avis clients", "آراء الحرفاء")}</h2>
          {reviewDigestQ.data && (
            <ProductReviewDigestCard digest={reviewDigestQ.data} productId={product.id} />
          )}
          {reviews.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {tr(
                "Aucun avis pour le moment. Les clients ayant reçu ce produit pourront donner leur avis.",
                "لا توجد تقييمات بعد. يمكن للحرفاء الذين استلموا المنتج إضافة تقييمهم.",
              )}
            </p>
          ) : (
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {reviews.map((r: Review) => (
                <li key={r.id} className="rounded-2xl border bg-card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <Stars value={r.rating} />
                    <span className="text-xs text-muted-foreground">
                      {formatDate(r.created_at, locale)}
                    </span>
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-sm font-medium">
                    {r.author_name || tr("Client", "حريف")}
                    {r.is_verified && (
                      <span className="inline-flex items-center gap-1 text-xs text-success">
                        <BadgeCheck className="h-3.5 w-3.5" /> {tr("Achat vérifié", "شراء مؤكد")}
                      </span>
                    )}
                  </p>
                  {r.title && <p className="mt-1 text-sm font-semibold">{r.title}</p>}
                  {r.comment && <p className="mt-1 text-sm text-muted-foreground">{r.comment}</p>}
                </li>
              ))}
            </ul>
          )}

          <ProductReviewForm productId={product.id} slug={product.slug} />
        </section>

        <AlsoLike excludeSlug={product.slug} />

        {related.filter((r) => r.in_stock).length > 0 && (
          <section className="mt-16">
            <h2 className="mb-5 text-center text-sm font-semibold uppercase tracking-[0.15em]">
              {tr("Produits similaires", "منتجات مشابهة")}
            </h2>
            <ProductGrid products={related.filter((r) => r.in_stock)} />
          </section>
        )}
      </div>

      {/* Sticky bottom bar when scrolled past main buy buttons */}
      <div
        className={cn(
          "fixed inset-x-0 bottom-[56px] z-30 border-t border-[#e8e8e8] bg-white shadow-[0_-8px_28px_rgba(0,0,0,0.08)] transition-transform duration-300 lg:bottom-0",
          showSticky ? "translate-y-0" : "translate-y-full pointer-events-none",
        )}
      >
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {images[0] && (
              <img
                src={images[0].url}
                alt={name}
                className="hidden h-12 w-10 shrink-0 object-cover sm:block"
              />
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-black">{name}</p>
              <p className="text-sm font-bold text-black">{formatTND(promo ?? price, locale)}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={async () => {
                const added = await wishlist.toggle(product.id);
                toast.success(
                  added
                    ? tr("Ajouté aux favoris", "أضيف إلى المفضلة")
                    : tr("Retiré des favoris", "تمت الإزالة من المفضلة"),
                );
              }}
              aria-label={tr("Favoris", "المفضلة")}
              className={cn("h-10 w-10 rounded-none", savedInWish && "text-[#c42020]")}
            >
              <Heart className={cn("h-4 w-4", savedInWish && "fill-current")} />
            </Button>
            <Button
              type="button"
              disabled={isVariantOutOfStock}
              onClick={buyNow}
              className="btn-animation h-10 rounded-none bg-black px-5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#1a1a1a]"
            >
              <Zap className="h-3.5 w-3.5" />
              {tr("Acheter maintenant", "اشترِ الآن")}
            </Button>
          </div>
        </div>
      </div>

      {/* Image Zoom Lightbox */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent className="max-w-4xl border-none bg-black/95 p-2 text-white sm:p-4">
          <DialogHeader className="sr-only">
            <DialogTitle>{name}</DialogTitle>
          </DialogHeader>
          <div className="relative flex max-h-[82vh] items-center justify-center">
            {images[imageIndex] && (
              <img
                src={images[imageIndex]!.url}
                alt={images[imageIndex]!.alt ?? name}
                className="max-h-[80vh] w-auto object-contain"
              />
            )}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label={tr("Image précédente", "الصورة السابقة")}
                  onClick={() => setImageIndex((i) => (i - 1 + images.length) % images.length)}
                  className="absolute start-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-black hover:bg-white"
                >
                  <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
                </button>
                <button
                  type="button"
                  aria-label={tr("Image suivante", "الصورة التالية")}
                  onClick={() => setImageIndex((i) => (i + 1) % images.length)}
                  className="absolute end-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-black hover:bg-white"
                >
                  <ChevronRight className="h-5 w-5 rtl:rotate-180" />
                </button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Size Guide Modal */}
      <Dialog open={sizeGuideOpen} onOpenChange={setSizeGuideOpen}>
        <DialogContent className="max-w-lg rounded-none">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold uppercase tracking-wider">
              {tr("Guide des tailles", "دليل المقاسات")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <p className="text-[#666666]">
              {tr(
                "Correspondance standard EU pour chaussures et prêt-à-porter :",
                "المقاسات الأوروبية القياسية للأحذية والملابس:",
              )}
            </p>
            <table className="w-full border-collapse text-center">
              <thead>
                <tr className="bg-[#f8f8f8]">
                  <th className="border p-2">EU</th>
                  <th className="border p-2">UK</th>
                  <th className="border p-2">US</th>
                  <th className="border p-2">CM</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["36", "3.5", "6", "22.5"],
                  ["37", "4", "6.5", "23.5"],
                  ["38", "5", "7.5", "24.0"],
                  ["39", "6", "8.5", "24.5"],
                  ["40", "6.5", "9", "25.5"],
                  ["41", "7.5", "10", "26.0"],
                ].map(([eu, uk, us, cm]) => (
                  <tr key={eu}>
                    <td className="border p-2 font-semibold">{eu}</td>
                    <td className="border p-2">{uk}</td>
                    <td className="border p-2">{us}</td>
                    <td className="border p-2">{cm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </StoreLayout>
  );
}

function StockLine({ variant }: { variant: PublicVariant | undefined }) {
  const { tr } = useI18n();
  if (!variant)
    return (
      <p className="text-sm text-muted-foreground">
        {tr(
          "Cette combinaison n'existe pas. Choisissez une autre option.",
          "هذا الاختيار غير موجود. اختر خياراً آخر.",
        )}
      </p>
    );
  if (variant.available <= 0)
    return (
      <p className="text-sm font-medium text-destructive">
        {tr("Épuisé pour le moment", "نفد المخزون حالياً")}
      </p>
    );
  if (variant.available <= 5)
    return (
      <p className="text-sm font-medium text-highlight">
        {tr(`Plus que ${variant.available} en stock`, `بقي ${variant.available} فقط في المخزون`)}
      </p>
    );
  return (
    <p className="inline-flex items-center gap-2 text-sm font-medium text-[#00ba00]">
      <span className="live-dot h-2 w-2 rounded-full bg-[#00ba00]" />
      {tr("En stock", "متوفر")}
    </p>
  );
}

function SpecRow({ k, v, icon }: { k: string; v: string; icon?: boolean }) {
  return (
    <div className="flex gap-4 px-4 py-2.5">
      <dt className="w-36 shrink-0 text-muted-foreground">{k}</dt>
      <dd className="flex items-center gap-1.5 font-medium">
        {icon && <ShieldCheck className="h-4 w-4 text-primary" />}
        {v}
      </dd>
    </div>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex" aria-label={`${value.toFixed(1)} / 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(
            "h-4 w-4",
            i <= Math.round(value) ? "fill-warning text-warning" : "text-muted-foreground/40",
          )}
        />
      ))}
    </span>
  );
}

function ProductTabs({
  description,
  brand,
  specsRows,
}: {
  description: string | null | undefined;
  brand: string | null | undefined;
  specsRows: React.ReactNode;
}) {
  const { tr } = useI18n();
  type TabKey = "desc" | "info" | "brand";
  const [tab, setTab] = useState<TabKey>("desc");
  const [more, setMore] = useState(false);
  const tabs: { k: TabKey; label: string }[] = [
    { k: "desc", label: tr("Description", "الوصف") },
    { k: "info", label: tr("Informations complémentaires", "معلومات إضافية") },
    ...(brand ? [{ k: "brand" as const, label: tr("Marque", "العلامة") }] : []),
  ];
  return (
    <section className="mt-14 rounded-2xl border bg-card">
      <div className="flex gap-2 overflow-x-auto bg-muted/50 p-3">
        {tabs.map((x) => (
          <button
            key={x.k}
            type="button"
            onClick={() => setTab(x.k)}
            className={`whitespace-nowrap rounded-md px-4 py-2 text-xs font-semibold transition ${
              tab === x.k ? "bg-black text-white" : "bg-white text-foreground hover:bg-white/80"
            }`}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div className="p-5 text-sm">
        {tab === "desc" && (
          <div>
            <p
              className={`whitespace-pre-line leading-relaxed text-muted-foreground ${
                more ? "" : "line-clamp-3"
              }`}
            >
              {description}
            </p>
            {(description?.length ?? 0) > 220 && (
              <button
                type="button"
                className="mt-2 text-xs font-semibold"
                onClick={() => setMore((v) => !v)}
              >
                {more ? tr("Réduire", "عرض أقل") : tr("Lire la suite", "اقرأ المزيد")} ⌄
              </button>
            )}
          </div>
        )}
        {tab === "info" && <dl className="divide-y rounded-xl border text-sm">{specsRows}</dl>}
        {tab === "brand" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold uppercase">{brand}</p>
            {brand && (
              <Link
                to="/brands/$slug"
                params={{ slug: slugifyBrand(brand) }}
                className="text-xs font-semibold uppercase tracking-wide underline underline-offset-4 hover:text-black"
              >
                {tr(`Voir toute la collection ${brand}`, `عرض كل تشكيلة ${brand}`)} →
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function ProductReviewDigestCard({
  digest,
  productId,
}: {
  digest: ReviewDigest;
  productId: string;
}) {
  const { tr, locale } = useI18n();
  const [voted, setVoted] = useState<"up" | "down" | null>(null);

  const headline = locale === "ar" ? digest.headlineAr : digest.headlineFr;
  const pros = locale === "ar" ? digest.prosAr : digest.prosFr;
  const watchouts = locale === "ar" ? digest.watchoutsAr : digest.watchoutsFr;
  const sizingHint = locale === "ar" ? digest.sizingHintAr : digest.sizingHintFr;

  function vote(rating: "up" | "down") {
    if (voted) return;
    setVoted(rating);
    void submitAiFeedback({
      data: {
        feature: "review_digest",
        surface: "storefront",
        rating,
        referenceId: productId,
        metadata: { source: digest.source, reviewCount: digest.reviewCount },
      },
    });
  }

  return (
    <div className="mt-4 rounded-2xl border border-[#154734]/20 bg-[#f6f9f7] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#154734] px-2.5 py-0.5 text-[11px] font-semibold text-white">
            <Sparkles className="h-3 w-3" />
            {tr("Synthèse des avis", "ملخص التقييمات")}
          </span>
          <span className="text-sm font-semibold text-foreground">{headline}</span>
        </div>
        <span className="text-xs text-muted-foreground">
          {tr(
            `${digest.verifiedCount}/${digest.reviewCount} achats vérifiés`,
            `${digest.verifiedCount}/${digest.reviewCount} شراء مؤكد`,
          )}
        </span>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {pros.length > 0 && (
          <div className="space-y-1.5 rounded-xl bg-white/80 p-3">
            <p className="text-xs font-semibold text-emerald-800">
              {tr("Points forts retenus", "أبرز نقاط القوة")}
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {pros.map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {watchouts.length > 0 && (
          <div className="space-y-1.5 rounded-xl bg-white/80 p-3">
            <p className="text-xs font-semibold text-amber-800">
              {tr("Points d'attention", "نقاط تستحق الانتباه")}
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {watchouts.map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#154734]/10 pt-2.5 text-xs">
        {sizingHint ? (
          <p className="inline-flex items-center gap-1.5 font-medium text-black">
            <Ruler className="h-3.5 w-3.5 shrink-0" />
            <span>{sizingHint}</span>
          </p>
        ) : (
          <span className="text-[11px] text-muted-foreground">
            {tr(
              "Résumé basé uniquement sur les avis vérifiés ci-dessous.",
              "ملخص مبني حصرياً على التقييمات المنشورة أدناه.",
            )}
          </span>
        )}
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span>{tr("Utile ?", "مفيد؟")}</span>
          <button
            type="button"
            disabled={voted !== null}
            onClick={() => vote("up")}
            aria-label={tr("Synthèse utile", "ملخص مفيد")}
            className={cn(
              "rounded-md p-1 transition hover:bg-white",
              voted === "up" && "bg-emerald-100 text-emerald-800",
            )}
          >
            <ThumbsUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={voted !== null}
            onClick={() => vote("down")}
            aria-label={tr("Synthèse peu utile", "ملخص غير مفيد")}
            className={cn(
              "rounded-md p-1 transition hover:bg-white",
              voted === "down" && "bg-rose-100 text-rose-800",
            )}
          >
            <ThumbsDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

function AlsoLike({ excludeSlug }: { excludeSlug: string }) {
  const { tr } = useI18n();
  const { data } = useQuery(homeProductsQuery());
  const items = [...(data?.featured ?? []), ...(data?.best.items ?? [])]
    .filter(
      (p, i, a) => p.in_stock && p.slug !== excludeSlug && a.findIndex((x) => x.id === p.id) === i,
    )
    .slice(0, 10);
  if (items.length === 0) return null;
  return (
    <section className="mt-16">
      <h2 className="mb-5 text-center text-sm font-semibold uppercase tracking-[0.15em]">
        {tr("Complétez le look", "أكمل إطلالتك")}
      </h2>
      <ScrollRow>
        {items.map((p) => (
          <div key={p.id} className={ROW_ITEM}>
            <ProductCard product={p} />
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}

function BackInStockForm({
  productId,
  variantId,
  locale,
}: {
  productId: string;
  variantId: string | null;
  locale: "fr" | "ar";
}) {
  const { tr } = useI18n();
  const { user } = useAuth();
  const [contact, setContact] = useState(user?.email ?? "");
  const [subscribed, setSubscribed] = useState(false);

  const subMut = useMutation({
    mutationFn: () => {
      const val = contact.trim();
      const isEmail = val.includes("@");
      return subscribeBackInStock({
        data: {
          productId,
          variantId,
          phone: isEmail ? "" : val,
          email: isEmail ? val : "",
          locale,
        },
      });
    },
    onSuccess: (res) => {
      setSubscribed(true);
      toast.success(
        res.already_subscribed
          ? tr("Vous êtes déjà inscrit à cette alerte stock.", "أنت مسجل مسبقاً في هذا التنبيه.")
          : tr(
              "Alerte enregistrée ! Nous vous préviendrons dès le retour en stock.",
              "تم تسجيل التنبيه! سنعلمك فور توفر المنتج.",
            ),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!contact.trim()) return;
    subMut.mutate();
  }

  return (
    <div className="border border-[#e5e5e5] bg-[#f8f8f8] p-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
        <Bell className="h-4 w-4 text-black" />
        {tr("Être prévenu dès le retour en stock", "أعلمني فور توفر المنتج مجدداً")}
      </div>
      {subscribed ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-black">
          <Check className="h-4 w-4" />
          {tr("Alerte activée pour cet article.", "تم تفعيل التنبيه لهذا المنتج.")}
        </p>
      ) : (
        <form onSubmit={onSubmit} className="mt-2.5 flex flex-col gap-2 sm:flex-row">
          <Input
            required
            dir="ltr"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder={tr(
              "Téléphone (+216…) ou E-mail",
              "رقم الهاتف (+216…) أو البريد الإلكتروني",
            )}
            className="h-9 bg-white text-xs"
          />
          <Button type="submit" size="sm" disabled={subMut.isPending} className="h-9 shrink-0">
            {subMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {tr("M'alerter", "نبّهني")}
          </Button>
        </form>
      )}
    </div>
  );
}

function ProductReviewForm({ productId, slug }: { productId: string; slug: string }) {
  const { tr } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");

  const reviewMut = useMutation({
    mutationFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("submit_product_review", {
        _product_id: productId,
        _rating: rating,
        _title: title.trim() || null,
        _comment: comment.trim() || null,
      });
      if (error) throw error;
      return data as { is_verified: boolean };
    },
    onSuccess: (res) => {
      setTitle("");
      setComment("");
      toast.success(
        res.is_verified
          ? tr("Merci ! Votre avis d'achat vérifié est publié.", "شكراً! تم نشر تقييمك المؤكد.")
          : tr("Merci ! Votre avis a été enregistré.", "شكراً! تم تسجيل تقييمك."),
      );
      qc.invalidateQueries({ queryKey: ["public", "product", slug] });
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  if (!user) {
    return (
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/25 px-5 py-4 text-sm">
        <p className="text-muted-foreground">
          {tr(
            "Vous avez commandé cet article ? Connectez-vous pour partager votre avis.",
            "هل طلبت هذا المنتج؟ سجّل الدخول لمشاركة تقييمك.",
          )}
        </p>
        <Button asChild size="sm" variant="outline">
          <Link to="/auth">{tr("Se connecter", "تسجيل الدخول")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        reviewMut.mutate();
      }}
      className="mt-6 space-y-3 rounded-2xl border bg-card p-5"
    >
      <p className="text-sm font-semibold">{tr("Laisser un avis", "إضافة تقييم")}</p>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setRating(n)}
            aria-label={`${n} / 5`}
            className="p-0.5 transition hover:scale-110"
          >
            <Star
              className={cn(
                "h-6 w-6",
                n <= rating ? "fill-warning text-warning" : "text-muted-foreground/40",
              )}
            />
          </button>
        ))}
        <span className="ms-2 text-xs text-muted-foreground">{rating}/5</span>
      </div>
      <Input
        maxLength={120}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={tr("Titre court (facultatif)", "عنوان قصير (اختياري)")}
        className="text-sm"
      />
      <Textarea
        rows={3}
        maxLength={2000}
        required
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={tr(
          "Qualité, taille, livraison… Partagez votre retour d'expérience.",
          "الجودة، المقاس، التوصيل… شاركنا تجربتك.",
        )}
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={reviewMut.isPending || !comment.trim()}>
          {reviewMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {tr("Publier mon avis", "نشر التقييم")}
        </Button>
      </div>
    </form>
  );
}
