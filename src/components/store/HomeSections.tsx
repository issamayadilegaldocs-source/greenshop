import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { shopQuery } from "@/lib/shop.functions";
import { useI18n } from "@/lib/i18n";
import { ProductCard } from "./ProductCard";
import { PhotoBanner } from "./PhotoBanner";
import { ROW_ITEM, ScrollRow } from "./ScrollRow";

const WRAP = "mx-auto w-full px-4 pt-14 lg:w-4/5";

/** Themed product row fed by a category slug (same look as the reference home rows). */
export function CategoryRow({
  title,
  slug,
  sort = "new",
}: {
  title: string;
  slug: string;
  sort?: "new" | "popular" | "price_asc" | "relevance";
}) {
  const { tr } = useI18n();
  const { data, isPending } = useQuery(shopQuery({ c: slug, sort }));
  const items = data?.items ?? [];
  if (!isPending && items.length === 0) return null;
  return (
    <section
      className={`${WRAP} overflow-x-clip [contain-intrinsic-size:auto_520px] [content-visibility:auto]`}
    >
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Link
          to="/shop"
          search={{ c: slug }}
          className="text-xs font-semibold uppercase tracking-wide underline underline-offset-4"
        >
          {tr("Voir plus", "عرض المزيد")}
        </Link>
      </div>
      <ScrollRow>
        {isPending
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className={ROW_ITEM}>
                <div className="aspect-[3/4] animate-pulse bg-muted" />
                <div className="mt-3 h-3 w-1/2 animate-pulse bg-muted" />
                <div className="mt-2 h-3 w-4/5 animate-pulse bg-muted" />
              </div>
            ))
          : items.slice(0, 10).map((p) => (
              <div key={p.id} className={ROW_ITEM}>
                <ProductCard product={p} />
              </div>
            ))}
      </ScrollRow>
    </section>
  );
}

/** Three brand banners side by side. */
export function TriBanners() {
  const tiles = [
    { name: "tri-1", photoId: 30981355, q: "Maison" },
    { name: "tri-2", photoId: 4339598, q: "Atelier Soleil" },
    { name: "tri-3", photoId: 4108801, q: "Maison Noura Maison" },
  ];
  return (
    <section className={WRAP}>
      <div className="grid gap-3.5 md:grid-cols-3">
        {tiles.map((t) => (
          <Link key={t.name} to="/shop" search={{ q: t.q }}>
            <PhotoBanner
              photoId={t.photoId}
              text={`/demo/banners/${t.name}-text.svg`}
              className="aspect-[600/340]"
            />
          </Link>
        ))}
      </div>
    </section>
  );
}

export function WideBanner({
  photoId,
  extraIds,
  to,
}: {
  photoId: number;
  extraIds?: number[];
  to: string;
}) {
  return (
    <section className={WRAP}>
      <Link to="/shop" search={{ q: to }} className="block">
        <PhotoBanner
          photoId={photoId}
          {...(extraIds ? { extraIds } : {})}
          text="/demo/banners/wide-1-text.svg"
          className="aspect-[1600/400]"
        />
      </Link>
    </section>
  );
}

/** Grey "Les marques à la une" strip with brand cards. */
export function BrandsStrip({ brands }: { brands: string[] }) {
  const { tr } = useI18n();
  if (brands.length === 0) return null;
  return (
    <section className="mt-16 bg-[#f6f6f6] py-12">
      <h2 className="text-center text-xs font-semibold uppercase tracking-[0.2em]">
        {tr("Les marques à la une", "العلامات المميزة")}
      </h2>
      <div className="mx-auto mt-8 flex w-full gap-4 overflow-x-auto px-4 [scrollbar-width:none] lg:w-4/5 lg:px-0 [&::-webkit-scrollbar]:hidden">
        {brands.map((b) => (
          <Link
            key={b}
            to="/shop"
            search={{ q: b }}
            className="grid h-24 min-w-[190px] flex-1 place-items-center rounded-2xl bg-white px-4 text-center text-sm font-extrabold uppercase tracking-wide shadow-sm transition hover:shadow-md"
          >
            {b}
          </Link>
        ))}
      </div>
    </section>
  );
}

/** SEO copy block + popular searches, shown above the footer like the reference. */
export function SeoBlock({ storeName }: { storeName: string }) {
  const { tr } = useI18n();
  const popular = [
    "Sneakers",
    "Robes",
    "Montres",
    "Parfums",
    "Jeans",
    "Sacs",
    "Maquillage",
    "Décoration",
  ];
  return (
    <section className="mx-auto mt-16 w-full px-4 lg:w-4/5">
      <div className="space-y-4 rounded-2xl bg-[#f6f6f6] p-8 text-[13px] leading-6 text-muted-foreground">
        <p>
          {tr(
            `Plongez au cœur de l'univers ${storeName}, votre plateforme de référence pour le shopping en ligne en Tunisie. Nous avons sélectionné pour vous le meilleur des tendances mode, beauté et maison, avec livraison partout en Tunisie et paiement à la réception.`,
            `اكتشف عالم ${storeName}، وجهتك المفضلة للتسوق عبر الإنترنت في تونس. اخترنا لك أفضل صيحات الموضة والجمال والمنزل مع التوصيل لكامل تونس والدفع عند الاستلام.`,
          )}
        </p>
        <h2 className="text-base font-semibold text-foreground">
          {tr(
            `${storeName} : large catalogue, meilleurs prix et produits authentiques`,
            `${storeName}: كتالوج واسع وأفضل الأسعار`,
          )}
        </h2>
        <p>
          {tr(
            "Que vous cherchiez des vêtements, des chaussures, des montres, des parfums, du maquillage ou de la décoration, vous trouverez tout ce qu'il vous faut au même endroit, avec des offres renouvelées chaque semaine.",
            "سواء كنت تبحث عن ملابس أو أحذية أو ساعات أو عطور أو مكياج أو ديكور، ستجد كل ما تحتاجه في مكان واحد مع عروض متجددة كل أسبوع.",
          )}
        </p>
        <h3 className="font-semibold text-foreground">
          {tr(`Recherches populaires sur ${storeName}`, "عمليات البحث الشائعة")}
        </h3>
        <p className="flex flex-wrap gap-x-2">
          {popular.map((p, i) => (
            <span key={p}>
              <Link to="/shop" search={{ q: p }} className="hover:underline">
                {p}
              </Link>
              {i < popular.length - 1 && <span className="ps-2 text-border">|</span>}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}
