import { logSearchTerm } from "@/lib/search-log";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueries, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, useDeferredValue } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Grid2x2,
  Grid3x3,
  Loader2,
  SearchX,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { visualSearchProducts, type VisualSearchResult } from "@/lib/ai/visual-search.functions";
import { formatTND } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FilterModal, type FilterDraft } from "@/components/store/FilterModal";
import { StoreLayout } from "@/components/store/StoreLayout";
import { JsonLd } from "@/components/store/JsonLd";
import { ProductGrid } from "@/components/store/ProductCard";
import { FilterBar } from "@/components/store/FilterBar";
import { buildBreadcrumbJsonLd, buildHreflangLinks, canonicalUrl } from "@/lib/growth/seo";
import { publicCategoriesQuery, type PublicCategory } from "@/lib/catalog.functions";
import { shopQuery, type ShopSort } from "@/lib/shop.functions";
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
  loader: async ({ context, deps, cause }) => {
    const opts = shopQuery(toShopInput(deps));
    if (typeof window === "undefined") {
      const [res] = await Promise.all([
        context.queryClient.ensureQueryData(opts),
        context.queryClient.ensureQueryData(publicCategoriesQuery()),
      ]);
      return {
        categorySlug: res.category?.slug ?? deps.c ?? null,
        categoryName: res.category?.name_fr ?? null,
        categoryDescription: res.category?.description_fr ?? null,
        q: deps.q ?? null,
      };
    }
    // Arriving from another page: wait, so the old page stays up instead of a blank suspended one.
    // Filtering in place does not wait; the deferred search keeps the current results visible.
    const loading = Promise.all([
      context.queryClient.prefetchQuery(opts),
      context.queryClient.prefetchQuery(publicCategoriesQuery()),
    ]);
    if (cause === "enter") await loading;
    const cached = context.queryClient.getQueryData(opts.queryKey);
    return {
      categorySlug: cached?.category?.slug ?? deps.c ?? null,
      categoryName: cached?.category?.name_fr ?? null,
      categoryDescription: cached?.category?.description_fr ?? null,
      q: deps.q ?? null,
    };
  },
  head: ({ loaderData, match }) => {
    const title = loaderData?.categoryName
      ? `${loaderData.categoryName} — Maison Noura`
      : loaderData?.q
        ? `Recherche « ${loaderData.q} » — Maison Noura`
        : "Boutique — Maison Noura";
    const description =
      loaderData?.categoryDescription ||
      "Toutes les pièces Maison Noura, livrées partout en Tunisie avec paiement à la livraison.";
    const canonicalPath = loaderData?.categorySlug
      ? `/shop?c=${encodeURIComponent(loaderData.categorySlug)}`
      : "/shop";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonicalUrl(canonicalPath) },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: buildHreflangLinks(canonicalPath, match.search),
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

let lastLoaded = { key: "", extra: 0 };

function ShopPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/shop" });
  const { tr, locale } = useI18n();
  const [filterOpen, setFilterOpen] = useState(false);
  const [visualBusy, setVisualBusy] = useState(false);
  const [visualResult, setVisualResult] = useState<VisualSearchResult | null>(null);
  // Suspense (not useQuery) so hydration waits for the data the server rendered with;
  // the deferred value keeps the previous results on screen while filters load.
  const shownSearch = useDeferredValue(search);
  const { data } = useSuspenseQuery(shopQuery(toShopInput(shownSearch)));
  const isFetching = shownSearch !== search;
  const { data: categories } = useSuspenseQuery(publicCategoriesQuery());
  const filters = parseFilters(search.f);
  const selectedBrands = useMemo(
    () => (search.b ? search.b.split(",").filter(Boolean) : []),
    [search.b],
  );
  const brands = data?.brands ?? [];
  const facets = data?.facets ?? [];
  const total = data?.total ?? 0;
  useEffect(() => {
    if (search.q?.trim()) logSearchTerm(search.q);
  }, [search.q]);
  const searchLimited = !!data && "searchLimited" in data && data.searchLimited;
  useEffect(() => {
    if (!searchLimited) return;
    toast.info(
      tr(
        "Trop de recherches pour le moment : voici tout le catalogue. Réessayez dans une minute.",
        "عمليات بحث كثيرة حالياً: هذه كل المنتجات. أعد المحاولة بعد دقيقة.",
      ),
    );
  }, [searchLimited, tr]);
  const pageSize = data?.pageSize ?? 64;
  const currentPage = data?.page ?? 1;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // "Charger plus" appends the following pages in place; numbered pages stay for SEO and deep links.
  const searchKey = JSON.stringify(shownSearch);
  const [loaded, setLoadedState] = useState(() => lastLoaded);
  // Remembered outside the component so Back from a product returns to the same length of list.
  const setLoaded = (next: typeof lastLoaded) => {
    lastLoaded = next;
    setLoadedState(next);
  };
  const extra = loaded.key === searchKey ? loaded.extra : 0;
  const nextPages = useQueries({
    queries: Array.from({ length: extra }, (_, i) =>
      shopQuery(toShopInput({ ...shownSearch, page: currentPage + 1 + i })),
    ),
  });
  const items = [...(data?.items ?? []), ...nextPages.flatMap((q) => q.data?.items ?? [])];
  const loadingMore = nextPages.some((q) => q.isLoading);

  const go = (patch: { [K in keyof ShopSearch]?: ShopSearch[K] | undefined }, resetPage = true) => {
    const merged: Record<string, unknown> = { ...search, ...patch };
    if (resetPage) delete merged["page"];
    for (const k of Object.keys(merged))
      if (merged[k] === undefined || merged[k] === "" || merged[k] === false) delete merged[k];
    navigate({ search: validateShopSearch(merged) });
  };

  const fromUrl = (): FilterDraft => ({
    b: selectedBrands,
    sale: !!search.sale,
    stock: !!search.stock,
    f: filters,
    min: search.min,
    max: search.max,
  });
  const [draft, setDraft] = useState<FilterDraft>(fromUrl);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [queued, setQueued] = useState(false);
  const routing = useRouterState({ select: (st) => st.isLoading });
  const [gridCols, setGridCols] = useState<3 | 4>(4);
  // keep the draft in sync with the URL (back button, chips) while the dialog is closed
  useEffect(() => {
    if (!filterOpen) setDraft(fromUrl());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterOpen, search.b, search.sale, search.stock, search.f, search.min, search.max]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const applyDraft = (next: FilterDraft) => {
    go({
      b: next.b.join(",") || undefined,
      sale: next.sale || undefined,
      stock: next.stock || undefined,
      f: encodeFilters(next.f),
      min: next.min,
      max: next.max,
    });
  };

  const commit = (next: FilterDraft) => {
    setDraft(next); // instant UI; the server request follows after a short debounce
    setQueued(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setQueued(false);
      applyDraft(next);
    }, 120);
  };

  const category = data?.category ?? null;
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
    (search.stock ? 1 : 0) +
    (search.min !== undefined ? 1 : 0) +
    (search.max !== undefined ? 1 : 0);

  const startIdx = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(currentPage * pageSize, total);
  const seen = Math.min((currentPage - 1) * pageSize + items.length, total);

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
            role="group"
            aria-label={tr("Sous-catégories", "الأقسام الفرعية")}
            className="mt-5 flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <Link
              to="/shop"
              search={allPillSlug ? { c: allPillSlug } : {}}
              className={cn(
                "inline-flex h-[38px] shrink-0 items-center whitespace-nowrap border px-4 text-xs font-semibold uppercase tracking-[0.04em] transition",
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
                    "inline-flex h-[38px] shrink-0 items-center whitespace-nowrap border px-4 text-xs font-semibold uppercase tracking-[0.04em] transition",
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

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y border-[#e5e5e5] bg-white py-2.5 lg:sticky lg:top-[68px] lg:z-30">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={() => setFilterOpen(true)}
              className="relative h-11 gap-2 rounded-none bg-black px-4 text-xs font-semibold uppercase tracking-wide text-white hover:bg-[#1a1a1a]"
              aria-label={tr("Ouvrir les filtres", "فتح التصفية")}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{tr("Filtres", "تصفية")}</span>
              {activeCount > 0 && (
                <span className="grid h-4 min-w-4 place-items-center rounded-full bg-[#c42020] px-1 text-[10px] font-bold text-white">
                  {activeCount}
                </span>
              )}
            </Button>

            <div className="hidden flex-wrap items-center gap-2 md:flex">
              <FilterBar
                facets={facets}
                filters={filters}
                brands={brands}
                selectedBrands={selectedBrands}
                min={search.min}
                max={search.max}
                onFacet={(id, ids) => go({ f: encodeFilters({ ...filters, [id]: ids }) })}
                onBrands={(next) => go({ b: next.join(",") || undefined })}
                onPrice={(min, max) => go({ min, max })}
              />
            </div>

            {/* 1-Click Quick Filter Chips */}
            <button
              type="button"
              onClick={() => go({ sale: search.sale ? undefined : true })}
              className={cn(
                "inline-flex h-11 items-center gap-1.5 border px-3.5 text-xs font-semibold transition",
                search.sale
                  ? "border-[#c42020] bg-[#c42020] text-white"
                  : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
              )}
            >
              <Tag className="h-3.5 w-3.5" />
              {tr("En promo", "تخفيضات")}
            </button>
            <button
              type="button"
              onClick={() => go({ stock: search.stock ? undefined : true })}
              className={cn(
                "inline-flex h-11 items-center gap-1.5 border px-3.5 text-xs font-semibold transition",
                search.stock
                  ? "border-black bg-black text-white"
                  : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
              )}
            >
              {tr("En stock", "متوفر")}
            </button>
            <button
              type="button"
              onClick={() => go({ sort: search.sort === "new" ? undefined : "new" })}
              className={cn(
                "hidden h-11 items-center gap-1.5 border px-3.5 text-xs font-semibold transition sm:inline-flex",
                search.sort === "new"
                  ? "border-black bg-black text-white"
                  : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {tr("Nouveautés", "جديد")}
            </button>

            <div className="flex items-center gap-2 ps-1">
              <span className="hidden text-[11px] font-bold uppercase tracking-wider text-black sm:inline">
                {tr("Trier :", "ترتيب:")}
              </span>
              <Select
                value={search.sort ?? "relevance"}
                onValueChange={(v) => go({ sort: v === "relevance" ? undefined : (v as ShopSort) })}
              >
                <SelectTrigger
                  className="h-11 w-40 rounded-none border-black bg-white px-3.5 text-xs font-medium text-black sm:w-44"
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
                className="h-11 rounded-none text-xs text-[#666666] hover:text-black"
                onClick={() =>
                  go({
                    f: undefined,
                    min: undefined,
                    max: undefined,
                    q: undefined,
                    b: undefined,
                    sale: undefined,
                    stock: undefined,
                  })
                }
              >
                <X className="h-3.5 w-3.5" /> {tr("Tout effacer", "مسح الكل")}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Desktop Grid Density Toggle */}
            <div className="hidden items-center rounded-full border border-[#e5e5e5] bg-white p-0.5 lg:flex">
              <button
                type="button"
                onClick={() => setGridCols(3)}
                aria-label={tr("Vue 3 colonnes", "عرض 3 أعمدة")}
                className={cn(
                  "grid h-7 w-7 place-items-center rounded-full transition",
                  gridCols === 3 ? "bg-black text-white" : "text-[#666666] hover:text-black",
                )}
              >
                <Grid2x2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setGridCols(4)}
                aria-label={tr("Vue 4 colonnes", "عرض 4 أعمدة")}
                className={cn(
                  "grid h-7 w-7 place-items-center rounded-full transition",
                  gridCols === 4 ? "bg-black text-white" : "text-[#666666] hover:text-black",
                )}
              >
                <Grid3x3 className="h-3.5 w-3.5" />
              </button>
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
                    if (res.matches.length > 0) {
                      toast.success(
                        tr(
                          `${res.matches.length} produit(s) similaire(s) trouvé(s)`,
                          `تم العثور على ${res.matches.length} منتج مشابه`,
                        ),
                      );
                    } else if (res.mode === "openai_vision") {
                      toast.info(tr("Aucun produit similaire", "لا يوجد منتج مشابه"));
                    } else {
                      toast.error(
                        tr(
                          "Analyse photo indisponible pour le moment",
                          "تحليل الصورة غير متاح حاليا",
                        ),
                      );
                    }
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
        </div>

        <p className="mt-3 text-xs text-[#666666]">
          {!data
            ? tr("Chargement…", "جاري التحميل…")
            : total === 0
              ? tr("0 résultat", "0 نتيجة")
              : tr(
                  `Affichage de ${startIdx}–${endIdx} sur ${total} résultats`,
                  `عرض ${startIdx}–${endIdx} من ${total} نتيجة`,
                )}
        </p>

        {data?.smartMeta?.understoodFr && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#e5e5e5] bg-[#fafafa] px-3.5 py-2 text-xs text-[#222222]">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span className="font-medium">{tr("Recherche intelligente :", "البحث الذكي:")}</span>
              <span className="text-[#555555]">
                {locale === "ar"
                  ? (data.smartMeta.understoodAr ?? data.smartMeta.understoodFr)
                  : data.smartMeta.understoodFr}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {data.smartMeta.extractedMaxPrice != null && search.max == null && (
                <button
                  type="button"
                  onClick={() => go({ max: data.smartMeta!.extractedMaxPrice! })}
                  className="rounded-full border border-black/20 bg-white px-2.5 py-0.5 text-[11px] font-medium hover:border-black"
                >
                  {tr(
                    `Filtrer ≤ ${data.smartMeta.extractedMaxPrice} DT`,
                    `تصفية ≤ ${data.smartMeta.extractedMaxPrice} د.ت`,
                  )}
                </button>
              )}
              {data.smartMeta.extractedOnSale && !search.sale && (
                <button
                  type="button"
                  onClick={() => go({ sale: true })}
                  className="rounded-full border border-black/20 bg-white px-2.5 py-0.5 text-[11px] font-medium hover:border-black"
                >
                  {tr("Filtrer Promos", "تصفية العروض")}
                </button>
              )}
            </div>
          </div>
        )}

        {activeCount > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {selectedBrands.map((b) => (
              <button
                key={`b-${b}`}
                type="button"
                onClick={() => {
                  const next = selectedBrands.filter((x) => x !== b).join(",");
                  go({ b: next || undefined });
                }}
                className="inline-flex min-h-9 items-center gap-1 bg-[#f3f3f3] px-3 py-1 text-xs text-[#222222] hover:border-black"
              >
                {b} <X className="h-3 w-3" />
              </button>
            ))}
            {search.sale && (
              <button
                type="button"
                onClick={() => go({ sale: undefined })}
                className="inline-flex min-h-9 items-center gap-1 bg-[#f3f3f3] px-3 py-1 text-xs text-[#222222] hover:border-black"
              >
                {tr("En promotion", "تخفيضات")} <X className="h-3 w-3" />
              </button>
            )}
            {search.stock && (
              <button
                type="button"
                onClick={() => go({ stock: undefined })}
                className="inline-flex min-h-9 items-center gap-1 bg-[#f3f3f3] px-3 py-1 text-xs text-[#222222] hover:border-black"
              >
                {tr("En stock", "متوفر")} <X className="h-3 w-3" />
              </button>
            )}
            {(search.min !== undefined || search.max !== undefined) && (
              <button
                type="button"
                onClick={() => go({ min: undefined, max: undefined })}
                className="inline-flex min-h-9 items-center gap-1 bg-[#f3f3f3] px-3 py-1 text-xs text-[#222222] hover:border-black"
              >
                {tr("Prix", "السعر")}: {search.min ?? 0}–{search.max ?? "∞"} DT{" "}
                <X className="h-3 w-3" />
              </button>
            )}
            {facets.flatMap((f) =>
              (filters[f.id] ?? []).map((optId) => {
                const o = f.options.find((x) => x.id === optId);
                if (!o) return null;
                const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                return (
                  <button
                    key={`${f.id}-${optId}`}
                    type="button"
                    onClick={() => {
                      const next = (filters[f.id] ?? []).filter((x) => x !== optId);
                      go({ f: encodeFilters({ ...filters, [f.id]: next }) });
                    }}
                    className="inline-flex min-h-9 items-center gap-1 bg-[#f3f3f3] px-3 py-1 text-xs text-[#222222] hover:border-black"
                  >
                    {pickLocale(f, "name", locale)}: {label} <X className="h-3 w-3" />
                  </button>
                );
              }),
            )}
          </div>
        )}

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
          {!data ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <div className="drest-skeleton aspect-[10/13]" />
                  <div className="drest-skeleton h-3 w-1/2" />
                  <div className="drest-skeleton h-3 w-4/5" />
                </div>
              ))}
            </div>
          ) : data.items.length === 0 ? (
            <div className="space-y-6">
              <div className="flex flex-col items-center gap-3 border border-dashed border-[#cfcfcf] p-10 text-center">
                <SearchX className="h-8 w-8 text-[#666666]" />
                <p className="font-medium text-black">
                  {tr("Aucun produit ne correspond exactement.", "لا توجد منتجات مطابقة تماماً.")}
                </p>
                <p className="max-w-lg text-sm text-[#666666]">
                  {data.smartRecovery
                    ? locale === "ar"
                      ? data.smartRecovery.reasonAr
                      : data.smartRecovery.reasonFr
                    : tr(
                        "Essayez d'autres mots ou retirez des filtres.",
                        "جرّب كلمات أخرى أو أزل بعض عوامل التصفية.",
                      )}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {data.smartRecovery?.relaxFilter === "max_price" && (
                    <Button
                      type="button"
                      variant="default"
                      className="rounded-none"
                      onClick={() => go({ max: undefined })}
                    >
                      {tr("Élargir le budget", "توسيع الميزانية")}
                    </Button>
                  )}
                  {data.smartRecovery?.relaxFilter === "sale" && (
                    <Button
                      type="button"
                      variant="default"
                      className="rounded-none"
                      onClick={() => go({ sale: undefined })}
                    >
                      {tr("Inclure les articles hors promo", "عرض كل المنتجات المتوفرة")}
                    </Button>
                  )}
                  {data.smartRecovery?.relaxFilter === "brands" && (
                    <Button
                      type="button"
                      variant="default"
                      className="rounded-none"
                      onClick={() => go({ b: undefined })}
                    >
                      {tr("Voir toutes les marques", "عرض جميع العلامات")}
                    </Button>
                  )}
                  <Button
                    asChild
                    variant="outline"
                    className="rounded-none border-black text-black hover:bg-black hover:text-white"
                  >
                    <Link to="/shop">{tr("Voir tous les produits", "عرض كل المنتجات")}</Link>
                  </Button>
                </div>
              </div>
              {data.smartRecovery && data.smartRecovery.items.length > 0 && (
                <div className="space-y-3">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-black">
                    <Sparkles className="h-4 w-4 text-primary" />
                    {tr(
                      "Alternatives disponibles immédiatement en stock",
                      "بدائل متوفرة حالياً في المخزون",
                    )}
                  </p>
                  <ProductGrid products={data.smartRecovery.items} columns={gridCols} />
                </div>
              )}
            </div>
          ) : (
            <div
              onClickCapture={(e) => {
                if (search.q && (e.target as HTMLElement).closest('a[href^="/product/"]'))
                  logSearchTerm(search.q, true);
              }}
              className={cn(
                "transition-opacity duration-200",
                isFetching && "pointer-events-none opacity-60",
              )}
            >
              <ProductGrid
                products={items}
                columns={gridCols}
                tile={
                  <Link
                    to="/blog"
                    className="flex min-h-[320px] flex-col justify-end gap-2.5 bg-black p-6 text-white"
                  >
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em]">
                      {tr("Édito", "من المجلة")}
                    </span>
                    <span className="text-2xl font-extrabold leading-tight">
                      {tr("Nos guides et conseils", "أدلتنا ونصائحنا")}
                    </span>
                    <span className="text-sm underline underline-offset-4">
                      {tr("Lire le blog", "اقرأ المدونة")}
                    </span>
                  </Link>
                }
              />
            </div>
          )}

          {data && total > data.items.length && (
            <div className="mt-10 flex flex-col items-center gap-2.5">
              <span className="text-xs text-[#666666]" aria-live="polite">
                {tr(
                  `Vous avez vu ${seen} articles sur ${total}`,
                  `شاهدت ${seen} منتجاً من ${total}`,
                )}
              </span>
              <span className="h-0.5 w-60 bg-[#e5e5e5]">
                <span
                  className="block h-full bg-black"
                  style={{ width: `${(seen / total) * 100}%` }}
                />
              </span>
              {currentPage + extra < pages && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={loadingMore}
                  className="h-12 rounded-none border-black px-10 text-xs font-bold uppercase"
                  onClick={() => setLoaded({ key: searchKey, extra: extra + 1 })}
                >
                  {loadingMore
                    ? tr("Chargement…", "جارٍ التحميل…")
                    : tr("Charger plus", "تحميل المزيد")}
                </Button>
              )}
            </div>
          )}

          {pages > 1 && (
            <nav
              aria-label={tr("Pagination", "تصفح الصفحات")}
              className="mt-10 flex items-center justify-center gap-1.5"
            >
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => go({ page: currentPage - 1 }, false)}
                aria-label={tr("Page précédente", "الصفحة السابقة")}
                className="grid h-10 w-10 place-items-center rounded-full border border-[#e5e5e5] bg-white text-[#222222] transition hover:border-black disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
              </button>
              {buildPageNumbers(currentPage, pages).map((entry, idx) =>
                entry === "..." ? (
                  <span key={`e-${idx}`} className="px-2 text-sm text-[#666666]">
                    …
                  </span>
                ) : (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => go({ page: entry }, false)}
                    aria-current={currentPage === entry ? "page" : undefined}
                    className={cn(
                      "grid h-10 min-w-10 place-items-center rounded-full border px-3 text-sm font-medium transition",
                      currentPage === entry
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
                disabled={currentPage >= pages}
                onClick={() => go({ page: currentPage + 1 }, false)}
                aria-label={tr("Page suivante", "الصفحة التالية")}
                className="grid h-10 w-10 place-items-center rounded-full border border-[#e5e5e5] bg-white text-[#222222] transition hover:border-black disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </nav>
          )}
        </div>
      </div>

      <FilterModal
        open={filterOpen}
        onOpenChange={setFilterOpen}
        total={total}
        pending={queued || routing || isFetching}
        brands={brands}
        facets={facets}
        draft={draft}
        onChange={commit}
        onConfirm={() => {
          if (!queued) return;
          clearTimeout(timer.current);
          setQueued(false);
          applyDraft(draft);
        }}
        onClear={() => {
          clearTimeout(timer.current);
          setQueued(false);
          setDraft({ b: [], sale: false, stock: false, f: {}, min: undefined, max: undefined });
          go({
            f: undefined,
            min: undefined,
            max: undefined,
            b: undefined,
            sale: undefined,
            stock: undefined,
          });
        }}
      />
    </StoreLayout>
  );
}
