import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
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
import { JsonLd } from "@/components/store/JsonLd";
import { buildOrganizationJsonLd, buildWebsiteSearchJsonLd, canonicalUrl } from "@/lib/growth/seo";
import {
  homepageSectionsQuery,
  publicCategoriesQuery,
  storeSettingsQuery,
  subscribeNewsletter,
  type PublicHomepageSection,
} from "@/lib/catalog.functions";
import { homeProductsQuery, type ProductCardData } from "@/lib/shop.functions";
import { ProductCard } from "@/components/store/ProductCard";
import { useRecentlyViewed } from "@/lib/wishlist";
import { pickLocale, useI18n } from "@/lib/i18n";
import { dbErrorMessage } from "@/lib/format";
import heroImage from "@/assets/hero-flatlay.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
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
    links: [{ rel: "canonical", href: canonicalUrl("/") }],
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
  const { data: cmsSections } = useSuspenseQuery(homepageSectionsQuery());
  const recent = useRecentlyViewed();

  const roots = categories.filter((c) => !c.parent_id);
  const collections =
    roots.length === 1 ? categories.filter((c) => c.parent_id === roots[0]?.id) : roots;

  const sectionMap = new Map<string, PublicHomepageSection>(
    (cmsSections ?? []).map((s) => [s.section_key, s]),
  );
  const isSectionOn = (key: string) => sectionMap.get(key)?.is_enabled ?? true;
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
  const promoProducts = [...home.featured, ...home.newest, ...home.best.items]
    .filter((p, idx, arr) => arr.findIndex((x) => x.id === p.id) === idx)
    .filter((p) => p.promo_price != null && p.promo_price < p.price);

  // Offers first (product rows right under the hero), categories after: same rhythm as the reference site.
  const PRIORITY = ["hero_banner", "best_sellers", "special_offers", "featured_categories"];
  const byPriority = (a: string, b: string) => {
    const ia = PRIORITY.indexOf(a);
    const ib = PRIORITY.indexOf(b);
    return (ia === -1 ? PRIORITY.length : ia) - (ib === -1 ? PRIORITY.length : ib);
  };
  const brands = [
    ...new Set(
      [...home.featured, ...home.newest, ...home.best.items]
        .map((p) => p.brand?.trim())
        .filter((b): b is string => !!b),
    ),
  ].slice(0, 12);
  const orderedKeysRaw =
    cmsSections && cmsSections.length > 0
      ? cmsSections.filter((s) => s.is_enabled).map((s) => s.section_key)
      : [
          "hero_banner",
          "featured_categories",
          "best_sellers",
          "special_offers",
          "new_arrivals",
          "recently_viewed",
          "testimonials",
          "newsletter",
        ];
  const orderedKeys = [...orderedKeysRaw].sort(byPriority);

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
      <FlashSaleBanner />
      {isSectionOn("hero_banner") && (
        <>
          <HeroCarousel
            slides={[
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
                image: heroImage,
              },
              {
                eyebrow: tr("Offres du moment", "عروض الموسم"),
                title: tr("Les meilleures offres", "أفضل العروض"),
                subtitle: tr("Profitez de nos remises du moment", "استفد من تخفيضاتنا الحالية"),
                cta: tr("Voir les offres", "عرض العروض"),
                to: "/shop",
                search: { sort: "price_asc" },
                image: heroImage,
              },
              {
                eyebrow: tr("Nouveautés", "وصل حديثاً"),
                title: tr("Derniers arrivages", "أحدث المنتجات"),
                subtitle: tr("Prêts à expédier partout en Tunisie", "جاهزة للشحن في كامل تونس"),
                cta: tr("Voir les nouveautés", "عرض الجديد"),
                to: "/shop",
                search: { sort: "new" },
                image: heroImage,
              },
            ]}
          />
        </>
      )}

      {orderedKeys
        .filter((k) => k !== "hero_banner")
        .map((key) => {
          if (key === "featured_categories") {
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
                title={sectionTitle("best_sellers", "Sélection phare", "الأكثر مبيعاً")}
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
                title={sectionTitle("special_offers", "Offres spéciales", "عروض خاصة")}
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

          if (key === "new_arrivals" && brands.length >= 2) {
            return (
              <div key={key}>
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
                <section className="mx-auto max-w-7xl px-4 pt-16">
                  <h2 className="mb-6 text-lg font-semibold">
                    {tr("Les marques à la une", "العلامات المميزة")}
                  </h2>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                    {brands.map((b) => (
                      <Link
                        key={b}
                        to="/shop"
                        search={{ q: b }}
                        className="grid aspect-[3/2] place-items-center border text-center text-sm font-bold uppercase tracking-wide transition hover:bg-foreground hover:text-background"
                      >
                        {b}
                      </Link>
                    ))}
                  </div>
                </section>
              </div>
            );
          }

          if (key === "new_arrivals") {
            return (
              <ProductSection
                key={key}
                title={sectionTitle("new_arrivals", "Nouveautés", "وصل حديثاً")}
                subtitle={sectionSub(
                  "new_arrivals",
                  "Derniers arrivages prêts à expédier",
                  "أحدث المنتجات الجاهزة للشحن",
                )}
                products={home.newest}
                search={{ sort: "new" }}
              />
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
                        <span className="font-display text-4xl font-semibold text-primary/20">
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
        })}
    </StoreLayout>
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
    <section className="mx-auto max-w-7xl overflow-x-clip px-4 pt-16">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
        </div>
        <Link
          to="/shop"
          search={search}
          className="text-xs font-semibold uppercase tracking-wide underline underline-offset-4"
        >
          {tr("Voir plus", "عرض المزيد")}
        </Link>
      </div>
      <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:thin]">
        {products.slice(0, 12).map((p) => (
          <div key={p.id} className="w-[44%] shrink-0 snap-start sm:w-[30%] lg:w-[23%]">
            <ProductCard product={p} />
          </div>
        ))}
      </div>
    </section>
  );
}
