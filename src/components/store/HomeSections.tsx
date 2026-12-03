import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { shopQuery } from "@/lib/shop.functions";
import { pickLocale, useI18n } from "@/lib/i18n";
import { imageFor, type HomeImage } from "@/lib/home-config";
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
export function BrandsStrip({ brands }: { brands: string[] }) {
  const { tr } = useI18n();
  if (brands.length === 0) return null;
  return (
    <section
      id="marques"
      className="mx-auto mt-16 w-full max-w-[1360px] scroll-mt-56 px-4 md:px-8 lg:scroll-mt-24"
    >
      <h2 className="mb-5 text-xl font-extrabold tracking-tight text-black md:text-[26px]">
        {tr("Marques populaires", "العلامات المميزة")}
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
