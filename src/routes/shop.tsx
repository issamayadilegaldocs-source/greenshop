import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { visualSearchProducts, type VisualSearchResult } from "@/lib/ai/visual-search.functions";
import { formatTND } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StoreLayout } from "@/components/store/StoreLayout";
import { JsonLd } from "@/components/store/JsonLd";
import { ProductGrid } from "@/components/store/ProductCard";
import { buildBreadcrumbJsonLd, canonicalUrl } from "@/lib/growth/seo";
import { publicCategoriesQuery, type PublicCategory } from "@/lib/catalog.functions";
import { shopQuery, type Facet, type ShopSort } from "@/lib/shop.functions";
import {
  encodeFilters,
  parseFilters,
  toShopInput,
  validateShopSearch,
  type ShopSearch,
} from "@/lib/shop-search";
import { pickLocale, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/shop")({
  validateSearch: validateShopSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const [res] = await Promise.all([
      context.queryClient.ensureQueryData(shopQuery(toShopInput(deps))),
      context.queryClient.ensureQueryData(publicCategoriesQuery()),
    ]);
    return {
      categoryName: res.category?.name_fr ?? null,
      categoryDescription: res.category?.description_fr ?? null,
      q: deps.q ?? null,
    };
  },
  head: ({ loaderData }) => {
    const title = loaderData?.categoryName
      ? `${loaderData.categoryName} — Maison Noura`
      : loaderData?.q
        ? `Recherche « ${loaderData.q} » — Maison Noura`
        : "Boutique — Maison Noura";
    const description =
      loaderData?.categoryDescription ||
      "Toutes les pièces Maison Noura, livrées partout en Tunisie avec paiement à la livraison.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: canonicalUrl("/shop") }],
    };
  },
  component: ShopPage,
});

const SORT_LABELS: Record<ShopSort, [string, string]> = {
  relevance: ["Par défaut", "الافتراضي"],
  new: ["Nouveautés", "الأحدث"],
  popular: ["Meilleures ventes", "الأكثر مبيعاً"],
  price_asc: ["Prix croissant", "السعر: من الأقل"],
  price_desc: ["Prix décroissant", "السعر: من الأعلى"],
  rating: ["Mieux notés", "الأعلى تقييماً"],
};

function buildPageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | "...")[] = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push("...");
  for (let i = left; i <= right; i++) pages.push(i);
  if (right < total - 1) pages.push("...");
  pages.push(total);
  return pages;
}

function ShopPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/shop" });
  const { tr, locale } = useI18n();
  const [filterOpen, setFilterOpen] = useState(false);
  const [visualBusy, setVisualBusy] = useState(false);
  const [visualResult, setVisualResult] = useState<VisualSearchResult | null>(null);
  const { data } = useSuspenseQuery(shopQuery(toShopInput(search)));
  const { data: categories } = useSuspenseQuery(publicCategoriesQuery());
  const filters = parseFilters(search.f);
  const selectedBrands = useMemo(
    () => (search.b ? search.b.split(",").filter(Boolean) : []),
    [search.b],
  );
  const brands = data.brands ?? [];
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  const go = (patch: { [K in keyof ShopSearch]?: ShopSearch[K] | undefined }, resetPage = true) => {
    const merged: Record<string, unknown> = { ...search, ...patch };
    if (resetPage) delete merged["page"];
    for (const k of Object.keys(merged))
      if (merged[k] === undefined || merged[k] === "" || merged[k] === false) delete merged[k];
    navigate({ search: validateShopSearch(merged) });
  };

  const category = data.category;
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // Full ancestor chain for breadcrumb (e.g. Accueil / Femme / Chaussures femme / Baskets Femme)
  const ancestors = useMemo(() => {
    const chain: PublicCategory[] = [];
    let cur = category?.parent_id ? catById.get(category.parent_id) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.parent_id ? catById.get(cur.parent_id) : undefined;
    }
    return chain;
  }, [category, catById]);

  const children = useMemo(
    () =>
      category
        ? categories.filter((c) => c.parent_id === category.id)
        : categories.filter((c) => !c.parent_id),
    [categories, category],
  );
  const parent = category?.parent_id ? catById.get(category.parent_id) : undefined;
  const siblings = useMemo(
    () => (parent ? categories.filter((c) => c.parent_id === parent.id) : []),
    [categories, parent],
  );

  // Pills mirror drest.tn: show children when viewing a parent category, or siblings + "TOUTES" (parent) when on a leaf category.
  const pillCats = category ? (children.length > 0 ? children : siblings) : children;
  const showAllAsParent = !!category && children.length === 0 && !!parent;
  const allPillSlug = showAllAsParent ? parent.slug : undefined;
  const allPillActive = !category || (children.length > 0 && !!category);

  const title = category
    ? pickLocale(category, "name", locale)
    : search.q
      ? tr(`Résultats pour « ${search.q} »`, `نتائج البحث عن «${search.q}»`)
      : tr("Boutique", "المتجر");

  const activeCount =
    Object.values(filters).reduce((n, v) => n + v.length, 0) +
    selectedBrands.length +
    (search.sale ? 1 : 0) +
    (search.min !== undefined ? 1 : 0) +
    (search.max !== undefined ? 1 : 0);

  const startIdx = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const endIdx = Math.min(data.page * data.pageSize, data.total);

  return (
    <StoreLayout>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Accueil", path: "/" },
          ...(category
            ? [
                ...ancestors.map((a) => ({ name: a.name_fr, path: `/shop?c=${a.slug}` })),
                { name: category.name_fr, path: `/shop?c=${category.slug}` },
              ]
            : [{ name: "Boutique", path: "/shop" }]),
        ])}
      />
      <div className="mx-auto w-full max-w-[1440px] px-3 py-6 sm:px-6">
        <nav
          className="flex flex-wrap items-center gap-1.5 text-xs text-[#666666]"
          aria-label={tr("Fil d'Ariane", "مسار التنقل")}
        >
          <Link to="/" className="hover:text-black">
            {tr("Accueil", "الرئيسية")}
          </Link>
          {category ? (
            <>
              {ancestors.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1.5">
                  <span>/</span>
                  <Link to="/shop" search={{ c: a.slug }} className="hover:text-black">
                    {pickLocale(a, "name", locale)}
                  </Link>
                </span>
              ))}
              <span>/</span>
              <span className="font-semibold text-black">
                {pickLocale(category, "name", locale)}
              </span>
            </>
          ) : (
            <>
              <span>/</span>
              <span className="font-semibold text-black">{tr("Boutique", "المتجر")}</span>
            </>
          )}
        </nav>

        <h1 className="mt-4 text-[clamp(26px,3.4vw,40px)] font-light leading-[1.15] text-black">
          {title}
        </h1>

        {pillCats.length > 0 && (
          <div
            role="tablist"
            aria-label={tr("Sous-catégories", "الأقسام الفرعية")}
            className="mt-5 flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <Link
              to="/shop"
              search={allPillSlug ? { c: allPillSlug } : {}}
              className={cn(
                "inline-flex h-[38px] shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-xs font-semibold uppercase tracking-[0.04em] transition",
                allPillActive
                  ? "border-black bg-black text-white"
                  : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
              )}
            >
              {tr("Toutes", "الكل")}
            </Link>
            {pillCats.map((c) => {
              const isCurrent = category?.id === c.id;
              return (
                <Link
                  key={c.id}
                  to="/shop"
                  search={{ c: c.slug }}
                  aria-current={isCurrent ? "page" : undefined}
                  className={cn(
                    "inline-flex h-[38px] shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-xs font-semibold uppercase tracking-[0.04em] transition",
                    isCurrent
                      ? "border-black bg-black text-white"
                      : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
                  )}
                >
                  {pickLocale(c, "name", locale)}
                </Link>
              );
            })}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              size="icon"
              onClick={() => setFilterOpen(true)}
              className="relative h-10 w-10 rounded-none bg-black text-white hover:bg-[#1a1a1a]"
              aria-label={tr("Ouvrir les filtres", "فتح التصفية")}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {activeCount > 0 && (
                <span className="absolute -end-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#c42020] px-1 text-[10px] font-bold text-white">
                  {activeCount}
                </span>
              )}
            </Button>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-black">
                {tr("Trier par :", "ترتيب حسب :")}
              </span>
              <Select
                value={search.sort ?? "relevance"}
                onValueChange={(v) => go({ sort: v === "relevance" ? undefined : (v as ShopSort) })}
              >
                <SelectTrigger
                  className="h-9 w-44 rounded-full border-[#cfcfcf] bg-white px-4 text-xs font-medium text-black sm:w-48"
                  aria-label={tr("Trier", "ترتيب")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(SORT_LABELS) as ShopSort[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {tr(SORT_LABELS[k][0], SORT_LABELS[k][1])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(activeCount > 0 || search.q) && (
              <Button
                variant="ghost"
                size="sm"
                className="h-9 rounded-full text-xs text-[#666666] hover:text-black"
                onClick={() =>
                  go({
                    f: undefined,
                    min: undefined,
                    max: undefined,
                    q: undefined,
                    b: undefined,
                    sale: undefined,
                  })
                }
              >
                <X className="h-3.5 w-3.5" /> {tr("Tout effacer", "مسح الكل")}
              </Button>
            )}
          </div>

          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#e5e5e5] bg-white px-3.5 text-xs font-medium text-[#222222] transition hover:border-black">
            {visualBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Camera className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{tr("Recherche photo IA", "البحث بالصورة")}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setVisualBusy(true);
                try {
                  const reader = new FileReader();
                  const dataUrl = await new Promise<string>((resolve, reject) => {
                    reader.onload = () => resolve(String(reader.result));
                    reader.onerror = reject;
                    reader.readAsDataURL(file);
                  });
                  const res = await visualSearchProducts({
                    data: {
                      imageDataUrl: dataUrl,
                      filenameHint: file.name,
                      locale: locale === "ar" ? "ar" : "fr",
                    },
                  });
                  setVisualResult(res);
                  toast.success(
                    tr(
                      `${res.matches.length} produit(s) similaire(s) trouvé(s)`,
                      `تم العثور على ${res.matches.length} منتج مشابه`,
                    ),
                  );
                } catch {
                  toast.error(tr("Erreur analyse image", "خطأ في تحليل الصورة"));
                } finally {
                  setVisualBusy(false);
                  e.target.value = "";
                }
              }}
            />
          </label>
        </div>

        <p className="mt-3 text-xs text-[#666666]">
          {data.total === 0
            ? tr("0 résultat", "0 نتيجة")
            : tr(
                `Affichage de ${startIdx}–${endIdx} sur ${data.total} résultats`,
                `عرض ${startIdx}–${endIdx} من ${data.total} نتيجة`,
              )}
        </p>

        {visualResult && (
          <div className="mt-4 space-y-3 border border-[#e5e5e5] bg-[#f8f8f8] p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-black">
                {tr("Produits similaires détectés par IA", "منتجات مشابهة بالذكاء الاصطناعي")}
                {visualResult.keywords.length > 0 && (
                  <span className="ms-2 text-xs font-normal text-[#666666]">
                    ({visualResult.keywords.join(", ")})
                  </span>
                )}
              </p>
              <Button size="sm" variant="ghost" onClick={() => setVisualResult(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
              {visualResult.matches.map((m) => (
                <Link
                  key={m.id}
                  to="/product/$slug"
                  params={{ slug: m.slug }}
                  className="border border-[#e5e5e5] bg-white p-2.5 text-xs hover:border-black"
                >
                  {m.image_url && (
                    <img
                      src={m.image_url}
                      alt={m.name_fr}
                      className="mb-2 h-28 w-full object-cover"
                    />
                  )}
                  <p className="line-clamp-1 font-medium text-[#111111]">
                    {locale === "ar" ? m.name_ar : m.name_fr}
                  </p>
                  <p className="font-bold text-black">
                    {formatTND(m.promo_price ?? m.price, locale)}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5">
          {data.items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 border border-dashed border-[#cfcfcf] p-12 text-center">
              <SearchX className="h-8 w-8 text-[#666666]" />
              <p className="font-medium text-black">
                {tr("Aucun produit ne correspond.", "لا توجد منتجات مطابقة.")}
              </p>
              <p className="text-sm text-[#666666]">
                {tr(
                  "Essayez d'autres mots ou retirez des filtres.",
                  "جرّب كلمات أخرى أو أزل بعض عوامل التصفية.",
                )}
              </p>
              <Button
                asChild
                variant="outline"
                className="rounded-none border-black text-black hover:bg-black hover:text-white"
              >
                <Link to="/shop">{tr("Voir tous les produits", "عرض كل المنتجات")}</Link>
              </Button>
            </div>
          ) : (
            <ProductGrid products={data.items} />
          )}

          {pages > 1 && (
            <nav
              aria-label={tr("Pagination", "تصفح الصفحات")}
              className="mt-10 flex items-center justify-center gap-1.5"
            >
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => go({ page: data.page - 1 }, false)}
                aria-label={tr("Page précédente", "الصفحة السابقة")}
                className="grid h-10 w-10 place-items-center rounded-full border border-[#e5e5e5] bg-white text-[#222222] transition hover:border-black disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
              </button>
              {buildPageNumbers(data.page, pages).map((entry, idx) =>
                entry === "..." ? (
                  <span key={`e-${idx}`} className="px-2 text-sm text-[#666666]">
                    …
                  </span>
                ) : (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => go({ page: entry }, false)}
                    aria-current={data.page === entry ? "page" : undefined}
                    className={cn(
                      "grid h-10 min-w-10 place-items-center rounded-full border px-3 text-sm font-medium transition",
                      data.page === entry
                        ? "border-[#111111] bg-[#111111] text-white"
                        : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
                    )}
                  >
                    {entry}
                  </button>
                ),
              )}
              <button
                type="button"
                disabled={data.page >= pages}
                onClick={() => go({ page: data.page + 1 }, false)}
                aria-label={tr("Page suivante", "الصفحة التالية")}
                className="grid h-10 w-10 place-items-center rounded-full border border-[#e5e5e5] bg-white text-[#222222] transition hover:border-black disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </nav>
          )}
        </div>
      </div>

      <FiltersModal
        open={filterOpen}
        onOpenChange={setFilterOpen}
        categories={categories}
        current={category}
        facets={data.facets}
        brands={brands}
        selectedBrands={selectedBrands}
        sale={!!search.sale}
        filters={filters}
        min={search.min}
        max={search.max}
        total={data.total}
        onCategory={(slug) => go({ c: slug, f: undefined })}
        onToggleFacet={(attr, opt) => {
          const cur = new Set(filters[attr] ?? []);
          if (cur.has(opt)) cur.delete(opt);
          else cur.add(opt);
          go({ f: encodeFilters({ ...filters, [attr]: [...cur] }) });
        }}
        onToggleBrand={(brand) => {
          const cur = new Set(selectedBrands);
          if (cur.has(brand)) cur.delete(brand);
          else cur.add(brand);
          const next = [...cur].join(",");
          go({ b: next || undefined });
        }}
        onToggleSale={(next) => go({ sale: next || undefined })}
        onPrice={(min, max) => go({ min, max })}
        onClearAll={() =>
          go({
            f: undefined,
            min: undefined,
            max: undefined,
            b: undefined,
            sale: undefined,
          })
        }
      />
    </StoreLayout>
  );
}

function FiltersModal({
  open,
  onOpenChange,
  categories,
  current,
  facets,
  brands,
  selectedBrands,
  sale,
  filters,
  min,
  max,
  total,
  onCategory,
  onToggleFacet,
  onToggleBrand,
  onToggleSale,
  onPrice,
  onClearAll,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  categories: PublicCategory[];
  current: PublicCategory | null;
  facets: Facet[];
  brands: { name: string; count: number }[];
  selectedBrands: string[];
  sale: boolean;
  filters: Record<string, string[]>;
  min: number | undefined;
  max: number | undefined;
  total: number;
  onCategory: (slug: string | undefined) => void;
  onToggleFacet: (attr: string, opt: string) => void;
  onToggleBrand: (brand: string) => void;
  onToggleSale: (next: boolean) => void;
  onPrice: (min: number | undefined, max: number | undefined) => void;
  onClearAll: () => void;
}) {
  const { tr, locale } = useI18n();
  const [activeTab, setActiveTab] = useState<string>("price");
  const [brandSearch, setBrandSearch] = useState("");
  const [pmin, setPmin] = useState(min?.toString() ?? "");
  const [pmax, setPmax] = useState(max?.toString() ?? "");

  useEffect(() => {
    setPmin(min?.toString() ?? "");
    setPmax(max?.toString() ?? "");
  }, [min, max]);

  const tabs = useMemo(() => {
    const list: { id: string; label: string; badge?: number }[] = [
      { id: "categories", label: tr("Catégories", "الأقسام") },
      {
        id: "price",
        label: tr("Prix", "السعر"),
        badge: (min !== undefined ? 1 : 0) + (max !== undefined ? 1 : 0),
      },
      ...(brands.length > 0
        ? [
            {
              id: "brands",
              label: tr("Marques", "العلامات"),
              badge: selectedBrands.length,
            },
          ]
        : []),
      { id: "sale", label: tr("Promotions", "التخفيضات"), badge: sale ? 1 : 0 },
      ...facets.map((f) => ({
        id: `facet:${f.id}`,
        label: pickLocale(f, "name", locale),
        badge: (filters[f.id] ?? []).length,
      })),
    ];
    return list;
  }, [brands.length, facets, filters, locale, max, min, sale, selectedBrands.length, tr]);

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTab)) setActiveTab(tabs[0]?.id ?? "price");
  }, [activeTab, tabs]);

  const roots = categories.filter((c) => !c.parent_id);
  const filteredBrands = brands.filter((b) =>
    b.name.toLowerCase().includes(brandSearch.trim().toLowerCase()),
  );
  const activeFacet = activeTab.startsWith("facet:")
    ? facets.find((f) => f.id === activeTab.slice(6))
    : undefined;

  function applyPrice(e: FormEvent) {
    e.preventDefault();
    const a = pmin.trim() === "" ? undefined : Number(pmin);
    const b = pmax.trim() === "" ? undefined : Number(pmax);
    onPrice(
      a !== undefined && Number.isFinite(a) && a >= 0 ? a : undefined,
      b !== undefined && Number.isFinite(b) && b >= 0 ? b : undefined,
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-[820px] flex-col gap-0 overflow-hidden rounded-none p-0">
        <DialogHeader className="border-b border-[#e5e5e5] px-5 py-4 text-start">
          <DialogTitle className="text-sm font-bold uppercase tracking-wider text-black">
            {tr("Filtres", "التصفية")}
          </DialogTitle>
        </DialogHeader>

        <div className="grid min-h-[340px] flex-1 grid-cols-[140px_1fr] overflow-hidden sm:grid-cols-[220px_1fr]">
          <div className="overflow-y-auto border-e border-[#e5e5e5] bg-[#f8f8f8]">
            {tabs.map((t) => {
              const isOn = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={cn(
                    "flex w-full items-center justify-between border-b border-[#e5e5e5] px-4 py-3 text-start text-xs font-medium transition",
                    isOn
                      ? "border-s-2 border-s-black bg-white font-semibold text-black"
                      : "text-[#666666] hover:bg-white/60 hover:text-black",
                  )}
                >
                  <span className="truncate">{t.label}</span>
                  {t.badge ? (
                    <span className="ms-1.5 rounded-full bg-black px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {t.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="overflow-y-auto bg-white p-5">
            {activeTab === "categories" && (
              <ul className="space-y-1 text-sm">
                <li>
                  <button
                    type="button"
                    onClick={() => onCategory(undefined)}
                    className={cn(
                      "w-full px-2 py-1.5 text-start transition hover:bg-[#f8f8f8]",
                      !current && "bg-[#f8f8f8] font-semibold text-black",
                    )}
                  >
                    {tr("Tous les produits", "كل المنتجات")}
                  </button>
                </li>
                {roots.map((r) => {
                  const kids = categories.filter((c) => c.parent_id === r.id);
                  const isOpen = current && (current.id === r.id || current.parent_id === r.id);
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => onCategory(r.slug)}
                        className={cn(
                          "w-full px-2 py-1.5 text-start transition hover:bg-[#f8f8f8]",
                          current?.id === r.id && "bg-[#f8f8f8] font-semibold text-black",
                        )}
                      >
                        {pickLocale(r, "name", locale)}
                      </button>
                      {isOpen && kids.length > 0 && (
                        <ul className="ms-3 border-s border-[#e5e5e5] ps-2">
                          {kids.map((k) => (
                            <li key={k.id}>
                              <button
                                type="button"
                                onClick={() => onCategory(k.slug)}
                                className={cn(
                                  "w-full px-2 py-1 text-start text-[#666666] hover:bg-[#f8f8f8] hover:text-black",
                                  current?.id === k.id && "font-semibold text-black",
                                )}
                              >
                                {pickLocale(k, "name", locale)}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {activeTab === "price" && (
              <form onSubmit={applyPrice} className="space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-black">
                  {tr("Fourchette de prix (DT)", "نطاق السعر (د.ت)")}
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    inputMode="decimal"
                    placeholder={tr("Min", "من")}
                    value={pmin}
                    onChange={(e) => setPmin(e.target.value)}
                    className="h-10 rounded-none border-[#cfcfcf]"
                    aria-label={tr("Prix minimum", "أدنى سعر")}
                  />
                  <span className="text-[#666666]">–</span>
                  <Input
                    type="number"
                    min={0}
                    inputMode="decimal"
                    placeholder={tr("Max", "إلى")}
                    value={pmax}
                    onChange={(e) => setPmax(e.target.value)}
                    className="h-10 rounded-none border-[#cfcfcf]"
                    aria-label={tr("Prix maximum", "أعلى سعر")}
                  />
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  className="h-9 rounded-none border-black px-5 text-xs font-semibold uppercase tracking-wider text-black hover:bg-black hover:text-white"
                >
                  {tr("Appliquer le prix", "تطبيق السعر")}
                </Button>
              </form>
            )}

            {activeTab === "brands" && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#666666]" />
                  <Input
                    type="search"
                    value={brandSearch}
                    onChange={(e) => setBrandSearch(e.target.value)}
                    placeholder={tr("Rechercher une marque…", "ابحث عن علامة…")}
                    className="h-9 rounded-none border-[#e5e5e5] ps-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  {filteredBrands.map((b) => {
                    const on = selectedBrands.includes(b.name);
                    return (
                      <button
                        key={b.name}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onToggleBrand(b.name)}
                        className="flex w-full items-center justify-between px-1 py-1.5 text-start text-sm hover:bg-[#f8f8f8]"
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              "grid h-4 w-4 place-items-center border border-[#cfcfcf]",
                              on && "border-black bg-black text-white",
                            )}
                          >
                            {on && <Check className="h-3 w-3" />}
                          </span>
                          <span className={cn(on ? "font-semibold text-black" : "text-[#222222]")}>
                            {b.name}
                          </span>
                        </span>
                        <span className="text-xs text-[#666666]">({b.count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === "sale" && (
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-black">
                  {tr("Offres & Promotions", "العروض والتخفيضات")}
                </p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sale}
                  onClick={() => onToggleSale(!sale)}
                  className="flex w-full items-center justify-between border border-[#e5e5e5] px-4 py-3 text-sm"
                >
                  <span className="font-medium text-[#111111]">
                    {tr("Uniquement les articles en promotion", "المنتجات المخفضة فقط")}
                  </span>
                  <span
                    className={cn(
                      "inline-flex h-5 w-9 items-center rounded-full p-0.5 transition",
                      sale ? "justify-end bg-black" : "justify-start bg-[#cfcfcf]",
                    )}
                  >
                    <span className="h-4 w-4 rounded-full bg-white" />
                  </span>
                </button>
              </div>
            )}

            {activeFacet && (
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-black">
                  {pickLocale(activeFacet, "name", locale)}
                </p>
                {activeFacet.type === "color" ? (
                  <div className="flex flex-wrap gap-2.5">
                    {activeFacet.options.map((o) => {
                      const on = (filters[activeFacet.id] ?? []).includes(o.id);
                      const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          title={label}
                          aria-label={label}
                          aria-pressed={on}
                          onClick={() => onToggleFacet(activeFacet.id, o.id)}
                          className={cn(
                            "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition",
                            on
                              ? "border-black bg-black text-white"
                              : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
                          )}
                        >
                          <span
                            className="h-4 w-4 rounded-full border border-black/15"
                            style={{ backgroundColor: o.color_hex ?? undefined }}
                          />
                          {label}
                        </button>
                      );
                    })}
                  </div>
                ) : activeFacet.options.every((o) => (o.label_fr || o.value).length <= 6) ? (
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                    {activeFacet.options.map((o) => {
                      const on = (filters[activeFacet.id] ?? []).includes(o.id);
                      const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => onToggleFacet(activeFacet.id, o.id)}
                          className={cn(
                            "h-9 rounded-full border px-2 text-xs font-semibold transition",
                            on
                              ? "border-black bg-black text-white"
                              : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {activeFacet.options.map((o) => {
                      const on = (filters[activeFacet.id] ?? []).includes(o.id);
                      const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => onToggleFacet(activeFacet.id, o.id)}
                          className="flex w-full items-center gap-2.5 px-1 py-1.5 text-start text-sm hover:bg-[#f8f8f8]"
                        >
                          <span
                            className={cn(
                              "grid h-4 w-4 place-items-center border border-[#cfcfcf]",
                              on && "border-black bg-black text-white",
                            )}
                          >
                            {on && <Check className="h-3 w-3" />}
                          </span>
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#e5e5e5] bg-white px-5 py-3">
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs font-semibold uppercase tracking-wider text-[#666666] underline underline-offset-4 hover:text-black"
          >
            {tr("Tout effacer", "مسح الكل")}
          </button>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-10 rounded-none bg-black px-6 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#1a1a1a]"
          >
            {tr(`Voir (${total})`, `عرض (${total})`)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
