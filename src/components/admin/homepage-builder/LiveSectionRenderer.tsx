import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  Heart,
  ImagePlus,
  Mail,
  PackageCheck,
  Quote,
  RotateCcw,
  Ruler,
  Search,
  ShoppingBag,
  ShoppingCart,
  Star,
  Truck,
  User,
} from "lucide-react";
import { HeroCarousel } from "@/components/store/HeroCarousel";
import { FlashSaleBanner } from "@/components/store/FlashSaleBanner";
import { CategoryTile } from "@/components/store/CategoryTile";
import { Showcase3D } from "@/components/store/Showcase3D";
import { UNIVERSE_SLUGS, UniverseTiles } from "@/components/store/UniverseTiles";
import { ProductCard } from "@/components/store/ProductCard";
import { PhotoBanner } from "@/components/store/PhotoBanner";
import { ROW_ITEM, ScrollRow } from "@/components/store/ScrollRow";
import {
  BrandsStrip,
  CustomCategoryGrid,
  FeatureSplitBlock,
  ImageBanners,
  SeoBlock,
  TriBanners,
  WideBanner,
} from "@/components/store/HomeSections";
import { discountPercent } from "@/components/store/PriceTag";
import {
  categoryRow,
  customGridConfig,
  featureBlockConfig,
  featuredCategoriesConfig,
  heroExtrasConfig,
  homeImages,
  homeSlides,
  imageFor,
  newsletterConfig,
  productSectionExtras,
  testimonialsConfig,
  type HomeImage,
} from "@/lib/home-config";
import type { PublicCategory } from "@/lib/catalog.functions";
import { shopQuery, type ProductCardData } from "@/lib/shop.functions";
import { pickLocale } from "@/lib/i18n";
import type { BuilderLang, BuilderSection } from "./types";

export type StoreSettingsPreview = {
  store_name?: string | null;
  return_window_days?: number | null;
};

export type LiveStoreData = {
  categories: PublicCategory[];
  settings: StoreSettingsPreview;
  home: {
    featured: ProductCardData[];
    newest: ProductCardData[];
    best: { items: ProductCardData[] };
  };
};

function pTr(lang: BuilderLang, fr: string, ar: string) {
  return lang === "ar" ? ar : fr;
}

/** Realistic storefront header chrome rendered at the top of the live visual canvas. */
export function StorefrontPreviewHeader({
  settings,
  categories,
  previewLang,
  isMobile,
}: {
  settings: StoreSettingsPreview;
  categories: PublicCategory[];
  previewLang: BuilderLang;
  isMobile: boolean;
}) {
  const roots = categories.filter((c) => !c.parent_id).slice(0, 7);
  const storeName = settings.store_name || "Maison Noura";

  return (
    <div className="pointer-events-none select-none border-b border-[#e5e5e5] bg-white text-black">
      {/* Top announcement strip */}
      <div className="bg-black px-4 py-1.5 text-center text-[11px] font-medium text-white">
        {pTr(
          previewLang,
          "Livraison partout en Tunisie · Paiement à la livraison (COD)",
          "التوصيل إلى كامل تونس · الدفع عند الاستلام",
        )}
      </div>
      {/* Main header bar */}
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-3 md:px-6">
        <span className="font-display text-lg font-extrabold tracking-tight text-black">
          {storeName}
        </span>
        {!isMobile && (
          <div className="flex max-w-md flex-1 items-center gap-2 rounded-full border border-[#e0e0e0] bg-[#f7f7f7] px-3.5 py-1.5 text-xs text-[#666]">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {pTr(previewLang, "Rechercher un produit, une marque…", "ابحث عن منتج أو علامة…")}
            </span>
          </div>
        )}
        <div className="flex items-center gap-3 text-black">
          <span className="text-[11px] font-bold uppercase text-[#555]">
            {previewLang === "fr" ? "FR" : "عربي"}
          </span>
          <Heart className="h-4 w-4" />
          <User className="h-4 w-4" />
          <div className="relative">
            <ShoppingCart className="h-4 w-4" />
            <span className="absolute -end-1.5 -top-1.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-black text-[9px] font-bold text-white">
              2
            </span>
          </div>
        </div>
      </div>
      {/* Category nav bar */}
      {!isMobile && roots.length > 0 && (
        <div className="border-t border-[#efefef] px-4 py-2 md:px-6">
          <div className="mx-auto flex max-w-[1400px] items-center gap-5 overflow-hidden text-xs font-medium text-[#333]">
            {roots.map((c) => (
              <span key={c.id} className="whitespace-nowrap">
                {pickLocale(c, "name", previewLang)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Realistic storefront footer rendered at the bottom of the live visual canvas. */
export function StorefrontPreviewFooter({
  settings,
  previewLang,
}: {
  settings: StoreSettingsPreview;
  previewLang: BuilderLang;
}) {
  const storeName = settings.store_name || "Maison Noura";
  return (
    <div className="pointer-events-none select-none">
      <SeoBlock storeName={storeName} />
      <footer className="mt-12 border-t border-[#e5e5e5] bg-[#111111] px-6 py-10 text-xs text-white/70">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-base font-bold text-white">{storeName}</p>
            <p className="mt-1 text-white/60">
              {pTr(
                previewLang,
                "Mode, audio, électroménager & maison — livrés partout en Tunisie.",
                "أزياء، صوتيات، أجهزة منزلية وديكور — توصيل لكامل تونس.",
              )}
            </p>
          </div>
          <p className="text-[11px] text-white/50">
            © {new Date().getFullYear()} {storeName}
          </p>
        </div>
      </footer>
    </div>
  );
}

/** Product row rendered inside the builder canvas (shows an informative placeholder if 0 products match). */
function PreviewCategoryRow({
  title,
  slug,
  sort,
  sale,
  previewLang,
}: {
  title: string;
  slug?: string;
  sort: "new" | "popular" | "price_asc" | "relevance";
  sale: boolean;
  previewLang: BuilderLang;
}) {
  const input = { ...(slug ? { c: slug } : {}), sort, ...(sale ? { sale: true } : {}) };
  const { data, isPending } = useQuery(shopQuery(input));
  const items = data?.items ?? [];

  return (
    <section className="mx-auto w-full px-4 py-10 lg:w-4/5">
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 className="text-lg font-medium tracking-tight text-black md:text-[22px]">{title}</h2>
        <span className="text-xs font-semibold uppercase tracking-wide text-[#111111] underline underline-offset-4">
          {pTr(previewLang, "Voir Plus", "عرض المزيد")}
        </span>
      </div>
      {isPending ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="aspect-[10/13] animate-pulse rounded bg-[#f0f0f0]" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-[#f0f0f0]" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-[#f0f0f0]" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#d4d4d4] bg-[#fafafa] px-6 py-8 text-center text-xs text-[#666]">
          {pTr(
            previewLang,
            "Aucun produit ne correspond encore à ce filtre. Choisissez une autre catégorie ou désactivez « Promos uniquement » dans le panneau de droite.",
            "لا توجد منتجات مطابقة لهذا الفلتر حالياً. اختر قسماً آخر من اللوحة الجانبية.",
          )}
        </div>
      ) : (
        <ScrollRow>
          {items.slice(0, 10).map((p) => (
            <div key={p.id} className={ROW_ITEM}>
              <ProductCard product={p} />
            </div>
          ))}
        </ScrollRow>
      )}
    </section>
  );
}

function PreviewHeroTile({ item, previewLang }: { item: HomeImage; previewLang: BuilderLang }) {
  const title = pickLocale(item, "title", previewLang);
  return (
    <div className="relative flex min-h-[200px] flex-col justify-end overflow-hidden bg-[#ededed] p-6">
      <img
        src={imageFor(item, previewLang)}
        alt={pickLocale(item, "alt", previewLang) || title}
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover"
      />
      {title && (
        <span className="relative self-start bg-white px-4 py-3 text-lg font-extrabold text-black">
          {title}
        </span>
      )}
    </div>
  );
}

function PreviewProductSection({
  title,
  subtitle,
  products,
  previewLang,
}: {
  title: string;
  subtitle?: string;
  products: ProductCardData[];
  previewLang: BuilderLang;
}) {
  return (
    <section className="mx-auto w-full px-4 py-10 lg:w-4/5">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-medium tracking-tight text-black md:text-[22px]">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-[#666666]">{subtitle}</p>}
        </div>
        <span className="text-xs font-semibold uppercase tracking-wide text-[#111111] underline underline-offset-4">
          {pTr(previewLang, "Voir Plus", "عرض المزيد")}
        </span>
      </div>
      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#d4d4d4] bg-[#fafafa] px-6 py-8 text-center text-xs text-[#666]">
          {pTr(previewLang, "Aucun produit dans cette section.", "لا توجد منتجات في هذا القسم.")}
        </div>
      ) : (
        <ScrollRow>
          {products.slice(0, 10).map((p) => (
            <div key={p.id} className={ROW_ITEM}>
              <ProductCard product={p} />
            </div>
          ))}
        </ScrollRow>
      )}
    </section>
  );
}

function PreviewPromoBanners() {
  const tiles = [
    { name: "promo-1", photoId: 10497369, alt: "Atelier Soleil" },
    { name: "promo-2", photoId: 4339598, alt: "Urban Lab" },
    { name: "promo-3", photoId: 34043977, alt: "Petit Nuage" },
    { name: "promo-4", photoId: 6636262, alt: "Maison Noura" },
  ];
  return (
    <section className="mx-auto w-full px-4 py-10 lg:w-4/5">
      <div className="grid gap-3.5 md:grid-cols-2">
        {tiles.map((t) => (
          <PhotoBanner
            key={t.name}
            photoId={t.photoId}
            text={`/demo/banners/${t.name}-text.svg`}
            alt={t.alt}
            className="aspect-[2/1]"
          />
        ))}
      </div>
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-black px-6 py-5 text-white">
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
      </div>
    </section>
  );
}

/** Renders a single homepage section live inside the visual builder canvas. */
export function LiveSectionContent({
  section,
  data,
  previewLang,
  onSelectForEdit,
}: {
  section: BuilderSection;
  data: LiveStoreData;
  previewLang: BuilderLang;
  onSelectForEdit?: () => void;
}) {
  const { categories, settings, home } = data;
  const key = section.section_key;

  const derived = useMemo(() => {
    const roots = categories.filter((c) => !c.parent_id);
    const collections =
      roots.length === 1 ? categories.filter((c) => c.parent_id === roots[0]?.id) : roots;
    const allPromo = [...home.featured, ...home.newest, ...home.best.items]
      .filter((p, idx, arr) => arr.findIndex((x) => x.id === p.id) === idx)
      .filter((p) => p.promo_price != null && p.promo_price < p.price);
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
    return { roots, collections, promoProducts, brands, universes, maxOff, trendImage };
  }, [categories, home]);

  const title =
    (previewLang === "ar" ? section.title_ar : section.title_fr)?.trim() ||
    section.title_fr ||
    section.title_ar;
  const subtitle = (previewLang === "ar" ? section.subtitle_ar : section.subtitle_fr)?.trim() || "";

  if (key === "hero_banner") {
    const customSlides = homeSlides(section.config);
    const tiles = homeImages(section.config, "tiles");

    return (
      <div className="bg-white text-black">
        <div className="grid lg:grid-cols-[2fr_1fr]">
          <div className="min-w-0 [&_section]:h-full">
            <HeroCarousel
              slides={
                customSlides.length
                  ? customSlides.map((s) => ({
                      eyebrow: "",
                      title: pickLocale(s, "title", previewLang),
                      subtitle: pickLocale(s, "subtitle", previewLang),
                      cta: pickLocale(s, "cta", previewLang),
                      to: "/shop" as const,
                      image: "",
                      photoId: 0,
                      custom: {
                        src: imageFor(s, previewLang),
                        href: s.link,
                        eyebrow: pickLocale(s, "eyebrow", previewLang),
                        alt: pickLocale(s, "alt", previewLang),
                      },
                    }))
                  : [
                      {
                        eyebrow: pTr(previewLang, "La nouvelle collection", "تشكيلة الموسم"),
                        title:
                          title ||
                          pTr(
                            previewLang,
                            "L'essentiel au quotidien, choisi avec soin.",
                            "أساسيات الأناقة والمنزل لكل يوم",
                          ),
                        subtitle:
                          subtitle ||
                          pTr(
                            previewLang,
                            "Mode, audio, petit électroménager et objets pour la maison.",
                            "أزياء، صوتيات، أجهزة منزلية وديكور بتوصيل إلى 24 ولاية",
                          ),
                        cta: pTr(previewLang, "Découvrir la collection", "اكتشف التشكيلة"),
                        to: "/shop",
                        image: pTr(
                          previewLang,
                          "/demo/banners/hero-1-text.svg",
                          "/demo/banners/hero-1-text-ar.svg",
                        ),
                        photoId: 5868738,
                        extraIds: [5868278, 5868275],
                      },
                    ]
              }
            />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-1 lg:grid-rows-2">
            {tiles[0] ? (
              <PreviewHeroTile item={tiles[0]} previewLang={previewLang} />
            ) : (
              <div className="relative flex min-h-[200px] flex-col justify-end overflow-hidden bg-[#ededed] p-6">
                {derived.trendImage && (
                  <img
                    src={derived.trendImage}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                <span className="relative flex flex-col gap-1 self-start bg-white px-4 py-3 text-black">
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em]">
                    {pTr(previewLang, "Tendance", "الأكثر رواجاً")}
                  </span>
                  <span className="text-lg font-extrabold">
                    {pTr(previewLang, "Nouveautés", "وصل حديثاً")}
                  </span>
                  <span className="text-xs underline">
                    {pTr(previewLang, "Voir la sélection", "عرض التشكيلة")}
                  </span>
                </span>
              </div>
            )}
            {tiles[1] ? (
              <PreviewHeroTile item={tiles[1]} previewLang={previewLang} />
            ) : (
              <div className="flex min-h-[200px] flex-col justify-end gap-2 bg-[#c42020] p-6 text-white">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em]">
                  {pTr(previewLang, "Soldes", "تخفيضات")}
                </span>
                <span className="text-3xl font-extrabold leading-none lg:text-4xl">
                  {derived.maxOff > 0
                    ? pTr(previewLang, `Jusqu'à -${derived.maxOff}%`, `حتى -${derived.maxOff}%`)
                    : pTr(previewLang, "Les promos", "العروض")}
                </span>
                <span className="text-sm font-semibold underline">
                  {pTr(previewLang, "Acheter les soldes", "تسوق التخفيضات")}
                </span>
              </div>
            )}
          </div>
        </div>
        {(() => {
          const heroExtras = heroExtrasConfig(section.config);
          const defaultPerks = [
            {
              icon: Banknote,
              title: pTr(previewLang, "Paiement à la livraison", "الدفع عند الاستلام"),
              desc: pTr(previewLang, "Espèces au livreur (COD)", "نقداً عند استلام الطرد"),
            },
            {
              icon: Truck,
              title: pTr(previewLang, "Livraison 24–72h", "توصيل 24–72 ساعة"),
              desc: pTr(previewLang, "Partout sur les 24 gouvernorats", "لكامل الـ 24 ولاية"),
            },
            {
              icon: RotateCcw,
              title: pTr(previewLang, "Échange & Retour faciles", "إرجاع واستبدال سهل"),
              desc: pTr(
                previewLang,
                `Sous ${settings.return_window_days ?? 14} jours`,
                `خلال ${settings.return_window_days ?? 14} يوماً`,
              ),
            },
            {
              icon: PackageCheck,
              title: pTr(previewLang, "Suivi colis en direct", "تتبع مباشر للطرد"),
              desc: pTr(previewLang, "Suivre ma commande →", "تتبع طلبي ←"),
            },
          ];
          return (
            <>
              {heroExtras.show_flash_bar && <FlashSaleBanner />}
              {heroExtras.show_perks && (
                <section className="border-b border-[#e5e5e5] bg-white">
                  <div className="mx-auto grid max-w-[1400px] grid-cols-2 gap-3 px-4 py-4 md:grid-cols-4 md:gap-6 md:px-6">
                    {defaultPerks.map((def, idx) => {
                      const Icon = def.icon;
                      const custom = heroExtras.perks[idx];
                      const pTitle =
                        (custom ? pickLocale(custom, "title", previewLang) : "") || def.title;
                      const pDesc =
                        (custom ? pickLocale(custom, "desc", previewLang) : "") || def.desc;
                      return (
                        <div key={idx} className="flex items-center gap-2.5 text-xs">
                          <span className="grid h-9 w-9 shrink-0 place-items-center bg-[#f3f3f3] text-black">
                            <Icon className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="font-semibold text-black">{pTitle}</p>
                            <p className="text-[11px] text-[#666666]">{pDesc}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          );
        })()}
      </div>
    );
  }

  if (key.startsWith("row_")) {
    const row = categoryRow(section.config);
    return (
      <PreviewCategoryRow
        title={title || pTr(previewLang, "Nouvelle rangée", "صف جديد")}
        {...(row.slug ? { slug: row.slug } : {})}
        sort={row.sort}
        sale={row.sale}
        previewLang={previewLang}
      />
    );
  }

  if (key.startsWith("banner_")) {
    const items = homeImages(section.config);
    if (items.length > 0) return <ImageBanners items={items} />;
    if (key === "banner_tri") return <TriBanners />;
    if (key === "banner_wide") return <WideBanner photoId={20752060} to="Urban Lab" />;
    return (
      <section className="mx-auto w-full px-4 py-8 lg:w-4/5">
        <div
          onClick={onSelectForEdit}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#cfcfcf] bg-[#fafafa] px-6 py-12 text-center transition hover:border-primary hover:bg-primary/5"
        >
          <span className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary">
            <ImagePlus className="h-6 w-6" />
          </span>
          <p className="text-sm font-semibold text-black">
            {title || pTr(previewLang, "Bannière vide", "لافتة فارغة")}
          </p>
          <p className="max-w-sm text-xs text-[#666]">
            {pTr(
              previewLang,
              "Cliquez ici pour ajouter 1 à 4 images promotionnelles dans ce bloc.",
              "انقر هنا لإضافة من 1 إلى 4 صور ترويجية في هذا القسم.",
            )}
          </p>
        </div>
      </section>
    );
  }

  if (key.startsWith("grid_")) {
    const grid = customGridConfig(section.config);
    return (
      <CustomCategoryGrid
        title={title || pTr(previewLang, "Nos collections", "مجموعاتنا")}
        cards={grid.cards}
        columns={grid.columns}
        aspect={grid.aspect}
        localeOverride={previewLang}
      />
    );
  }

  if (key.startsWith("feature_")) {
    const feat = featureBlockConfig(section.config);
    return (
      <FeatureSplitBlock
        title={title || pTr(previewLang, "Bloc éditorial", "قسم ترويجي")}
        config={feat}
        localeOverride={previewLang}
      />
    );
  }

  if (key === "featured_categories") {
    const fc = featuredCategoriesConfig(section.config);
    const activeBrands = fc.custom_brands.length ? fc.custom_brands : derived.brands;
    const brandsTitle =
      pickLocale(fc, "brands_title", previewLang) ||
      pTr(previewLang, "Marques populaires", "العلامات المميزة");
    const trendingTitle =
      pickLocale(fc, "trending_title", previewLang) ||
      pTr(previewLang, "Tendances du moment", "الأكثر رواجاً الآن");

    if (fc.cards.length > 0) {
      return (
        <div>
          <CustomCategoryGrid
            title={title || pTr(previewLang, "Nos catégories", "أقسامنا")}
            cards={fc.cards}
            columns={fc.columns}
            localeOverride={previewLang}
          />
          {fc.show_brands && <BrandsStrip brands={activeBrands} title={brandsTitle} />}
          {fc.show_trending && (
            <PreviewProductSection
              title={trendingTitle}
              products={home.best.items}
              previewLang={previewLang}
            />
          )}
        </div>
      );
    }
    if (derived.universes.length >= 2) {
      return (
        <div>
          <UniverseTiles
            universes={derived.universes}
            categories={categories}
            title={title || pTr(previewLang, "Acheter par catégorie", "أقسامنا")}
          />
          {fc.show_brands && <BrandsStrip brands={activeBrands} title={brandsTitle} />}
          {fc.show_trending && (
            <PreviewProductSection
              title={trendingTitle}
              products={home.best.items}
              previewLang={previewLang}
            />
          )}
        </div>
      );
    }
    return (
      <section className="mx-auto max-w-7xl px-4 py-12">
        <h2 className="text-2xl font-semibold text-black md:text-3xl">
          {title || pTr(previewLang, "Nos univers", "أقسامنا")}
        </h2>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {derived.collections.slice(0, 6).map((c) => (
            <CategoryTile key={c.id} category={c} />
          ))}
        </div>
      </section>
    );
  }

  if (key === "best_sellers") {
    return (
      <PreviewProductSection
        title={title || pTr(previewLang, "Nos Meilleures Offres", "أفضل عروضنا")}
        subtitle={
          subtitle ||
          pTr(previewLang, "Les pièces préférées de nos clients", "المنتجات المفضلة لدى حرفائنا")
        }
        products={home.featured.length ? home.featured : home.best.items}
        previewLang={previewLang}
      />
    );
  }

  if (key === "special_offers") {
    return (
      <PreviewProductSection
        title={title || pTr(previewLang, "Ventes Flash", "تخفيضات سريعة")}
        subtitle={
          subtitle ||
          pTr(previewLang, "Profitez de nos remises du moment", "استفد من تخفيضاتنا الحالية")
        }
        products={derived.promoProducts}
        previewLang={previewLang}
      />
    );
  }

  if (key === "new_arrivals") {
    const customBanners = homeImages(section.config);
    const extras = productSectionExtras(section.config);
    const showcaseTitle =
      pickLocale(extras, "showcase_title", previewLang) ||
      pTr(previewLang, "Nouvelle collection", "التشكيلة الجديدة");
    return (
      <div>
        {extras.show_showcase_3d && <Showcase3D products={home.newest} title={showcaseTitle} />}
        {customBanners.length > 0 ? (
          <ImageBanners items={customBanners} />
        ) : (
          <PreviewPromoBanners />
        )}
        <PreviewProductSection
          title={title || pTr(previewLang, "Nouveautés", "وصل حديثاً")}
          subtitle={
            subtitle ||
            pTr(previewLang, "Derniers arrivages prêts à expédier", "أحدث المنتجات الجاهزة للشحن")
          }
          products={home.newest.slice(0, extras.limit)}
          previewLang={previewLang}
        />
      </div>
    );
  }

  if (key === "recently_viewed") {
    return (
      <PreviewProductSection
        title={title || pTr(previewLang, "Récemment consultés", "شاهدتها مؤخراً")}
        subtitle={
          subtitle ||
          pTr(
            previewLang,
            "Bloc personnalisé : affiche automatiquement les derniers produits vus par chaque visiteur",
            "قسم مخصص: يعرض آخر المنتجات التي تصفحها كل زائر تلقائياً",
          )
        }
        products={home.newest.slice(0, 5)}
        previewLang={previewLang}
      />
    );
  }

  if (key === "testimonials") {
    const tc = testimonialsConfig(section.config);
    const reviewList = tc.reviews.length
      ? tc.reviews.map((r) => ({
          name: r.name,
          rating: r.rating,
          text: pickLocale(r, "text", previewLang),
        }))
      : [
          {
            name: "Amira B. — Tunis",
            rating: 5,
            text: pTr(
              previewLang,
              "Commande reçue en 24h à Tunis, emballage soigné et paiement à la livraison très rassurant.",
              "وصلت الطلبية في 24 ساعة بتونس، تغليف ممتاز والدفع عند الاستلام مريح جداً.",
            ),
          },
          {
            name: "Mehdi K. — Sousse",
            rating: 5,
            text: pTr(
              previewLang,
              "Excellente qualité et suivi clair de la commande du début à la fin.",
              "جودة رائعة وتتبع واضح للطلبية من البداية إلى الاستلام.",
            ),
          },
          {
            name: "Ines M. — Sfax",
            rating: 5,
            text: pTr(
              previewLang,
              "Service client réactif et articles exactement conformes aux photos.",
              "خدمة حرفاء سريعة ومنتجات مطابقة تماماً للصور.",
            ),
          },
        ];
    const stepIcons = [Ruler, ShoppingBag, PackageCheck];
    const stepList = tc.steps.length
      ? tc.steps.map((st, idx) => ({
          icon: stepIcons[idx % stepIcons.length]!,
          label: pickLocale(st, "title", previewLang),
          text: pickLocale(st, "desc", previewLang),
        }))
      : [
          {
            icon: Ruler,
            label: pTr(previewLang, "Choisissez vos options", "اختر المواصفات"),
            text: pTr(previewLang, "Couleurs, tailles et caractéristiques.", "الألوان والمقاسات."),
          },
          {
            icon: ShoppingBag,
            label: pTr(previewLang, "Ajoutez vos articles", "أضف منتجاتك"),
            text: pTr(previewLang, "Sélectionnez la quantité souhaitée.", "حدد الكمية المطلوبة."),
          },
          {
            icon: PackageCheck,
            label: pTr(previewLang, "Commandez sereinement", "أكمل طلبك بسهولة"),
            text: pTr(
              previewLang,
              "Payez à la livraison, partout en Tunisie.",
              "ادفع عند الاستلام.",
            ),
          },
        ];

    return (
      <section className="mx-auto max-w-7xl px-4 py-12 text-black">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            {pickLocale(tc, "badge", previewLang) ||
              pTr(previewLang, "Confiance vérifiée", "ثقة مضمونة")}
          </p>
          <h2 className="mt-2 text-2xl font-semibold md:text-3xl">
            {title || pTr(previewLang, "Avis de nos clients", "آراء حرفائنا")}
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {reviewList.map((rev, idx) => (
            <div key={idx} className="rounded-2xl border border-[#e5e5e5] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex gap-0.5 text-amber-500">
                  {Array.from({ length: rev.rating }).map((_, i) => (
                    <Star key={i} className="h-4 w-4 fill-current" />
                  ))}
                </div>
                <Quote className="h-5 w-5 text-[#e5e5e5]" />
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#555]">« {rev.text} »</p>
              <p className="mt-4 text-xs font-semibold text-black">{rev.name}</p>
            </div>
          ))}
        </div>
        {tc.show_steps && (
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {stepList.map(({ icon: Icon, label, text }, idx) => (
              <li key={idx} className="rounded-2xl border border-[#e5e5e5] bg-white p-5">
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f3f3f3] text-black">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-display text-3xl font-semibold text-black/20">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                </div>
                <h3 className="mt-3 font-semibold text-black">{label}</h3>
                <p className="mt-1 text-xs text-[#666]">{text}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    );
  }

  if (key === "newsletter") {
    const nc = newsletterConfig(section.config);
    const boxCls =
      nc.theme === "dark"
        ? "bg-[#111111] text-white border-[#222]"
        : nc.theme === "light"
          ? "bg-white text-black border-[#e5e5e5]"
          : "bg-[#f7f7f7] text-black border-[#e5e5e5]";
    return (
      <section className="mx-auto max-w-7xl px-4 py-12">
        <div
          className={`flex flex-col items-start justify-between gap-6 rounded-3xl border p-8 md:flex-row md:items-center ${boxCls}`}
        >
          <div className="max-w-xl space-y-2">
            <div
              className={`inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide ${
                nc.theme === "dark" ? "text-amber-300" : "text-black"
              }`}
            >
              <Mail className="h-4 w-4" />
              {pickLocale(nc, "badge", previewLang) ||
                pTr(previewLang, "Newsletter", "النشرة البريدية")}
            </div>
            <h2 className="text-2xl font-bold">
              {title ||
                pTr(previewLang, "Restez informé de nos arrivages", "اشترك في نشرتنا البريدية")}
            </h2>
            <p className={`text-sm ${nc.theme === "dark" ? "text-white/75" : "text-[#555]"}`}>
              {subtitle ||
                pTr(
                  previewLang,
                  "Recevez nos offres privées et nouveaux produits en avant-première",
                  "احصل على عروضنا الخاصة وأحدث المنتجات أولاً",
                )}
            </p>
          </div>
          <div className="flex w-full max-w-md gap-2">
            <div
              className={`flex h-10 flex-1 items-center rounded-lg border px-3 text-xs ${
                nc.theme === "dark"
                  ? "border-white/20 bg-white/10 text-white/60"
                  : "border-[#d4d4d4] bg-white text-[#888]"
              }`}
            >
              {pickLocale(nc, "placeholder", previewLang) ||
                pTr(previewLang, "votre@email.tn", "بريدك@الإلكتروني.tn")}
            </div>
            <span
              className={`inline-flex h-10 items-center rounded-lg px-4 text-xs font-semibold ${
                nc.theme === "dark" ? "bg-white text-black" : "bg-black text-white"
              }`}
            >
              {pickLocale(nc, "button", previewLang) || pTr(previewLang, "S'inscrire", "اشترك")}
            </span>
          </div>
        </div>
      </section>
    );
  }

  return null;
}
