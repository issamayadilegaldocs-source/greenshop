import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { shopQuery } from "@/lib/shop.functions";
import { pickLocale, useI18n, type Locale } from "@/lib/i18n";
import {
  imageFor,
  type CustomGridConfig,
  type FeatureBlockConfig,
  type HomeCategoryCard,
  type HomeImage,
} from "@/lib/home-config";
import { slugifyBrand } from "@/lib/brand-slug";
import { ProductCard } from "./ProductCard";
import { PhotoBanner } from "./PhotoBanner";
import { ROW_ITEM, ScrollRow } from "./ScrollRow";

const WRAP = "mx-auto w-full px-4 pt-14 lg:w-4/5";

/** Themed product row fed by a category slug or filter (drest.tn homepage rhythm). */
export function CategoryRow({
  title,
  slug,
  sort = "new",
  sale = false,
}: {
  title: string;
  slug?: string;
  sort?: "new" | "popular" | "price_asc" | "relevance";
  sale?: boolean;
}) {
  const { tr } = useI18n();
  const input = { ...(slug ? { c: slug } : {}), sort, ...(sale ? { sale: true } : {}) };
  // Fetch a row only when it nears the viewport: the home page used to fire every row at once.
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  const { data, isPending } = useQuery({ ...shopQuery(input), enabled: near });
  const items = data?.items ?? [];
  if (near && !isPending && items.length === 0) return null;
  const search: Record<string, unknown> = { sort };
  if (slug) search["c"] = slug;
  if (sale) search["sale"] = true;
  return (
    <section
      ref={ref}
      className={`${WRAP} overflow-x-clip [contain-intrinsic-size:auto_520px] [content-visibility:auto]`}
    >
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 className="text-lg font-medium tracking-tight text-black md:text-[22px]">{title}</h2>
        <Link
          to="/shop"
          search={search as never}
          className="text-xs font-semibold uppercase tracking-wide text-[#111111] underline underline-offset-4 hover:text-black"
        >
          {tr("Voir Plus", "عرض المزيد")}
        </Link>
      </div>
      <ScrollRow>
        {isPending
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className={ROW_ITEM}>
                <div className="drest-skeleton aspect-[10/13]" />
                <div className="drest-skeleton mt-3 h-3 w-1/2" />
                <div className="drest-skeleton mt-2 h-3 w-4/5" />
              </div>
            ))
          : items.slice(0, 12).map((p) => (
              <div key={p.id} className={ROW_ITEM}>
                <ProductCard product={p} />
              </div>
            ))}
      </ScrollRow>
    </section>
  );
}

const GRID = ["", "grid-cols-1", "md:grid-cols-2", "md:grid-cols-3", "md:grid-cols-2"];

/** Banners uploaded in the admin: one full width, or a grid of two to four. */
export function ImageBanners({ items }: { items: HomeImage[] }) {
  const { locale } = useI18n();
  if (items.length === 0) return null;
  return (
    <section className={WRAP}>
      <div className={`grid gap-3.5 ${GRID[Math.min(items.length, 4)]}`}>
        {items.map((item, i) => (
          <a key={i} href={item.link} className="group block overflow-hidden">
            <img
              src={imageFor(item, locale)}
              alt={pickLocale(item, "alt", locale) || pickLocale(item, "title", locale)}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
            />
          </a>
        ))}
      </div>
    </section>
  );
}

/** Three brand banners side by side with subtle hover zoom. */
export function TriBanners() {
  const tiles = [
    { name: "tri-1", photoId: 30981355, q: "Maison", alt: "Cook Art, jusqu'à -40%" },
    { name: "tri-2", photoId: 4339598, q: "Atelier Soleil", alt: "Travel Bag, jusqu'à -45%" },
    { name: "tri-3", photoId: 4108801, q: "Maison Noura Maison", alt: "Linjolie, jusqu'à -50%" },
  ];
  return (
    <section className={WRAP}>
      <div className="grid gap-3.5 md:grid-cols-3">
        {tiles.map((t) => (
          <Link key={t.name} to="/shop" search={{ q: t.q }} className="group block overflow-hidden">
            <PhotoBanner
              photoId={t.photoId}
              text={`/demo/banners/${t.name}-text.svg`}
              alt={t.alt}
              className="aspect-[600/340] transition-transform duration-500 group-hover:scale-[1.02]"
            />
          </Link>
        ))}
      </div>
    </section>
  );
}

export function WideBanner({ photoId, to }: { photoId: number; to: string }) {
  return (
    <section className={WRAP}>
      <Link to="/shop" search={{ q: to }} className="group block overflow-hidden">
        <PhotoBanner
          photoId={photoId}
          text="/demo/banners/wide-1-text.svg"
          alt="Seaside, jusqu'à -60% sur les chaussures et accessoires"
          className="aspect-[1600/400] transition-transform duration-500 group-hover:scale-[1.01]"
        />
      </Link>
    </section>
  );
}

/** Bordered brand grid. */
export function BrandsStrip({ brands, title }: { brands: string[]; title?: string }) {
  const { tr } = useI18n();
  if (brands.length === 0) return null;
  return (
    <section
      id="marques"
      className="mx-auto mt-16 w-full max-w-[1360px] scroll-mt-56 px-4 md:px-8 lg:scroll-mt-24"
    >
      <h2 className="mb-5 text-xl font-extrabold tracking-tight text-black md:text-[26px]">
        {title || tr("Marques populaires", "العلامات المميزة")}
      </h2>
      <div className="grid grid-cols-3 border-s border-t border-[#e5e5e5] md:grid-cols-4 lg:grid-cols-6">
        {brands.map((b) => (
          <Link
            key={b}
            to="/brands/$slug"
            params={{ slug: slugifyBrand(b) }}
            className="grid h-20 place-items-center border-b border-e border-[#e5e5e5] px-3 text-center text-xs font-extrabold uppercase tracking-wider text-black hover:bg-black hover:text-white md:h-24 md:text-sm"
          >
            {b}
          </Link>
        ))}
      </div>
    </section>
  );
}

const CARD_COLS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-2 md:grid-cols-3",
  4: "grid-cols-2 md:grid-cols-4",
  6: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6",
};

const CARD_ASPECT: Record<CustomGridConfig["aspect"], string> = {
  portrait: "aspect-[3/4]",
  square: "aspect-square",
  landscape: "aspect-[4/3]",
};

/** Editable visual grid of category / collection cards (used by featured_categories & grid_*). */
export function CustomCategoryGrid({
  title,
  cards,
  columns = 6,
  aspect = "portrait",
  localeOverride,
}: {
  title: string;
  cards: HomeCategoryCard[];
  columns?: 2 | 3 | 4 | 6;
  aspect?: CustomGridConfig["aspect"];
  localeOverride?: Locale;
}) {
  const { tr, locale: i18nLocale } = useI18n();
  const locale = localeOverride ?? i18nLocale;
  if (cards.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-[1360px] px-4 pt-14 md:px-8">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-extrabold tracking-tight text-black md:text-[26px]">{title}</h2>
        <Link to="/shop" className="text-sm font-semibold text-black underline">
          {tr("Tout voir", "عرض الكل")}
        </Link>
      </div>
      <div className={`grid gap-3.5 ${CARD_COLS[columns] ?? CARD_COLS[4]}`}>
        {cards.map((card, i) => {
          const cardTitle = pickLocale(card, "title", locale);
          const cardSub = pickLocale(card, "subtitle", locale);
          return (
            <a key={i} href={card.link} className="group flex flex-col gap-2">
              <span
                className={`relative block overflow-hidden bg-[#f3f3f3] ${CARD_ASPECT[aspect]}`}
              >
                {card.image ? (
                  <img
                    src={card.image}
                    alt={cardTitle}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : (
                  <span className="grid h-full w-full place-items-center text-xs text-[#999]">
                    {cardTitle || `#${i + 1}`}
                  </span>
                )}
              </span>
              {cardTitle && <span className="text-sm font-bold text-black">{cardTitle}</span>}
              {cardSub && <span className="text-xs text-[#666666]">{cardSub}</span>}
            </a>
          );
        })}
      </div>
    </section>
  );
}

/** Editable split image + editorial/promo text + CTA button block (feature_*). */
export function FeatureSplitBlock({
  title,
  config,
  localeOverride,
}: {
  title: string;
  config: FeatureBlockConfig;
  localeOverride?: Locale;
}) {
  const { locale: i18nLocale } = useI18n();
  const locale = localeOverride ?? i18nLocale;
  const img =
    locale === "ar" && config.image_ar ? config.image_ar : config.image_fr || config.image_ar;
  const badge = pickLocale(config, "badge", locale);
  const body = pickLocale(config, "body", locale);
  const cta = pickLocale(config, "cta", locale);

  const themeCls =
    config.theme === "dark"
      ? "bg-[#111111] text-white"
      : config.theme === "accent"
        ? "bg-[#14532d] text-white"
        : config.theme === "white"
          ? "border border-[#e5e5e5] bg-white text-black"
          : "bg-[#f6f6f6] text-black";

  const mutedCls =
    config.theme === "dark" || config.theme === "accent" ? "text-white/75" : "text-[#555555]";

  const btnCls =
    config.theme === "dark" || config.theme === "accent"
      ? "bg-white text-black hover:bg-neutral-200"
      : "bg-black text-white hover:bg-neutral-800";

  return (
    <section className={WRAP}>
      <div className={`grid overflow-hidden rounded-2xl md:grid-cols-2 ${themeCls}`}>
        <div
          className={`relative min-h-[260px] bg-black/5 ${
            config.image_side === "right" ? "md:order-2" : ""
          }`}
        >
          {img ? (
            <img
              src={img}
              alt={title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="grid h-full min-h-[260px] place-items-center text-xs opacity-50">
              Image
            </div>
          )}
        </div>
        <div className="flex flex-col justify-center gap-3 p-8 md:p-12">
          {badge && (
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] opacity-80">
              {badge}
            </span>
          )}
          <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">{title}</h2>
          {body && <p className={`text-sm leading-relaxed ${mutedCls}`}>{body}</p>}
          {cta && (
            <div className="pt-2">
              <a
                href={config.link}
                className={`inline-flex items-center rounded-full px-6 py-2.5 text-xs font-bold uppercase tracking-wider transition ${btnCls}`}
              >
                {cta}
              </a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** SEO copy block + popular searches, matching drest.tn editorial block above the footer. */
export function SeoBlock({ storeName }: { storeName: string }) {
  const { tr } = useI18n();
  const popular = [
    "Baskets Femme",
    "Robes",
    "Montres",
    "Parfums",
    "Jeans",
    "Sacs",
    "Maquillage",
    "Cuisine & Décoration",
  ];
  return (
    <section className="mx-auto mt-16 w-full px-4 lg:w-4/5">
      <div className="space-y-4 bg-[#f6f6f6] p-8 text-[13px] leading-6 text-[#666666]">
        <p>
          {tr(
            `Plongez au cœur de l'univers ${storeName}, votre plateforme de référence pour le shopping en ligne en Tunisie. Nous avons sélectionné pour vous le meilleur des tendances internationales, créant un espace où qualité rime avec accessibilité. Notre mission : vous offrir l'abondance avec les meilleurs prix du marché pour une expérience d'achat fluide, intuitive et totalement sécurisée.`,
            `اكتشف عالم ${storeName}، وجهتك المفضلة للتسوق عبر الإنترنت في تونس. اخترنا لك أفضل الصيحات العالمية لنوفر لك الجودة بأفضل الأسعار وتجربة تسوق سلسة وآمنة.`,
          )}
        </p>
        <h2 className="text-base font-medium text-black">
          {tr(
            `${storeName} : Large catalogue, meilleurs prix et produits authentiques sur toutes les catégories`,
            `${storeName}: كتالوج واسع، أفضل الأسعار ومنتجات أصلية في جميع الأقسام`,
          )}
        </h2>
        <p>
          {tr(
            `Chez ${storeName}, nous sommes fiers de vous offrir une large gamme de produits authentiques et originaux pour répondre à tous vos besoins : vêtements, chaussures, montres, parfums, maquillage, petit électroménager et décoration, avec livraison rapide partout en Tunisie et paiement à la réception.`,
            `في ${storeName} نقدم لك تشكيلة واسعة من المنتجات الأصلية من ملابس وأحذية وساعات وعطور ومكياج وأجهزة منزلية وديكور مع توصيل سريع لكامل تونس والدفع عند الاستلام.`,
          )}
        </p>
        <h3 className="font-semibold text-black">
          {tr(`Recherches populaires sur ${storeName}`, `عمليات البحث الشائعة على ${storeName}`)}
        </h3>
        <p className="flex flex-wrap gap-x-2">
          {popular.map((p, i) => (
            <span key={p}>
              <Link to="/shop" search={{ q: p }} className="hover:text-black hover:underline">
                {p}
              </Link>
              {i < popular.length - 1 && <span className="ps-2 text-[#cfcfcf]">|</span>}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}
