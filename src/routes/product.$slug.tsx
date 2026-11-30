import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Banknote,
  BadgeCheck,
  Heart,
  Minus,
  PackageX,
  Share2,
  Plus,
  RotateCcw,
  ShieldCheck,
  Star,
  Truck,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StoreLayout } from "@/components/store/StoreLayout";
import { JsonLd } from "@/components/store/JsonLd";
import { discountPercent } from "@/components/store/PriceTag";
import { ProductCard, ProductGrid } from "@/components/store/ProductCard";
import { ROW_ITEM, ScrollRow } from "@/components/store/ScrollRow";
import {
  absoluteAssetUrl,
  buildBreadcrumbJsonLd,
  buildProductJsonLd,
  canonicalUrl,
} from "@/lib/growth/seo";
import {
  homeProductsQuery,
  productQuery,
  type ProductDetail,
  type PublicVariant,
  type VariantAxis,
  type FacetOption,
  type Spec,
  type Review,
  type ProductImage,
} from "@/lib/shop.functions";
import {
  publicCategoriesQuery,
  storeSettingsQuery,
  type PublicCategory,
} from "@/lib/catalog.functions";
import { buildWhatsappExpressUrl } from "@/lib/commerce/conversion";
import { MAX_LINE_QTY, useCart } from "@/lib/cart";
import { recordRecentlyViewed, useWishlist } from "@/lib/wishlist";
import { pickLocale, useI18n } from "@/lib/i18n";
import { formatDate, formatTND } from "@/lib/format";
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
  const { product, images, specs, axes, variants, reviews, related } = data;
  const savedInWish = wishlist.has(product.id);
  const [imageIndex, setImageIndex] = useState(0);
  const [selection, setSelection] = useState<Record<string, string>>(() => {
    const v = variants.find((x: PublicVariant) => x.available > 0) ?? variants[0];
    return v ? { ...v.options } : {};
  });
  const [qty, setQty] = useState(1);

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
  const parent = category?.parent_id
    ? categories.find((c) => c.id === category.parent_id)
    : undefined;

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

  function addToCart() {
    if (!variant) return;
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
  }

  function buyNow() {
    if (!variant || available <= 0) return;
    addToCart();
    navigate({ to: "/cart" });
  }

  const productJsonLd = useMemo(
    () =>
      JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Product",
        name: product.name_fr,
        description: (product.description_fr ?? "").slice(0, 500),
        image: images.map((i) => i.url),
        brand: product.brand ? { "@type": "Brand", name: product.brand } : undefined,
        sku: variant?.sku ?? product.sku,
        offers: {
          "@type": "Offer",
          priceCurrency: "TND",
          price: (promo ?? price).toFixed(3),
          availability:
            available > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        },
        ...(product.rating_count > 0
          ? {
              aggregateRating: {
                "@type": "AggregateRating",
                ratingValue: product.rating_avg.toFixed(1),
                reviewCount: product.rating_count,
              },
            }
          : {}),
      }).replace(/</g, "\\u003c"),
    [product, images, variant, promo, price, available],
  );

  return (
    <StoreLayout>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLd }} />
      <div className="mx-auto w-full px-4 py-8 lg:w-5/6">
        <nav
          className="mb-5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
          aria-label={tr("Fil d'Ariane", "مسار التنقل")}
        >
          <Link to="/" className="hover:text-foreground">
            {tr("Accueil", "الرئيسية")}
          </Link>
          <span>/</span>
          <Link to="/shop" className="hover:text-foreground">
            {tr("Boutique", "المتجر")}
          </Link>
          {parent && (
            <>
              <span>/</span>
              <Link to="/shop" search={{ c: parent.slug }} className="hover:text-foreground">
                {pickLocale(parent, "name", locale)}
              </Link>
            </>
          )}
          {category && (
            <>
              <span>/</span>
              <Link to="/shop" search={{ c: category.slug }} className="hover:text-foreground">
                {pickLocale(category, "name", locale)}
              </Link>
            </>
          )}
        </nav>

        <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="space-y-3">
            <div className="relative aspect-[4/5] overflow-hidden bg-muted">
              {images[imageIndex] ? (
                <img
                  src={images[imageIndex]!.url}
                  alt={images[imageIndex]!.alt ?? name}
                  width={900}
                  height={900}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="grid h-full w-full place-items-center font-display text-8xl font-bold text-primary/20">
                  {name.charAt(0)}
                </span>
              )}
              {off > 0 && (
                <span className="absolute start-3 top-3 rounded-full bg-foreground px-3 py-1 text-[11px] font-bold uppercase text-background">
                  {tr("Promo", "عرض")}
                </span>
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

          <div className="space-y-6">
            <div className="space-y-2">
              {product.brand && (
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  {product.brand}
                </p>
              )}
              <h1 className="text-2xl font-normal leading-tight md:text-[28px]">{name}</h1>
              {product.rating_count > 0 && (
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Stars value={product.rating_avg} /> {product.rating_avg.toFixed(1)} ·{" "}
                  {product.rating_count} {tr("avis", "تقييم")}
                </p>
              )}
            </div>

            <div>
              <p className="flex flex-wrap items-center gap-3">
                <span className="text-xl">{tr("Prix", "السعر")} :</span>
                <span className="text-lg font-medium">{formatTND(promo ?? price, locale)}</span>
                {off > 0 && (
                  <>
                    <span className="text-muted-foreground line-through">
                      {formatTND(price, locale)}
                    </span>
                    <span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs font-bold text-background">
                      -{off}%
                    </span>
                  </>
                )}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {tr("Taxes incluses", "شامل الضرائب")}
              </p>
            </div>

            {axes.map((axis: VariantAxis) => {
              const selected = axis.options.find((o: FacetOption) => o.id === selection[axis.id]);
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
                              "relative grid h-10 w-10 place-items-center rounded-full border-2 transition",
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

            <StockLine variant={variant} />

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-full border">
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
                className="min-w-[200px] flex-1 rounded-none text-xs font-semibold uppercase"
                disabled={!variant || available <= 0}
                onClick={addToCart}
              >
                {!variant
                  ? tr("Combinaison indisponible", "هذا الاختيار غير متوفر")
                  : available <= 0
                    ? tr("Épuisé", "نفد المخزون")
                    : tr("Ajouter au panier", "أضف إلى السلة")}
              </Button>
              <Button
                type="button"
                size="lg"
                className="min-w-[200px] flex-1 rounded-none text-xs font-semibold uppercase"
                disabled={!variant || available <= 0}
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
            {variant && available > 0 && (
              <Button
                asChild
                variant="outline"
                className="w-full border-emerald-600/40 text-emerald-700 hover:bg-emerald-50"
              >
                <a
                  href={buildWhatsappExpressUrl({
                    supportPhone: settings?.support_phone || "22000000",
                    productName: name,
                    variantLabel: variant.sku || null,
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
                  💬 {tr("Commande Express WhatsApp (1 clic)", "طلب سريع عبر واتساب (ضغطة واحدة)")}
                </a>
              </Button>
            )}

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
                    {tr("Livraison partout en Tunisie", "توصيل لكامل تونس")}
                  </li>
                  <li className="flex items-start gap-2">
                    <RotateCcw className="mt-0.5 h-4 w-4 shrink-0" />
                    {tr("Retours simples", "إرجاع سهل")}
                  </li>
                  <li className="flex items-start gap-2">
                    <Banknote className="mt-0.5 h-4 w-4 shrink-0" />
                    {tr("Paiement à la livraison", "الدفع عند الاستلام")}
                  </li>
                </ul>
              </div>
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide">
                  {tr("Paiement sécurisé", "دفع آمن")}
                </h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="rounded-full border px-3 py-1 text-[10px] font-semibold uppercase">
                    {tr("Espèces à la livraison", "نقداً عند الاستلام")}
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
                  {r.comment && <p className="mt-1 text-sm text-muted-foreground">{r.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <AlsoLike excludeSlug={product.slug} />

        {related.length > 0 && (
          <section className="mt-16">
            <h2 className="mb-5 text-center text-sm font-semibold uppercase tracking-[0.15em]">
              {tr("Produits similaires", "منتجات مشابهة")}
            </h2>
            <ProductGrid products={related} />
          </section>
        )}
      </div>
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
  return <p className="text-sm font-medium text-success">{tr("En stock", "متوفر")}</p>;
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
        {tab === "brand" && <p className="font-semibold uppercase">{brand}</p>}
      </div>
    </section>
  );
}

function AlsoLike({ excludeSlug }: { excludeSlug: string }) {
  const { tr } = useI18n();
  const { data } = useQuery(homeProductsQuery());
  const items = [...(data?.featured ?? []), ...(data?.best.items ?? [])]
    .filter((p, i, a) => p.slug !== excludeSlug && a.findIndex((x) => x.id === p.id) === i)
    .slice(0, 10);
  if (items.length === 0) return null;
  return (
    <section className="mt-16">
      <h2 className="mb-5 text-center text-sm font-semibold uppercase tracking-[0.15em]">
        {tr("Vous pourriez aussi aimer", "قد يعجبك أيضاً")}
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
