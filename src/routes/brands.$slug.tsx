import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  SearchX,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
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
import {
  brandPageQuery,
  SHOP_SORTS,
  type BrandCategoryCount,
  type BrandFacet,
  type ShopSort,
} from "@/lib/shop.functions";
import { encodeFilters, parseFilters } from "@/lib/shop-search";
import { pickLocale, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const brandSearchSchema = z.object({
  c: z.string().max(120).optional(),
  sort: z.enum(SHOP_SORTS).optional(),
  page: z.coerce.number().int().min(1).max(500).optional(),
  min: z.coerce.number().min(0).max(1_000_000).optional(),
  max: z.coerce.number().min(0).max(1_000_000).optional(),
  f: z.string().optional(),
  sale: z.union([z.boolean(), z.string()]).optional(),
  stock: z.union([z.boolean(), z.string()]).optional(),
  nouveau: z.union([z.boolean(), z.string()]).optional(),
});

type BrandSearch = z.infer<typeof brandSearchSchema>;

const boolParam = (v: boolean | string | undefined) => v === true || v === "true" || v === "1";

function toBrandInput(slug: string, s: BrandSearch) {
  const f = parseFilters(s.f);
  return {
    slug,
    ...(s.c ? { c: s.c } : {}),
    ...(s.sort ? { sort: s.sort } : {}),
    ...(s.page ? { page: s.page } : {}),
    ...(s.min !== undefined ? { min: s.min } : {}),
    ...(s.max !== undefined ? { max: s.max } : {}),
    ...(Object.keys(f).length ? { f } : {}),
    ...(boolParam(s.sale) ? { sale: true } : {}),
    ...(boolParam(s.stock) ? { inStock: true } : {}),
    ...(boolParam(s.nouveau) ? { isNew: true } : {}),
  };
}

export const Route = createFileRoute("/brands/$slug")({
  validateSearch: (raw) => brandSearchSchema.parse(raw),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, params, deps }) => {
    const opts = brandPageQuery(toBrandInput(params.slug, deps));
    if (typeof window === "undefined") {
      const res = await context.queryClient.ensureQueryData(opts);
      if (!res) throw notFound();
      return { brandName: res.brand.name, slug: res.brand.slug };
    }
    void context.queryClient.prefetchQuery(opts);
    const cached = context.queryClient.getQueryData(opts.queryKey);
    return cached
      ? { brandName: cached.brand.name, slug: cached.brand.slug }
      : { brandName: params.slug, slug: params.slug };
  },
  head: ({ loaderData }) => {
    const title = loaderData
      ? `${loaderData.brandName} — Marque — Maison Noura`
      : "Marque — Maison Noura";
    const description = loaderData
      ? `Découvrez tous les produits officiels de la marque ${loaderData.brandName}, livrés partout en Tunisie.`
      : "Marques officielles sur Maison Noura.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
      ],
      links: loaderData?.slug
        ? [{ rel: "canonical", href: canonicalUrl(`/brands/${loaderData.slug}`) }]
        : [],
    };
  },
  component: BrandPage,
});

const SORT_LABELS: Record<ShopSort, [string, string]> = {
  relevance: ["En vedette", "المميزة"],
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

function BrandPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/brands/$slug" });
  const { tr, locale } = useI18n();
  const { data, isPending, isFetching } = useQuery({
    ...brandPageQuery(toBrandInput(slug, search)),
    placeholderData: keepPreviousData,
  });

  if (isPending && !data) {
    return (
      <StoreLayout>
        <div className="mx-auto w-full max-w-[1440px] px-3 py-8 sm:px-6">
          <div className="drest-skeleton h-24 w-full" />
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="drest-skeleton aspect-[10/13]" />
                <div className="drest-skeleton h-3 w-1/2" />
                <div className="drest-skeleton h-3 w-4/5" />
              </div>
            ))}
          </div>
        </div>
      </StoreLayout>
    );
  }

  if (!data) {
    return (
      <StoreLayout>
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-24 text-center">
          <SearchX className="h-10 w-10 text-[#666666]" />
          <h1 className="text-2xl font-light text-black">
            {tr("Marque introuvable", "العلامة غير موجودة")}
          </h1>
          <Button asChild variant="outline" className="rounded-none border-black">
            <Link to="/shop">{tr("Voir toute la boutique", "عرض كل المتجر")}</Link>
          </Button>
        </div>
      </StoreLayout>
    );
  }

  const { brand, items, total, page, pageSize, counts, categories, facets } = data;
  const filters = parseFilters(search.f);
  const isNew = boolParam(search.nouveau);
  const isStock = boolParam(search.stock);
  const isSale = boolParam(search.sale);
  const pages = Math.max(1, Math.ceil(total / pageSize));

  const go = (patch: Partial<BrandSearch>, resetPage = true) => {
    const merged: Record<string, unknown> = { ...search, ...patch };
    if (resetPage) delete merged["page"];
    for (const k of Object.keys(merged)) {
      if (merged[k] === undefined || merged[k] === "" || merged[k] === false) delete merged[k];
    }
    navigate({ search: merged as BrandSearch });
  };

  const activeCount =
    Object.values(filters).reduce((n, v) => n + v.length, 0) +
    (search.c ? 1 : 0) +
    (search.min !== undefined ? 1 : 0) +
    (search.max !== undefined ? 1 : 0) +
    (isNew ? 1 : 0) +
    (isStock ? 1 : 0) +
    (isSale ? 1 : 0);

  const filterRail = (
    <BrandFilterRail
      categories={categories}
      facets={facets}
      counts={counts}
      activeCategory={search.c}
      filters={filters}
      min={search.min}
      max={search.max}
      isNew={isNew}
      isStock={isStock}
      isSale={isSale}
      activeCount={activeCount}
      onCategory={(c) => go({ c })}
      onToggleFacet={(attr, opt) => {
        const cur = new Set(filters[attr] ?? []);
        if (cur.has(opt)) cur.delete(opt);
        else cur.add(opt);
        go({ f: encodeFilters({ ...filters, [attr]: [...cur] }) });
      }}
      onPrice={(min, max) => go({ min, max })}
      onToggleNew={(v) => go({ nouveau: v ? "1" : undefined })}
      onToggleStock={(v) => go({ stock: v ? "1" : undefined })}
      onToggleSale={(v) => go({ sale: v ? "1" : undefined })}
      onClearAll={() =>
        go({
          c: undefined,
          f: undefined,
          min: undefined,
          max: undefined,
          sale: undefined,
          stock: undefined,
          nouveau: undefined,
        })
      }
    />
  );

  return (
    <StoreLayout>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Accueil", path: "/" },
          { name: brand.name, path: `/brands/${brand.slug}` },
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
          <span>/</span>
          <span className="font-semibold text-black">{brand.name}</span>
        </nav>

        {/* Brand Hero header (drest.tn .brand-hero) */}
        <header className="mt-5 flex flex-wrap items-center gap-5 border-b border-[#e5e5e5] pb-6">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden border border-[#e5e5e5] bg-white p-2 sm:h-24 sm:w-24">
            {brand.logo_url ? (
              <img src={brand.logo_url} alt={brand.name} className="h-full w-full object-contain" />
            ) : (
              <span className="text-center font-display text-xs font-extrabold uppercase tracking-tight text-black">
                {brand.name}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#666666]">
              {tr("Marque", "العلامة")}
            </p>
            <h1 className="text-3xl font-light leading-tight text-black sm:text-[38px]">
              {brand.name}
            </h1>
            <p className="text-[13px] text-[#666666]">
              {total} {total > 1 ? tr("produits", "منتجات") : tr("produit", "منتج")}
            </p>
            {(locale === "ar" ? brand.description_ar : brand.description_fr) && (
              <p className="max-w-2xl pt-1 text-xs leading-relaxed text-[#666666]">
                {pickLocale(brand, "description", locale)}
              </p>
            )}
          </div>
        </header>

        {/* 2-column Brand Layout: permanent left filter rail + right toolbar & grid */}
        <div className="mt-6 grid items-start gap-8 lg:grid-cols-[270px_minmax(0,1fr)]">
          <aside className="hidden lg:block">{filterRail}</aside>

          <div className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sheet>
                  <SheetTrigger asChild>
                    <Button
                      variant="outline"
                      className="h-9 rounded-full border-[#cfcfcf] px-4 text-xs font-semibold uppercase tracking-wide lg:hidden"
                    >
                      <SlidersHorizontal className="me-1.5 h-3.5 w-3.5" />
                      {tr("Filtrer", "تصفية")}
                      {activeCount > 0 && (
                        <span className="ms-1.5 rounded-full bg-black px-1.5 py-0.5 text-[10px] text-white">
                          {activeCount}
                        </span>
                      )}
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    side={locale === "ar" ? "right" : "left"}
                    className="w-80 overflow-y-auto"
                  >
                    <SheetHeader>
                      <SheetTitle className="text-start">{tr("Filtres", "التصفية")}</SheetTitle>
                    </SheetHeader>
                    <div className="px-4 pb-8 pt-2">{filterRail}</div>
                  </SheetContent>
                </Sheet>

                {activeCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      go({
                        c: undefined,
                        f: undefined,
                        min: undefined,
                        max: undefined,
                        sale: undefined,
                        stock: undefined,
                        nouveau: undefined,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs text-[#666666] hover:text-black"
                  >
                    <X className="h-3.5 w-3.5" /> {tr("Tout effacer", "مسح الكل")}
                  </button>
                )}
              </div>

              <div className="ms-auto flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-black">
                  {tr("Trier par :", "ترتيب حسب :")}
                </span>
                <Select
                  value={search.sort ?? "relevance"}
                  onValueChange={(v) =>
                    go({ sort: v === "relevance" ? undefined : (v as ShopSort) })
                  }
                >
                  <SelectTrigger
                    className="h-9 w-44 rounded-full border-[#cfcfcf] bg-white px-4 text-xs font-medium text-black"
                    aria-label={tr("Trier", "ترتيب")}
                  >
                    <SelectValue>
                      {tr(
                        SORT_LABELS[search.sort ?? "relevance"][0],
                        SORT_LABELS[search.sort ?? "relevance"][1],
                      )}
                    </SelectValue>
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
            </div>

            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-3 border border-dashed border-[#cfcfcf] p-12 text-center">
                <SearchX className="h-8 w-8 text-[#666666]" />
                <p className="font-medium text-black">
                  {tr("Aucun produit ne correspond.", "لا توجد منتجات مطابقة.")}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-none border-black"
                  onClick={() =>
                    go({
                      c: undefined,
                      f: undefined,
                      min: undefined,
                      max: undefined,
                      sale: undefined,
                      stock: undefined,
                      nouveau: undefined,
                    })
                  }
                >
                  {tr("Réinitialiser les filtres", "إعادة ضبط التصفية")}
                </Button>
              </div>
            ) : (
              <div
                className={cn(
                  "transition-opacity duration-200",
                  isFetching && "pointer-events-none opacity-60",
                )}
              >
                <ProductGrid products={items} />
              </div>
            )}

            {pages > 1 && (
              <nav
                aria-label={tr("Pagination", "تصفح الصفحات")}
                className="mt-10 flex items-center justify-center gap-1.5"
              >
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => go({ page: page - 1 }, false)}
                  aria-label={tr("Page précédente", "الصفحة السابقة")}
                  className="grid h-10 w-10 place-items-center rounded-full border border-[#e5e5e5] bg-white text-[#222222] transition hover:border-black disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                </button>
                {buildPageNumbers(page, pages).map((entry, idx) =>
                  entry === "..." ? (
                    <span key={`e-${idx}`} className="px-2 text-sm text-[#666666]">
                      …
                    </span>
                  ) : (
                    <button
                      key={entry}
                      type="button"
                      onClick={() => go({ page: entry }, false)}
                      aria-current={page === entry ? "page" : undefined}
                      className={cn(
                        "grid h-10 min-w-10 place-items-center rounded-full border px-3 text-sm font-medium transition",
                        page === entry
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
                  disabled={page >= pages}
                  onClick={() => go({ page: page + 1 }, false)}
                  aria-label={tr("Page suivante", "الصفحة التالية")}
                  className="grid h-10 w-10 place-items-center rounded-full border border-[#e5e5e5] bg-white text-[#222222] transition hover:border-black disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </button>
              </nav>
            )}
          </div>
        </div>
      </div>
    </StoreLayout>
  );
}

function ToggleRow({
  label,
  count,
  checked,
  onChange,
}: {
  label: string;
  count: number;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between py-2 text-start text-sm"
    >
      <span className="flex items-center gap-2">
        <span className={cn("font-medium", checked ? "text-black" : "text-[#222222]")}>
          {label}
        </span>
        <span className="text-xs text-[#666666]">{count}</span>
      </span>
      <span
        className={cn(
          "inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition",
          checked ? "justify-end bg-black" : "justify-start bg-[#cfcfcf]",
        )}
      >
        <span className="h-4 w-4 rounded-full bg-white" />
      </span>
    </button>
  );
}

function BrandFilterRail({
  categories,
  facets,
  counts,
  activeCategory,
  filters,
  min,
  max,
  isNew,
  isStock,
  isSale,
  activeCount,
  onCategory,
  onToggleFacet,
  onPrice,
  onToggleNew,
  onToggleStock,
  onToggleSale,
  onClearAll,
}: {
  categories: BrandCategoryCount[];
  facets: BrandFacet[];
  counts: { all: number; isNew: number; onSale: number; inStock: number };
  activeCategory: string | undefined;
  filters: Record<string, string[]>;
  min: number | undefined;
  max: number | undefined;
  isNew: boolean;
  isStock: boolean;
  isSale: boolean;
  activeCount: number;
  onCategory: (slug: string | undefined) => void;
  onToggleFacet: (attr: string, opt: string) => void;
  onPrice: (min: number | undefined, max: number | undefined) => void;
  onToggleNew: (v: boolean) => void;
  onToggleStock: (v: boolean) => void;
  onToggleSale: (v: boolean) => void;
  onClearAll: () => void;
}) {
  const { tr, locale } = useI18n();
  const [pmin, setPmin] = useState(min?.toString() ?? "");
  const [pmax, setPmax] = useState(max?.toString() ?? "");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setPmin(min?.toString() ?? "");
    setPmax(max?.toString() ?? "");
  }, [min, max]);

  const toggleOpen = (key: string) => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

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
    <div className="space-y-5">
      <div className="flex items-center justify-between border-b border-[#e5e5e5] pb-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-black">
          {tr("Filtres", "التصفية")}
        </h2>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs text-[#666666] underline underline-offset-4 hover:text-black"
          >
            {tr("Effacer", "مسح")}
          </button>
        )}
      </div>

      {/* Toggle switches */}
      <div className="divide-y divide-[#e5e5e5] border-b border-[#e5e5e5] pb-3">
        <ToggleRow
          label={tr("Nouveautés", "جديد")}
          count={counts.isNew}
          checked={isNew}
          onChange={onToggleNew}
        />
        <ToggleRow
          label={tr("En stock", "متوفر")}
          count={counts.inStock}
          checked={isStock}
          onChange={onToggleStock}
        />
        <ToggleRow
          label={tr("En promotion", "تخفيضات")}
          count={counts.onSale}
          checked={isSale}
          onChange={onToggleSale}
        />
      </div>

      {/* Categories facet */}
      {categories.length > 0 && (
        <div className="border-b border-[#e5e5e5] pb-4">
          <button
            type="button"
            onClick={() => toggleOpen("cat")}
            className="flex w-full items-center justify-between py-1 text-xs font-bold uppercase tracking-wider text-black"
          >
            <span>{tr("Catégorie", "القسم")}</span>
            <ChevronDown className={cn("h-4 w-4 transition", collapsed["cat"] && "-rotate-90")} />
          </button>
          {!collapsed["cat"] && (
            <ul className="mt-2.5 space-y-1 text-sm">
              {categories.map((c) => {
                const on = activeCategory === c.slug;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => onCategory(on ? undefined : c.slug)}
                      className={cn(
                        "flex w-full items-center justify-between py-1 text-start transition hover:text-black",
                        on ? "font-semibold text-black" : "text-[#222222]",
                      )}
                    >
                      <span className="truncate">
                        {pickLocale(c, "name", locale)}{" "}
                        <span className="text-xs text-[#666666]">({c.count})</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#666666] rtl:rotate-180" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Price facet */}
      <div className="border-b border-[#e5e5e5] pb-4">
        <button
          type="button"
          onClick={() => toggleOpen("price")}
          className="flex w-full items-center justify-between py-1 text-xs font-bold uppercase tracking-wider text-black"
        >
          <span>{tr("Prix", "السعر")}</span>
          <ChevronDown className={cn("h-4 w-4 transition", collapsed["price"] && "-rotate-90")} />
        </button>
        {!collapsed["price"] && (
          <form onSubmit={applyPrice} className="mt-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                placeholder={tr("Min", "من")}
                value={pmin}
                onChange={(e) => setPmin(e.target.value)}
                className="h-9 rounded-none border-[#cfcfcf] text-xs"
              />
              <span className="text-[#666666]">—</span>
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                placeholder={tr("Max", "إلى")}
                value={pmax}
                onChange={(e) => setPmax(e.target.value)}
                className="h-9 rounded-none border-[#cfcfcf] text-xs"
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              size="sm"
              className="h-8 w-full rounded-none border-black text-xs font-semibold uppercase tracking-wider hover:bg-black hover:text-white"
            >
              {tr("Appliquer", "تطبيق")}
            </Button>
          </form>
        )}
      </div>

      {/* Dynamic attribute facets (Taille, Couleur, etc.) deduplicated by attribute name */}
      {(() => {
        const deduped = new Map<string, BrandFacet>();
        for (const f of facets) {
          const k = f.name_fr.trim().toLowerCase();
          const prev = deduped.get(k);
          const score = (x: BrandFacet) => x.options.reduce((s, o) => s + o.count, 0);
          if (!prev || score(f) > score(prev)) deduped.set(k, f);
        }
        return [...deduped.values()];
      })().map((f) => {
        const key = `facet:${f.id}`;
        const isClosed = !!collapsed[key];
        return (
          <div key={f.id} className="border-b border-[#e5e5e5] pb-4">
            <button
              type="button"
              onClick={() => toggleOpen(key)}
              className="flex w-full items-center justify-between py-1 text-xs font-bold uppercase tracking-wider text-black"
            >
              <span>{pickLocale(f, "name", locale)}</span>
              <ChevronDown className={cn("h-4 w-4 transition", isClosed && "-rotate-90")} />
            </button>
            {!isClosed && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {f.options.map((o) => {
                  const on = (filters[f.id] ?? []).includes(o.id);
                  const label = (locale === "ar" && o.label_ar) || o.label_fr || o.value;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onToggleFacet(f.id, o.id)}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition",
                        on
                          ? "border-black bg-black text-white"
                          : "border-[#e5e5e5] bg-white text-[#222222] hover:border-black",
                      )}
                    >
                      {f.type === "color" && o.color_hex && (
                        <span
                          className="h-3 w-3 rounded-full border border-black/20"
                          style={{ backgroundColor: o.color_hex }}
                        />
                      )}
                      <span className="font-medium">{label}</span>
                      <span className={cn("text-[11px]", on ? "text-white/75" : "text-[#666666]")}>
                        {o.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
