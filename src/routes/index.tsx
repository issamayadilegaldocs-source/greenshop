import { HomeEditBar } from "@/components/store/HomeEditBar";
import { fetchHomeDrafts, withDrafts } from "@/lib/home-drafts";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Banknote,
  Loader2,
  Mail,
  PackageCheck,
  Quote,
  RotateCcw,
  Ruler,
  ShoppingBag,
  Star,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StoreLayout } from "@/components/store/StoreLayout";
import { FlashSaleBanner } from "@/components/store/FlashSaleBanner";
import { HeroCarousel } from "@/components/store/HeroCarousel";
import { CategoryTile } from "@/components/store/CategoryTile";
import { Showcase3D } from "@/components/store/Showcase3D";
import { UNIVERSE_SLUGS, UniverseTiles } from "@/components/store/UniverseTiles";
import { JsonLd } from "@/components/store/JsonLd";
import {
  buildHreflangLinks,
  buildOrganizationJsonLd,
  buildWebsiteSearchJsonLd,
  canonicalUrl,
} from "@/lib/growth/seo";
import {
  homepageSectionsQuery,
  publicCategoriesQuery,
  storeSettingsQuery,
  subscribeNewsletter,
  type PublicHomepageSection,
} from "@/lib/catalog.functions";
import { homeProductsQuery, type ProductCardData } from "@/lib/shop.functions";
import { ProductCard } from "@/components/store/ProductCard";
import { PhotoBanner } from "@/components/store/PhotoBanner";
import { ROW_ITEM, ScrollRow } from "@/components/store/ScrollRow";
import {
  BrandsStrip,
  CategoryRow,
  ImageBanners,
  SeoBlock,
  TriBanners,
  WideBanner,
} from "@/components/store/HomeSections";
import { TrendingProductsBlock } from "@/components/store/TrendingProductsBlock";
import { useRecentlyViewed } from "@/lib/wishlist";
import {
  categoryRow,
  deviceVisibilityClass,
  isShown,
  homeImages,
  homeOrder,
  homeSlides,
  imageFor,
  type HomeImage,
} from "@/lib/home-config";
import { pickLocale, useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";
import { discountPercent } from "@/components/store/PriceTag";

export const Route = createFileRoute("/")({
  head: ({ match }) => ({
    meta: [
      { title: "Maison Noura — Mode, Audio, Électroménager & Maison" },
      {
        name: "description",
        content:
          "Mode, audio, petit électroménager et objets pour la maison, livrés partout en Tunisie avec paiement à la réception.",
      },
      { property: "og:title", content: "Maison Noura — Mode, Audio, Électroménager & Maison" },
      {
        property: "og:description",
        content:
          "Découvrez nos sélections mode, audio, électroménager et déco, avec livraison partout en Tunisie.",
      },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "fr_TN" },
      { property: "og:site_name", content: "Maison Noura" },
      { property: "og:url", content: canonicalUrl("/") },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: buildHreflangLinks("/", match.search),
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(publicCategoriesQuery()),
      context.queryClient.ensureQueryData(storeSettingsQuery()),
      context.queryClient.ensureQueryData(homeProductsQuery()),
      context.queryClient.ensureQueryData(homepageSectionsQuery()),
    ]);
  },
  component: Index,
});

function Index() {
  const { t, tr, locale } = useI18n();
  const { data: categories } = useSuspenseQuery(publicCategoriesQuery());
  const { data: settings } = useSuspenseQuery(storeSettingsQuery());
  const { data: home } = useSuspenseQuery(homeProductsQuery());
  const { data: liveSections } = useSuspenseQuery(homepageSectionsQuery());
  // ?apercu=1 shows the saved drafts; only home page editors receive any.
  const [preview, setPreview] = useState(false);
  const [clickEditMode, setClickEditMode] = useState(false);
  const [focusSectionKey, setFocusSectionKey] = useState<string | null>(null);
  useEffect(
    () => setPreview(new URLSearchParams(window.location.search).get("apercu") === "1"),
    [],
  );
  const drafts = useQuery({
    queryKey: ["homepage-drafts"],
    queryFn: fetchHomeDrafts,
    enabled: preview,
  });
  const cmsSections = preview ? withDrafts(liveSections, drafts.data) : liveSections;
  const recent = useRecentlyViewed();

  const roots = categories.filter((c) => !c.parent_id);
  const collections =
    roots.length === 1 ? categories.filter((c) => c.parent_id === roots[0]?.id) : roots;

  const sectionMap = new Map<string, PublicHomepageSection>(
    (cmsSections ?? []).map((s) => [s.section_key, s]),
  );
  const heroConfig = sectionMap.get("hero_banner")?.config;
  const customSlides = homeSlides(heroConfig);
  const tiles = homeImages(heroConfig, "tiles");
  const isSectionOn = (key: string) => {
    const s = sectionMap.get(key);
    return s ? isShown(s) : true;
  };
  const sectionTitle = (key: string, fallbackFr: string, fallbackAr: string) => {
    const s = sectionMap.get(key);
    return s ? pickLocale(s, "title", locale) : tr(fallbackFr, fallbackAr);
  };
  const sectionSub = (key: string, fallbackFr: string, fallbackAr: string) => {
    const s = sectionMap.get(key);
    const val = s ? (locale === "ar" ? s.subtitle_ar : s.subtitle_fr) : null;
    return val || tr(fallbackFr, fallbackAr);
  };

  // Discounted products for Special Offers
  const allPromo = [...home.featured, ...home.newest, ...home.best.items]
    .filter((p, idx, arr) => arr.findIndex((x) => x.id === p.id) === idx)
    .filter((p) => p.promo_price != null && p.promo_price < p.price);
  // Keep "Offres spéciales" different from "Sélection phare" when there are enough discounted items.
  const shownIds = new Set(
    (home.featured.length ? home.featured : home.best.items).map((p) => p.id),
  );
  const freshPromo = allPromo.filter((p) => !shownIds.has(p.id));
  const promoProducts = freshPromo.length >= 5 ? freshPromo : allPromo;

  const brands = [
    ...new Set(
      [...home.featured, ...home.newest, ...home.best.items]
        .map((p) => p.brand?.trim())
        .filter((b): b is string => !!b),
    ),
  ].slice(0, 12);
  const universes = UNIVERSE_SLUGS.flatMap((slug) => roots.filter((c) => c.slug === slug));
  const maxOff = Math.max(0, ...allPromo.map((p) => discountPercent(p.price, p.promo_price)));
  const trendImage = home.newest.find((p) => p.image)?.image;
  const sections = homeOrder(cmsSections ?? []);

  return (
    <StoreLayout>
      <JsonLd
        data={[
          buildOrganizationJsonLd({
            name: settings.store_name || "Maison Noura",
            phone: settings.support_phone,
            email: settings.support_email,
          }),
          buildWebsiteSearchJsonLd(settings.store_name || "Maison Noura"),
        ]}
      />
      <HomeEditBar
        editMode={clickEditMode}
        onToggleEditMode={() => setClickEditMode((v) => !v)}
        focusSectionKey={focusSectionKey}
        onClearFocus={() => setFocusSectionKey(null)}
      />
      {isSectionOn("hero_banner") && (
        <>
          <div className="grid lg:grid-cols-[2fr_1fr]">
            <div className="min-w-0 [&_section]:h-full">
              <HeroCarousel
                slides={
                  customSlides.length
                    ? customSlides.map((s) => ({
                        eyebrow: "",
                        title: pickLocale(s, "title", locale),
                        subtitle: pickLocale(s, "subtitle", locale),
                        cta: pickLocale(s, "cta", locale),
                        to: "/shop" as const,
                        image: "",
                        photoId: 0,
                        custom: {
                          src: imageFor(s, locale),
                          href: s.link,
                          eyebrow: pickLocale(s, "eyebrow", locale),
                          alt: pickLocale(s, "alt", locale),
                        },
                      }))
                    : [
                        {
                          eyebrow: tr("La nouvelle collection", "تشكيلة الموسم"),
                          title: sectionTitle(
                            "hero_banner",
                            t("home.hero.title"),
                            "أساسيات الأناقة والمنزل لكل يوم",
                          ),
                          subtitle: sectionSub(
                            "hero_banner",
                            t("home.hero.subtitle"),
                            "أزياء، صوتيات، أجهزة منزلية وديكور بتوصيل إلى 24 ولاية",
                          ),
                          cta: tr("Découvrir la collection", "اكتشف التشكيلة"),
                          to: "/shop",
                          image: tr(
                            "/demo/banners/hero-1-text.svg",
                            "/demo/banners/hero-1-text-ar.svg",
                          ),
                          photoId: 5868738,
                          extraIds: [5868278, 5868275],
                        },
                        {
                          eyebrow: tr("Offres du moment", "عروض الموسم"),
                          title: tr("Les meilleures offres", "أفضل العروض"),
                          subtitle: tr(
                            "Profitez de nos remises du moment",
                            "استفد من تخفيضاتنا الحالية",
                          ),
                          cta: tr("Voir les offres", "عرض العروض"),
                          to: "/shop",
                          search: { sort: "price_asc" },
                          image: tr(
                            "/demo/banners/hero-2-text.svg",
                            "/demo/banners/hero-2-text-ar.svg",
                          ),
                          photoId: 15591723,
                          extraIds: [10497369, 4339598],
                        },
                        {
                          eyebrow: tr("Nouveautés", "وصل حديثاً"),
                          title: tr("Derniers arrivages", "أحدث المنتجات"),
                          subtitle: tr(
                            "Prêts à expédier partout en Tunisie",
                            "جاهزة للشحن في كامل تونس",
                          ),
                          cta: tr("Voir les nouveautés", "عرض الجديد"),
                          to: "/shop",
                          search: { sort: "new" },
                          image: tr(
                            "/demo/banners/hero-3-text.svg",
                            "/demo/banners/hero-3-text-ar.svg",
                          ),
                          photoId: 4108801,
                          extraIds: [14715785, 30981355],
                        },
                      ]
                }
              />
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-1 lg:grid-rows-2">
              {tiles[0] ? (
                <HeroTile item={tiles[0]} />
              ) : (
                <Link
                  to="/shop"
                  search={{ sort: "new" }}
                  className="relative flex min-h-[200px] flex-col justify-end overflow-hidden bg-[#ededed] p-6"
                >
                  {trendImage && (
                    <img
                      src={trendImage}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                  <span className="relative flex flex-col gap-1 self-start bg-white px-4 py-3 text-black">
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em]">
                      {tr("Tendance", "الأكثر رواجاً")}
                    </span>
                    <span className="text-lg font-extrabold">{tr("Nouveautés", "وصل حديثاً")}</span>
                    <span className="text-xs underline">
                      {tr("Voir la sélection", "عرض التشكيلة")}
                    </span>
                  </span>
                </Link>
              )}
              {tiles[1] ? (
                <HeroTile item={tiles[1]} />
              ) : (
                <Link
                  to="/shop"
                  search={{ sale: true, sort: "price_asc" }}
                  className="flex min-h-[200px] flex-col justify-end gap-2 bg-[#c42020] p-6 text-white"
                >
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em]">
                    {tr("Soldes", "تخفيضات")}
                  </span>
                  <span className="text-3xl font-extrabold leading-none lg:text-5xl">
                    {maxOff > 0
                      ? tr(`Jusqu'à -${maxOff}%`, `حتى -${maxOff}%`)
                      : tr("Les promos", "العروض")}
                  </span>
                  <span className="text-sm font-semibold underline">
                    {tr("Acheter les soldes", "تسوق التخفيضات")}
                  </span>
                </Link>
              )}
            </div>
          </div>
          <FlashSaleBanner />
          {/* 4-Pillar COD & Delivery Reassurance Strip */}
          <section className="border-b border-[#e5e5e5] bg-white">
            <div className="mx-auto grid max-w-[1400px] grid-cols-2 gap-3 px-4 py-4 md:grid-cols-4 md:gap-6 md:px-6">
              <div className="flex items-center gap-2.5 text-xs">
                <span className="grid h-9 w-9 shrink-0 place-items-center bg-[#f3f3f3] text-black">
                  <Banknote className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-semibold text-black">
                    {tr("Paiement à la livraison", "الدفع عند الاستلام")}
                  </p>
                  <p className="text-[11px] text-[#666666]">
                    {tr("Espèces au livreur (COD)", "نقداً عند استلام الطرد")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 text-xs">
                <span className="grid h-9 w-9 shrink-0 place-items-center bg-[#f3f3f3] text-black">
                  <Truck className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-semibold text-black">
                    {tr("Livraison 24–72h", "توصيل 24–72 ساعة")}
                  </p>
                  <p className="text-[11px] text-[#666666]">
                    {tr("Partout sur les 24 gouvernorats", "لكامل الـ 24 ولاية")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 text-xs">
                <span className="grid h-9 w-9 shrink-0 place-items-center bg-[#f3f3f3] text-black">
                  <RotateCcw className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-semibold text-black">
                    {tr("Échange & Retour faciles", "إرجاع واستبدال سهل")}
                  </p>
                  <p className="text-[11px] text-[#666666]">
                    {tr(
                      `Sous ${settings.return_window_days ?? 14} jours`,
                      `خلال ${settings.return_window_days ?? 14} يوماً`,
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 text-xs">
                <span className="grid h-9 w-9 shrink-0 place-items-center bg-[#f3f3f3] text-black">
                  <PackageCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-semibold text-black">
                    {tr("Suivi colis en direct", "تتبع مباشر للطرد")}
                  </p>
                  <p className="text-[11px] text-[#666666]">
                    <Link to="/track-order" className="font-medium text-black underline">
                      {tr("Suivre ma commande →", "تتبع طلبي ←")}
                    </Link>
                  </p>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {sections
        .filter((s) => s.section_key !== "hero_banner")
        .map((section) => {
          const key = section.section_key;
          const devCls = deviceVisibilityClass(section.config);
          const renderSection = (): ReactNode => {
            if (key.startsWith("row_")) {
              const row = categoryRow(section.config);
              return (
                <CategoryRow
                  key={key}
                  title={pickLocale(section as Record<string, unknown>, "title", locale)}
                  {...(row.slug ? { slug: row.slug } : {})}
                  sort={row.sort}
                  sale={row.sale}
                />
              );
            }
            if (key.startsWith("banner_")) {
              const items = homeImages(section.config);
              if (items.length) return <ImageBanners key={key} items={items} />;
              if (key === "banner_tri") return <TriBanners key={key} />;
              if (key === "banner_wide")
                return <WideBanner key={key} photoId={20752060} to="Urban Lab" />;
              return null;
            }
            if (key === "featured_categories") {
              if (universes.length >= 2)
                return (
                  <div key={key}>
                    <UniverseTiles
                      universes={universes}
                      categories={categories}
                      title={sectionTitle(
                        "featured_categories",
                        "Acheter par catégorie",
                        "أقسامنا",
                      )}
                    />
                    <BrandsStrip brands={brands} />
                    <ProductSection
                      title={tr("Tendances du moment", "الأكثر رواجاً الآن")}
                      products={home.best.items}
                      search={{ sort: "popular" }}
                    />
                  </div>
                );
              return (
                <section key={key} className="mx-auto max-w-7xl px-4 pt-16">
                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-semibold md:text-3xl">
                        {sectionTitle("featured_categories", t("home.categories.title"), "أقسامنا")}
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {sectionSub("featured_categories", "Explorez nos univers", "اكتشف أقسامنا")}
                      </p>
                    </div>
                    {roots.length > 0 && (
                      <Link
                        to="/categories"
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        {t("categories.title")} →
                      </Link>
                    )}
                  </div>
                  {collections.length === 0 ? (
                    <div className="mt-6 rounded-2xl border border-dashed p-12 text-center text-muted-foreground">
                      {t("home.categories.empty")}
                    </div>
                  ) : (
                    <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
                      {collections.map((c) => (
                        <CategoryTile key={c.id} category={c} />
                      ))}
                    </div>
                  )}
                </section>
              );
            }

            if (key === "best_sellers") {
              return (
                <ProductSection
                  key={key}
                  title={sectionTitle("best_sellers", "Nos Meilleures Offres", "أفضل عروضنا")}
                  subtitle={sectionSub(
                    "best_sellers",
                    "Les pièces préférées de nos clients",
                    "المنتجات المفضلة لدى حرفائنا",
                  )}
                  products={home.featured.length ? home.featured : home.best.items}
                  search={{ sort: "popular" }}
                />
              );
            }

            if (key === "special_offers") {
              return (
                <ProductSection
                  key={key}
                  title={sectionTitle("special_offers", "Ventes Flash", "تخفيضات سريعة")}
                  subtitle={sectionSub(
                    "special_offers",
                    "Profitez de nos remises du moment",
                    "استفد من تخفيضاتنا الحالية",
                  )}
                  products={promoProducts}
                  search={{ sort: "price_asc" }}
                />
              );
            }

            if (key === "new_arrivals") {
              return (
                <div key={key}>
                  <Showcase3D
                    products={home.newest}
                    title={tr("Nouvelle collection", "التشكيلة الجديدة")}
                  />
                  {homeImages(sectionMap.get("new_arrivals")?.config).length ? (
                    <ImageBanners items={homeImages(sectionMap.get("new_arrivals")?.config)} />
                  ) : (
                    <PromoBanners brands={brands} />
                  )}
                  <ProductSection
                    title={sectionTitle("new_arrivals", "Nouveautés", "وصل حديثاً")}
                    subtitle={sectionSub(
                      "new_arrivals",
                      "Derniers arrivages prêts à expédier",
                      "أحدث المنتجات الجاهزة للشحن",
                    )}
                    products={home.newest}
                    search={{ sort: "new" }}
                  />
                </div>
              );
            }

            if (key === "recently_viewed") {
              if (recent.length === 0) return null;
              return (
                <ProductSection
                  key={key}
                  title={sectionTitle("recently_viewed", "Récemment consultés", "شاهدتها مؤخراً")}
                  subtitle={sectionSub(
                    "recently_viewed",
                    "Reprenez là où vous vous êtes arrêté",
                    "تابع التصفح من حيث توقفت",
                  )}
                  products={recent}
                  search={{ sort: "relevance" }}
                />
              );
            }

            if (key === "testimonials") {
              return (
                <section key={key} className="mx-auto max-w-7xl px-4 pt-20">
                  <div className="mb-6">
                    <p className="label-stamp text-xs text-primary">
                      {tr("Confiance vérifiée", "ثقة مضمونة")}
                    </p>
                    <h2 className="mt-2 text-2xl font-semibold md:text-3xl">
                      {sectionTitle("testimonials", "Avis de nos clients", "آراء حرفائنا")}
                    </h2>
                  </div>
                  <div className="grid gap-4 md:grid-cols-3">
                    {[
                      {
                        name: "Amira B. — Tunis",
                        text: tr(
                          "Commande reçue en 24h à Tunis, emballage soigné et paiement à la livraison très rassurant.",
                          "وصلت الطلبية في 24 ساعة بتونس، تغليف ممتاز والدفع عند الاستلام مريح جداً.",
                        ),
                      },
                      {
                        name: "Mehdi K. — Sousse",
                        text: tr(
                          "Excellente qualité sur la machine espresso et suivi clair de la commande du début à la fin.",
                          "جودة رائعة لماكينة القهوة وتتبع واضح للطلبية من البداية إلى الاستلام.",
                        ),
                      },
                      {
                        name: "Ines M. — Sfax",
                        text: tr(
                          "Service client réactif et articles exactement conformes aux photos. Je recommande Maison Noura.",
                          "خدمة حرفاء سريعة ومنتجات مطابقة تماماً للصور. أنصح بدار نورة.",
                        ),
                      },
                    ].map((rev) => (
                      <div key={rev.name} className="rounded-2xl border bg-card p-5 shadow-card">
                        <div className="flex items-center justify-between">
                          <div className="flex gap-0.5 text-warning">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star key={i} className="h-4 w-4 fill-current" />
                            ))}
                          </div>
                          <Quote className="h-5 w-5 text-primary/20" />
                        </div>
                        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                          « {rev.text} »
                        </p>
                        <p className="mt-4 text-xs font-semibold">{rev.name}</p>
                      </div>
                    ))}
                  </div>

                  {/* How it works strip */}
                  <ol className="mt-10 grid gap-4 md:grid-cols-3">
                    {[
                      {
                        icon: Ruler,
                        title: tr("Choisissez vos options", "اختر المواصفات"),
                        text: tr(
                          "Comparez les couleurs, tailles et caractéristiques disponibles.",
                          "قارن الألوان والمقاسات والمواصفات المتوفرة.",
                        ),
                      },
                      {
                        icon: ShoppingBag,
                        title: tr("Ajoutez vos articles", "أضف منتجاتك"),
                        text: tr(
                          "Sélectionnez la quantité souhaitée, à l'unité.",
                          "حدد الكمية التي تريدها بالقطعة.",
                        ),
                      },
                      {
                        icon: PackageCheck,
                        title: tr("Commandez sereinement", "أكمل طلبك بسهولة"),
                        text: tr(
                          "Payez à la livraison, partout en Tunisie.",
                          "ادفع عند الاستلام أينما كنت في تونس.",
                        ),
                      },
                    ].map(({ icon: Icon, title, text }, index) => (
                      <li key={title} className="rounded-2xl border bg-card p-5 shadow-card">
                        <div className="flex items-center justify-between">
                          <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary-soft text-primary">
                            <Icon className="h-5 w-5" />
                          </span>
                          <span className="font-display text-4xl font-semibold text-primary">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                        </div>
                        <h3 className="mt-4 font-semibold">{title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                      </li>
                    ))}
                  </ol>
                </section>
              );
            }

            if (key === "newsletter") {
              return (
                <NewsletterSection
                  key={key}
                  title={sectionTitle(
                    "newsletter",
                    "Restez informé de nos arrivages",
                    "اشترك في نشرتنا البريدية",
                  )}
                  subtitle={sectionSub(
                    "newsletter",
                    "Recevez nos offres privées et nouveaux produits en avant-première",
                    "احصل على عروضنا الخاصة وأحدث المنتجات أولاً",
                  )}
                />
              );
            }

            return null;
          };
          const node = renderSection();
          if (!node) return null;
          if (clickEditMode) {
            return (
              <div
                key={key}
                className={`group/edit relative rounded-lg ring-2 ring-dashed ring-primary/40 transition hover:ring-primary ${devCls}`}
              >
                <button
                  type="button"
                  onClick={() => setFocusSectionKey(key)}
                  className="absolute end-3 top-3 z-30 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground shadow-md"
                >
                  {tr("Modifier ce bloc", "تعديل هذا القسم")} · {key}
                </button>
                {node}
              </div>
            );
          }
          return devCls ? (
            <div key={key} className={devCls}>
              {node}
            </div>
          ) : (
            node
          );
        })}

      {universes.length < 2 && <BrandsStrip brands={brands} />}
      <SeoBlock storeName={settings.store_name || "Maison Noura"} />
      <TrendingProductsBlock />
    </StoreLayout>
  );
}

/** One of the two tiles beside the carousel, with a picture uploaded in the admin. */
function HeroTile({ item }: { item: HomeImage }) {
  const { locale } = useI18n();
  const title = pickLocale(item, "title", locale);
  return (
    <a
      href={item.link}
      className="relative flex min-h-[200px] flex-col justify-end overflow-hidden bg-[#ededed] p-6"
    >
      <img
        src={imageFor(item, locale)}
        alt={pickLocale(item, "alt", locale) || title}
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover"
      />
      {title && (
        <span className="relative self-start bg-white px-4 py-3 text-lg font-extrabold text-black">
          {title}
        </span>
      )}
    </a>
  );
}

/** Promo banner images (demo artwork in /demo/banners): 2x2 brand tiles + wide flash-sale strip. */
function PromoBanners({ brands }: { brands: string[] }) {
  const tiles = [
    { name: "promo-1", photoId: 10497369, alt: "Atelier Soleil, profitez des meilleures offres" },
    { name: "promo-2", photoId: 4339598, alt: "Urban Lab, jusqu'à -50%" },
    { name: "promo-3", photoId: 34043977, alt: "Petit Nuage, essentiels" },
    { name: "promo-4", photoId: 6636262, alt: "Maison Noura, jusqu'à -50%" },
  ];
  return (
    <section className="mx-auto w-full px-4 pt-14 lg:w-4/5">
      <div className="grid gap-3.5 md:grid-cols-2">
        {tiles.map((t, i) => (
          <Link key={t.name} to="/shop" search={brands[i] ? { q: brands[i] } : {}}>
            <PhotoBanner
              photoId={t.photoId}
              text={`/demo/banners/${t.name}-text.svg`}
              alt={t.alt}
              className="aspect-[2/1]"
            />
          </Link>
        ))}
      </div>
      <Link
        to="/shop"
        search={{ sale: true, sort: "price_asc" }}
        className="mt-3.5 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-black px-6 py-5 text-white transition hover:bg-[#1a1a1a]"
      >
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
            Maison Noura
          </p>
          <p className="mt-1 text-lg font-semibold sm:text-xl">
            Offres Spéciales &amp; Ventes Flash — Paiement à la livraison
          </p>
        </div>
        <span className="rounded-full bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-black">
          Voir les promos →
        </span>
      </Link>
    </section>
  );
}

function NewsletterSection({ title, subtitle }: { title: string; subtitle: string }) {
  const { tr, locale } = useI18n();
  const [email, setEmail] = useState("");
  const sub = useMutation({
    mutationFn: () => subscribeNewsletter({ data: { email, locale } }),
    onSuccess: () => {
      setEmail("");
      toast.success(
        tr("Inscription confirmée ! Merci de votre confiance.", "تم الاشتراك بنجاح! شكراً لثقتك."),
      );
    },
    onError: (e) => toast.error(dbErrorMessage(e)),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    sub.mutate();
  }

  return (
    <section className="mx-auto max-w-7xl px-4 pt-20">
      <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border bg-primary-soft/60 p-8 md:flex-row md:items-center md:p-10">
        <div className="max-w-xl space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
            <Mail className="h-4 w-4" />
            {tr("Newsletter Maison Noura", "النشرة البريدية لدار نورة")}
          </div>
          <h2 className="text-2xl font-bold">{title}</h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <form onSubmit={onSubmit} className="flex w-full max-w-md gap-2">
          <Input
            type="email"
            required
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="votre@email.tn"
            className="bg-background"
          />
          <Button type="submit" disabled={sub.isPending}>
            {sub.isPending && <Loader2 className="animate-spin" />}
            {tr("S'inscrire", "اشترك")}
          </Button>
        </form>
      </div>
    </section>
  );
}

function ProductSection({
  title,
  subtitle,
  products,
  search,
}: {
  title: string;
  subtitle?: string;
  products: ProductCardData[];
  search: { sort: "relevance" | "new" | "popular" | "price_asc" };
}) {
  const { tr } = useI18n();
  if (!products.length) return null;
  return (
    <section className="mx-auto w-full lg:w-4/5 overflow-x-clip px-4 pt-14">
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 className="text-lg font-medium tracking-tight text-black md:text-[22px]">{title}</h2>
        <Link
          to="/shop"
          search={search}
          className="text-xs font-semibold uppercase tracking-wide text-[#111111] underline underline-offset-4 hover:text-black"
        >
          {tr("Voir Plus", "عرض المزيد")}
        </Link>
      </div>
      <ScrollRow>
        {products.slice(0, 12).map((p) => (
          <div key={p.id} className={ROW_ITEM}>
            <ProductCard product={p} />
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}
