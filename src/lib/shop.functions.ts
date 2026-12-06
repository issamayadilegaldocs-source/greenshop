import { availableFirst, rankIds } from "@/lib/growth/merchandising";
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { queryOptions } from "@tanstack/react-query";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { withServerCache } from "./cache/server-cache.server";
import { getAppConfig } from "./config-center";
import { ensureServerAppConfig } from "./config-center.server";
import { buildOrderConfirmationEmail } from "./email/templates";
import { sendTransactionalEmail } from "./email/transactional.server";
import { buildCarrierTrackingUrl } from "./ops/carrier-adapters";
import { MOCK_CATEGORIES, type PublicCategory } from "./catalog.functions";
import { slugifyBrand } from "./brand-slug";
import { enforceRateLimit } from "./rate-limit.server";
import { processOutbox, serviceClient } from "./notifications/outbox.server";
import { ONLINE_METHODS, isOnlineMethod } from "./payments/methods";
import { startOnlinePayment } from "./payments/online.server";
import { issuePhoneOtp } from "./sms/otp.server";
import {
  buildUnderstoodSummary,
  parseSmartSearchQuery,
  scoreCatalogItem,
} from "./ai/tunisian-search";

/** Read-only client with the publishable key; RLS limits it to published catalog rows. */
const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

/**
 * Optional-auth server client: forwards the signed-in user's Bearer JWT when present
 * (attached automatically by auth-attacher.ts), or falls back to anonymous for guests.
 */
const optionalAuthClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  const authHeader = getRequest()?.headers?.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const hasValidJwt = token.split(".").length === 3;
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: createSupabaseFetch(key),
      ...(hasValidJwt ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    },
  });
});

type Sb = ReturnType<typeof publicClient>;

export type ProductCardData = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  brand: string | null;
  price: number;
  promo_price: number | null;
  image: string | null;
  hover_image?: string | null;
  rating_avg: number;
  rating_count: number;
  is_featured: boolean;
  is_new?: boolean;
  in_stock: boolean;
  category_slug?: string;
};

export type FacetOption = {
  id: string;
  value: string;
  label_fr: string | null;
  label_ar: string | null;
  color_hex: string | null;
};
export type Facet = {
  id: string;
  name_fr: string;
  name_ar: string | null;
  type: string;
  options: FacetOption[];
};

const CARD_COLUMNS =
  "id, slug, name_fr, name_ar, brand, price, promo_price, rating_avg, rating_count, is_featured, published_at, product_images(url, position)";

const CATEGORY_COLUMNS =
  "id,parent_id,name_fr,name_ar,slug,description_fr,description_ar,image_url,display_order";

async function getActiveCategories(sb: Sb): Promise<PublicCategory[]> {
  return withServerCache(
    "shop:active-categories",
    { ttlSeconds: 300, swrSeconds: 900, tags: ["catalog", "categories"] },
    async () => {
      const { data, error } = await sb
        .from("categories")
        .select(CATEGORY_COLUMNS)
        .eq("is_active", true)
        .order("display_order")
        .order("name_fr");
      if (error) {
        if (error.message?.includes("schema cache") || error.code === "PGRST205") return [];
        throw new Error(error.message);
      }
      const categories = data ?? [];
      const ids = new Set(categories.map((c) => c.id));
      return categories.filter((c) => !c.parent_id || ids.has(c.parent_id));
    },
  );
}

async function loadCards(sb: Sb, ids: string[], categoryIds: string[]): Promise<ProductCardData[]> {
  if (!ids.length) return [];
  if (!categoryIds.length) return [];
  const [{ data, error }, avail] = await Promise.all([
    sb
      .from("products")
      .select(CARD_COLUMNS)
      .in("id", ids)
      .in("category_id", categoryIds)
      .eq("status", "published"),
    sb.rpc("get_variant_availability", { _product_ids: ids }),
  ]);
  if (error) throw new Error(error.message);
  if (avail.error) throw new Error(avail.error.message);
  const stock = new Map<string, number>();
  for (const a of avail.data ?? [])
    stock.set(a.product_id, (stock.get(a.product_id) ?? 0) + Math.max(a.available, 0));
  const byId = new Map(
    (data ?? []).map((p) => {
      const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
      const card: ProductCardData = {
        id: p.id,
        slug: p.slug,
        name_fr: p.name_fr,
        name_ar: p.name_ar,
        brand: p.brand,
        price: Number(p.price),
        promo_price: p.promo_price == null ? null : Number(p.promo_price),
        image: imgs[0]?.url ?? null,
        hover_image: imgs[1]?.url ?? null,
        rating_avg: Number(p.rating_avg),
        rating_count: p.rating_count,
        is_featured: p.is_featured,
        is_new:
          !!p.published_at && Date.now() - new Date(p.published_at).getTime() < 30 * 86_400_000,
        in_stock: (stock.get(p.id) ?? 0) > 0,
      };
      return [p.id, card] as const;
    }),
  );
  return ids.map((id) => byId.get(id)).filter((x): x is ProductCardData => !!x);
}

export const MOCK_PRODUCTS: ProductCardData[] = [
  {
    id: "prod-tshirt-coton-bio",
    slug: "tshirt-coton-bio",
    name_fr: "T-shirt signature en coton peigné",
    name_ar: "تي شيرت أساسي من القطن الممشط",
    brand: "Maison Noura",
    price: 49.9,
    promo_price: null,
    image: "/demo/tshirt-coton-bio.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: true,
    in_stock: true,
    category_slug: "t-shirts-sweats",
  },
  {
    id: "prod-sweat-capuche-molleton",
    slug: "sweat-capuche-molleton",
    name_fr: "Sweat à capuche en molleton",
    name_ar: "سويت شيرت بقبعة من القطن المبطن",
    brand: "Maison Noura",
    price: 98.0,
    promo_price: null,
    image: "/demo/sweat-capuche.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: false,
    in_stock: true,
    category_slug: "vestes-homme",
  },
  {
    id: "prod-chemise-lin",
    slug: "chemise-lin",
    name_fr: "Chemise droite en lin lavé",
    name_ar: "قميص بقصة مستقيمة من الكتان المغسول",
    brand: "Maison Noura",
    price: 129.0,
    promo_price: null,
    image: "/demo/chemise-lin.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: false,
    in_stock: true,
    category_slug: "chemises-homme",
  },
  {
    id: "prod-robe-ete-fleurie",
    slug: "robe-ete-fleurie",
    name_fr: "Robe midi Jardin d’été",
    name_ar: "فستان جاردان ميدي للصيف",
    brand: "Maison Noura",
    price: 149.0,
    promo_price: 129.0,
    image: "/demo/robe-ete-fleurie.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: true,
    in_stock: true,
    category_slug: "robes",
  },
  {
    id: "prod-casque-aura-anc",
    slug: "casque-aura-anc",
    name_fr: "Casque sans fil Aura ANC",
    name_ar: "سماعة رأس لاسلكية أورا ANC",
    brand: "Maison Noura Audio",
    price: 249.0,
    promo_price: 219.0,
    image: "/demo/casque-audio.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: true,
    in_stock: true,
    category_slug: "casques-ecouteurs",
  },
  {
    id: "prod-ecouteurs-nuage-buds",
    slug: "ecouteurs-nuage-buds",
    name_fr: "Écouteurs sans fil Nuage Buds",
    name_ar: "سماعات أذن لاسلكية نواج بودز",
    brand: "Maison Noura Audio",
    price: 139.0,
    promo_price: null,
    image: "/demo/ecouteurs-sans-fil.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: true,
    in_stock: true,
    category_slug: "casques-ecouteurs",
  },
  {
    id: "prod-enceinte-brise-mini",
    slug: "enceinte-brise-mini",
    name_fr: "Enceinte nomade Brise Mini",
    name_ar: "مكبر صوت لاسلكي بريز ميني",
    brand: "Maison Noura Audio",
    price: 169.0,
    promo_price: null,
    image: "/demo/enceinte-bluetooth.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: false,
    in_stock: true,
    category_slug: "enceintes-sans-fil",
  },
  {
    id: "prod-machine-espresso-barista",
    slug: "machine-espresso-barista",
    name_fr: "Machine espresso Barista Compact",
    name_ar: "آلة قهوة إسبريسو باريستا المدمجة",
    brand: "Maison Noura Cuisine",
    price: 489.0,
    promo_price: 449.0,
    image: "/demo/machine-espresso.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: true,
    in_stock: true,
    category_slug: "cafe-petit-dejeuner",
  },
  {
    id: "prod-bouilloire-atelier",
    slug: "bouilloire-atelier",
    name_fr: "Bouilloire col de cygne Atelier",
    name_ar: "غلاية كهربائية بعنق منحني أتيليه",
    brand: "Maison Noura Cuisine",
    price: 145.0,
    promo_price: null,
    image: "/demo/bouilloire-electrique.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: false,
    in_stock: true,
    category_slug: "cafe-petit-dejeuner",
  },
  {
    id: "prod-friteuse-airpure",
    slug: "friteuse-airpure",
    name_fr: "Friteuse sans huile AirPure 4,5 L",
    name_ar: "قلاية هوائية بدون زيت إير بيور 4.5 لتر",
    brand: "Maison Noura Cuisine",
    price: 299.0,
    promo_price: 269.0,
    image: "/demo/air-fryer.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: true,
    in_stock: true,
    category_slug: "cuisine-preparation",
  },
  {
    id: "prod-lampe-table-halo",
    slug: "lampe-table-halo",
    name_fr: "Lampe de table Halo sans fil",
    name_ar: "مصباح طاولة لاسلكي هالو",
    brand: "Maison Noura Maison",
    price: 119.0,
    promo_price: null,
    image: "/demo/lampe-table.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: true,
    in_stock: true,
    category_slug: "luminaire-ambiance",
  },
  {
    id: "prod-duo-mugs-gres",
    slug: "duo-mugs-gres",
    name_fr: "Duo de mugs en grès mat",
    name_ar: "طقم كوبين من الخزف المطفي",
    brand: "Maison Noura Maison",
    price: 54.0,
    promo_price: null,
    image: "/demo/mugs-ceramique.jpg",
    rating_avg: 0,
    rating_count: 0,
    is_featured: false,
    in_stock: true,
    category_slug: "arts-de-la-table",
  },
];

/* ---------------- Home ---------------- */

export const getHomeProducts = createServerFn({ method: "GET" }).handler(async () =>
  withServerCache(
    "shop:home-products",
    { ttlSeconds: 120, swrSeconds: 600, tags: ["catalog", "home"] },
    async () => {
      const sb = publicClient();
      const activeCategories = await getActiveCategories(sb);
      const categoryIds = activeCategories.map((c) => c.id);
      if (!categoryIds.length) {
        return {
          featured: MOCK_PRODUCTS.filter((p) => p.is_featured).slice(0, 8),
          newest: MOCK_PRODUCTS.slice(0, 8),
          best: {
            kind: "deals" as const,
            items: MOCK_PRODUCTS.filter((p) => p.promo_price != null),
          },
        };
      }
      const merch = (await sb.rpc("active_merchandising")).data ?? [];
      const [featured, newest, best, deals] = await Promise.all([
        sb
          .from("products")
          .select("id")
          .eq("status", "published")
          .eq("is_featured", true)
          .order("published_at", { ascending: false })
          .limit(8),
        sb
          .from("products")
          .select("id")
          .eq("status", "published")
          .order("published_at", { ascending: false })
          .limit(8),
        sb.rpc("get_best_sellers", { _limit: 8 }),
        sb
          .from("products")
          .select("id")
          .eq("status", "published")
          .not("promo_price", "is", null)
          .order("published_at", { ascending: false })
          .limit(8),
      ]);
      const hasSchemaError = [featured, newest, best, deals].some(
        (r) =>
          r.error &&
          (r.error.message?.includes("schema cache") ||
            r.error.message?.includes("does not exist") ||
            r.error.code === "PGRST205"),
      );
      if (hasSchemaError) {
        return {
          featured: MOCK_PRODUCTS.filter((p) => p.is_featured),
          newest: MOCK_PRODUCTS.slice(0, 4),
          best: { kind: "best" as const, items: MOCK_PRODUCTS.slice(2, 6) },
        };
      }

      for (const r of [featured, newest, best, deals])
        if (r.error) throw new Error(r.error.message);
      const featuredIds = (featured.data ?? []).map((x) => x.id);
      const newestIds = (newest.data ?? []).map((x) => x.id);
      const bestIds = (best.data ?? []).map((b) => b.product_id);
      const thirdIds = bestIds.length >= 4 ? bestIds : (deals.data ?? []).map((x) => x.id);

      // Single batched fetch across all unique homepage product IDs (cuts 6 DB round-trips down to 2)
      const shownFeatured = rankIds(featuredIds, merch, true);
      const shownNewest = rankIds(newestIds, merch, false);
      const shownThird = rankIds(thirdIds, merch, false);
      const uniqueIds = [...new Set([...shownFeatured, ...shownNewest, ...shownThird])];
      const cards = await loadCards(sb, uniqueIds, categoryIds);
      const cardById = new Map(cards.map((c) => [c.id, c]));
      const pick = (ids: string[]) =>
        availableFirst(
          ids.map((id) => cardById.get(id)).filter((x): x is ProductCardData => Boolean(x)),
        );

      const f = pick(shownFeatured);
      const n = pick(shownNewest);
      const b = pick(shownThird);
      return {
        featured: f.length > 0 ? f : MOCK_PRODUCTS.filter((p) => p.is_featured),
        newest: n.length > 0 ? n : MOCK_PRODUCTS.slice(0, 4),
        best: {
          kind: bestIds.length >= 4 ? ("best" as const) : ("deals" as const),
          items: b.length > 0 ? b : MOCK_PRODUCTS.slice(2, 6),
        },
      };
    },
  ),
);

export const homeProductsQuery = () =>
  queryOptions({
    queryKey: ["public", "home-products"],
    queryFn: () => getHomeProducts(),
    staleTime: 3 * 60_000,
  });

/* ---------------- Shop listing ---------------- */

export const SHOP_SORTS = [
  "relevance",
  "new",
  "price_asc",
  "price_desc",
  "popular",
  "rating",
] as const;
export type ShopSort = (typeof SHOP_SORTS)[number];
export const SHOP_PAGE_SIZE = 64;
/** F-50: products per page come from the configuration centre (64 and 48 by default). */
const pageSizeFrom = (v: unknown, fallback: number) =>
  Math.min(200, Math.max(8, Math.floor(Number(v)) || fallback));
const shopPageSize = () => pageSizeFrom(getAppConfig("shop.page_sizes").shop, SHOP_PAGE_SIZE);
const brandPageSize = () => pageSizeFrom(getAppConfig("shop.page_sizes").brand, 48);

const pgUuid = () =>
  z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const shopInput = z.object({
  c: z.string().max(120).optional(),
  q: z.string().max(120).optional(),
  sort: z.enum(SHOP_SORTS).optional(),
  page: z.number().int().min(1).max(500).optional(),
  min: z.number().min(0).max(1_000_000).optional(),
  max: z.number().min(0).max(1_000_000).optional(),
  f: z.record(pgUuid(), z.array(pgUuid()).max(30)).optional(),
  brands: z.array(z.string().max(80)).max(30).optional(),
  sale: z.boolean().optional(),
  inStock: z.boolean().optional(),
});
export type ShopInput = z.input<typeof shopInput>;

export type ShopSmartMeta = {
  understoodFr: string | null;
  understoodAr: string | null;
  mode: "exact" | "smart_hybrid";
  extractedMaxPrice: number | null;
  extractedMinPrice: number | null;
  extractedOnSale: boolean;
};

export type ShopSmartRecovery = {
  reasonFr: string;
  reasonAr: string;
  relaxFilter: "max_price" | "sale" | "brands" | "query" | null;
  items: ProductCardData[];
};

function getMockShopResult(data: ShopInput, category: PublicCategory | null) {
  let filtered = [...MOCK_PRODUCTS];
  if (data.c) {
    const mockCategory = MOCK_CATEGORIES.find((c) => c.slug === data.c);
    if (mockCategory) {
      const slugs = mockCategory.parent_id
        ? [mockCategory.slug]
        : MOCK_CATEGORIES.filter((c) => c.parent_id === mockCategory.id).map((c) => c.slug);
      filtered = filtered.filter((p) => p.category_slug && slugs.includes(p.category_slug));
    } else {
      filtered = [];
    }
  }
  const brandCount = new Map<string, number>();
  for (const p of filtered) {
    if (p.brand) brandCount.set(p.brand, (brandCount.get(p.brand) ?? 0) + 1);
  }
  const brands = [...brandCount.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));

  if (data.q?.trim()) {
    const needle = data.q.trim().toLowerCase();
    filtered = filtered.filter(
      (p) =>
        p.name_fr.toLowerCase().includes(needle) ||
        (p.name_ar ?? "").includes(needle) ||
        (p.brand ?? "").toLowerCase().includes(needle),
    );
  }
  if (data.brands?.length) {
    const allowed = new Set(data.brands);
    filtered = filtered.filter((p) => p.brand && allowed.has(p.brand));
  }
  if (data.sale) {
    filtered = filtered.filter((p) => p.promo_price != null && p.promo_price < p.price);
  }
  if (data.inStock) {
    filtered = filtered.filter((p) => p.in_stock);
  }
  if (data.min != null) filtered = filtered.filter((p) => (p.promo_price ?? p.price) >= data.min!);
  if (data.max != null) filtered = filtered.filter((p) => (p.promo_price ?? p.price) <= data.max!);
  if (data.sort === "price_asc")
    filtered.sort((a, b) => (a.promo_price ?? a.price) - (b.promo_price ?? b.price));
  if (data.sort === "price_desc")
    filtered.sort((a, b) => (b.promo_price ?? b.price) - (a.promo_price ?? a.price));
  const page = data.page ?? 1;
  const total = filtered.length;
  const offset = (page - 1) * shopPageSize();
  return {
    items: filtered.slice(offset, offset + shopPageSize()),
    total,
    page,
    pageSize: shopPageSize(),
    category,
    facets: [] as Facet[],
    brands,
    smartMeta: null as ShopSmartMeta | null,
    smartRecovery: null as ShopSmartRecovery | null,
  };
}

/** Cached per category (300s) so server-side filter queries don't re-scan facets/brands on every filter click. */
async function getShopFilterMeta(
  sb: Sb,
  category: PublicCategory | null,
  activeCategories: PublicCategory[],
): Promise<{ facets: Facet[]; brands: { name: string; count: number }[] }> {
  return withServerCache(
    `shop:filter-meta:${category?.id ?? "all"}`,
    { ttlSeconds: 300, swrSeconds: 900, tags: ["catalog", "shop"] },
    async () => {
      let facets: Facet[] = [];
      if (category) {
        const { data: attrs, error: ae } = await sb.rpc("get_category_attributes", {
          _category_id: category.id,
        });
        if (ae) throw new Error(ae.message);
        const usable = (attrs ?? []).filter(
          (a) => a.is_filterable && ["dropdown", "multi_select", "color"].includes(a.type),
        );
        if (usable.length) {
          const { data: opts, error: oe } = await sb
            .from("category_attribute_options")
            .select("id, attribute_id, value, label_fr, label_ar, color_hex, display_order")
            .in(
              "attribute_id",
              usable.map((a) => a.id),
            )
            .order("display_order");
          if (oe) throw new Error(oe.message);
          facets = usable
            .sort((a, b) => b.depth - a.depth || a.display_order - b.display_order)
            .map((a) => ({
              id: a.id,
              name_fr: a.name_fr,
              name_ar: a.name_ar,
              type: a.type,
              options: (opts ?? [])
                .filter((o) => o.attribute_id === a.id)
                .map((o) => ({
                  id: o.id,
                  value: o.value,
                  label_fr: o.label_fr,
                  label_ar: o.label_ar,
                  color_hex: o.color_hex,
                })),
            }))
            .filter((f) => f.options.length > 0);
        }
      }

      const treeIds = new Set<string>();
      if (category) {
        const stack = [category.id];
        while (stack.length) {
          const id = stack.pop()!;
          treeIds.add(id);
          for (const c of activeCategories) if (c.parent_id === id) stack.push(c.id);
        }
      }
      const { data: brandRows } = await sb
        .from("products")
        .select("brand")
        .eq("status", "published")
        .in("category_id", category ? [...treeIds] : activeCategories.map((c) => c.id))
        .not("brand", "is", null)
        .limit(5000);
      const brandCount = new Map<string, number>();
      for (const r of brandRows ?? [])
        if (r.brand) brandCount.set(r.brand, (brandCount.get(r.brand) ?? 0) + 1);
      const brands = [...brandCount.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([name, count]) => ({ name, count }));

      return { facets, brands };
    },
  );
}

function canonicalShopCacheKey(data: ShopInput): string {
  const sortedFilters = Object.entries(data.f ?? {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, vals]) => `${k}:${[...vals].sort().join(",")}`)
    .join("|");
  return `shop:list:${JSON.stringify({
    c: data.c ?? "",
    q: (data.q ?? "").trim().toLowerCase(),
    sort: data.sort ?? "relevance",
    page: data.page ?? 1,
    min: data.min ?? null,
    max: data.max ?? null,
    f: sortedFilters,
    b: [...(data.brands ?? [])].sort().join(","),
    sale: data.sale ?? false,
    inStock: data.inStock ?? false,
  })}`;
}

export const listShopProducts = createServerFn({ method: "GET" })
  .inputValidator((input: ShopInput) => shopInput.parse(input))
  .handler(async ({ data }) => {
    await ensureServerAppConfig();
    // Public catalog read with the publishable key: same answer for every visitor, so the
    // Vercel CDN can share it (the per-instance memory cache misses on cold instances).
    setResponseHeader("CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=600");
    setResponseHeader(
      "Vercel-CDN-Cache-Control",
      "public, s-maxage=60, stale-while-revalidate=600",
    );
    // Many mobile customers share one address: past the limit, show the unfiltered listing, not an
    // error page. That answer must never be cached under the searched address.
    let limited = false;
    if (data.q?.trim()) {
      try {
        await enforceRateLimit(publicClient(), "search", 120, 60);
      } catch {
        limited = true;
        data = { ...data, q: undefined };
        setResponseHeader("CDN-Cache-Control", "no-store");
        setResponseHeader("Vercel-CDN-Cache-Control", "no-store");
      }
    }
    const result = await withServerCache(
      canonicalShopCacheKey(data),
      { ttlSeconds: 60, swrSeconds: 300, tags: ["catalog", "shop"] },
      async () => {
        const sb = publicClient();
        const activeCategories = await getActiveCategories(sb);
        if (!activeCategories.length) {
          return getMockShopResult(
            data,
            data.c ? (MOCK_CATEGORIES.find((c) => c.slug === data.c) ?? null) : null,
          );
        }
        let category: PublicCategory | null = null;
        if (data.c) {
          category = activeCategories.find((c) => c.slug === data.c) ?? null;
          if (!category) {
            return getMockShopResult(data, MOCK_CATEGORIES.find((c) => c.slug === data.c) ?? null);
          }
        }
        const page = data.page ?? 1;
        const args: Database["public"]["Functions"]["search_products"]["Args"] = {
          _filters: (data.f ?? {}) as Json,
          _sort: data.sort ?? "relevance",
          _limit: shopPageSize(),
          _offset: (page - 1) * shopPageSize(),
        };
        if (category) args._category_id = category.id;
        if (data.q?.trim()) args._q = data.q.trim();
        if (data.min != null) args._min_price = data.min;
        if (data.max != null) args._max_price = data.max;
        // Brand / on-sale / in-stock filters (0057/0058); only send when asked for.
        const extra = args as Record<string, unknown>;
        if (data.brands?.length) extra["_brands"] = data.brands;
        if (data.sale) extra["_on_sale"] = true;
        if (data.inStock || (await hidesSoldOut(sb))) extra["_in_stock"] = true;
        const [{ data: rows, error }, filterMeta] = await Promise.all([
          sb.rpc("search_products", args),
          getShopFilterMeta(sb, category, activeCategories),
        ]);
        if (error) {
          if (
            error.message?.includes("schema cache") ||
            error.message?.includes("does not exist") ||
            error.code === "PGRST205"
          ) {
            return getMockShopResult(data, category);
          }
          throw new Error(error.message);
        }
        const activeCatIds = activeCategories.map((c) => c.id);
        let items = await loadCards(
          sb,
          (rows ?? []).map((r) => r.product_id),
          activeCatIds,
        );
        let total = Number(rows?.[0]?.total ?? 0);
        let smartMeta: ShopSmartMeta | null = null;
        let smartRecovery: ShopSmartRecovery | null = null;

        // Smart FR/AR/Derja/typo hybrid search when exact SQL misses or query contains Derja/budget/promo intents
        const rawQ = data.q?.trim() ?? "";
        const intent = rawQ ? parseSmartSearchQuery(rawQ) : null;
        const understood = intent ? buildUnderstoodSummary(intent) : { fr: null, ar: null };

        if (intent && (items.length === 0 || intent.hasIntentSignals) && page === 1) {
          const catTreeIds = new Set<string>();
          if (category) {
            const stack = [category.id];
            while (stack.length) {
              const cid = stack.pop()!;
              catTreeIds.add(cid);
              for (const c of activeCategories) if (c.parent_id === cid) stack.push(c.id);
            }
          }
          const catNameMap = new Map(
            activeCategories.map((c) => [c.id, { fr: c.name_fr, ar: c.name_ar }]),
          );
          const { data: candidates } = await sb
            .from("products")
            .select(
              "id, category_id, name_fr, name_ar, sku, brand, description_fr, description_ar, price, promo_price, is_featured",
            )
            .eq("status", "published")
            .in("category_id", category ? [...catTreeIds] : activeCatIds)
            .limit(400);

          if (candidates?.length) {
            const availRes = await sb.rpc("get_variant_availability", {
              _product_ids: candidates.map((c) => c.id),
            });
            const stockByProd = new Map<string, number>();
            for (const a of availRes.data ?? []) {
              stockByProd.set(
                a.product_id,
                (stockByProd.get(a.product_id) ?? 0) + Math.max(a.available, 0),
              );
            }

            const effMin = data.min ?? intent.minPrice;
            const effMax = data.max ?? intent.maxPrice;
            const effSale = Boolean(data.sale || intent.onSale);
            const effStock = Boolean(data.inStock || intent.inStockOnly);
            const brandSet = data.brands?.length ? new Set(data.brands) : null;

            const scored = candidates
              .map((c) => {
                const catInfo = c.category_id ? catNameMap.get(c.category_id) : undefined;
                const inStock = (stockByProd.get(c.id) ?? 0) > 0;
                const price = Number(c.price);
                const promo = c.promo_price == null ? null : Number(c.promo_price);
                const effPrice = promo != null && promo < price ? promo : price;
                const s = scoreCatalogItem(intent, {
                  id: c.id,
                  name_fr: c.name_fr,
                  name_ar: c.name_ar,
                  sku: c.sku,
                  brand: c.brand,
                  category_fr: catInfo?.fr ?? null,
                  category_ar: catInfo?.ar ?? null,
                  description_fr: c.description_fr,
                  description_ar: c.description_ar,
                  price,
                  promo_price: promo,
                  in_stock: inStock,
                  is_featured: c.is_featured,
                });
                return { c, inStock, effPrice, promo, price, score: s };
              })
              .filter((x) => {
                if (x.score <= 2) return false;
                if (effMin != null && x.effPrice < effMin) return false;
                if (effMax != null && x.effPrice > effMax) return false;
                if (effSale && !(x.promo != null && x.promo < x.price)) return false;
                if (effStock && !x.inStock) return false;
                if (brandSet && (!x.c.brand || !brandSet.has(x.c.brand))) return false;
                return true;
              })
              .sort((a, b) => {
                if (data.sort === "price_asc") return a.effPrice - b.effPrice;
                if (data.sort === "price_desc") return b.effPrice - a.effPrice;
                return b.score - a.score;
              });

            if (items.length === 0 && scored.length > 0) {
              const matchedIds = scored.slice(0, shopPageSize()).map((x) => x.c.id);
              items = await loadCards(sb, matchedIds, activeCatIds);
              total = scored.length;
              smartMeta = {
                understoodFr:
                  understood.fr ??
                  `Résultats associés à « ${rawQ} » (orthographe & synonymes FR/AR/Derja)`,
                understoodAr: understood.ar ?? `نتائج قريبة من «${rawQ}» (مرادفات وتصحيح ذكي)`,
                mode: "smart_hybrid",
                extractedMaxPrice: intent.maxPrice,
                extractedMinPrice: intent.minPrice,
                extractedOnSale: intent.onSale,
              };
            } else if (understood.fr) {
              smartMeta = {
                understoodFr: understood.fr,
                understoodAr: understood.ar,
                mode: "exact",
                extractedMaxPrice: intent.maxPrice,
                extractedMinPrice: intent.minPrice,
                extractedOnSale: intent.onSale,
              };
            }
          }
        }

        // Intelligent Zero-Result Recovery: never leave the shopper on a dead-end empty screen
        if (
          items.length === 0 &&
          page === 1 &&
          (rawQ || data.max != null || data.sale || data.brands?.length)
        ) {
          const { data: fallbackRows } = await sb
            .from("products")
            .select("id")
            .eq("status", "published")
            .in("category_id", activeCatIds)
            .order("is_featured", { ascending: false })
            .order("published_at", { ascending: false })
            .limit(24);
          const candidateCards = await loadCards(
            sb,
            (fallbackRows ?? []).map((r) => r.id),
            activeCatIds,
          );
          const inStockCards = candidateCards.filter((c) => c.in_stock);
          const recoveryPool = inStockCards.length > 0 ? inStockCards : candidateCards;

          if (recoveryPool.length > 0) {
            if (data.max != null) {
              const nearBudget = [...recoveryPool]
                .sort((a, b) => (a.promo_price ?? a.price) - (b.promo_price ?? b.price))
                .slice(0, 4);
              smartRecovery = {
                reasonFr: `Aucun article trouvé sous ${data.max} DT — voici nos pièces en stock les plus accessibles :`,
                reasonAr: `لم نجد منتجات أقل من ${data.max} د.ت — إليك أقرب الخيارات المتوفرة:`,
                relaxFilter: "max_price",
                items: nearBudget,
              };
            } else if (data.sale) {
              smartRecovery = {
                reasonFr:
                  "Aucune promotion active sur ces critères — découvrez notre sélection disponible en stock :",
                reasonAr: "لا توجد عروض مطابقة حالياً — إليك أبرز القطع المتوفرة:",
                relaxFilter: "sale",
                items: recoveryPool.slice(0, 4),
              };
            } else if (data.brands?.length) {
              smartRecovery = {
                reasonFr:
                  "Aucun article en stock pour cette marque avec ces filtres — alternatives disponibles :",
                reasonAr: "لا توجد قطع متوفرة لهذه العلامة حالياً — إليك بدائل متوفرة:",
                relaxFilter: "brands",
                items: recoveryPool.slice(0, 4),
              };
            } else {
              smartRecovery = {
                reasonFr: rawQ
                  ? `Aucun résultat exact pour « ${rawQ} » — voici nos meilleures pièces en stock :`
                  : "Voici notre sélection disponible immédiatement en stock :",
                reasonAr: rawQ
                  ? `لا توجد نتائج مطابقة تماماً لـ «${rawQ}» — إليك أبرز المنتجات المتوفرة:`
                  : "إليك أبرز المنتجات المتوفرة حالياً:",
                relaxFilter: "query",
                items: recoveryPool.slice(0, 4),
              };
            }
          }
        }

        if (
          !items.length &&
          page === 1 &&
          !data.q?.trim() &&
          data.min == null &&
          data.max == null &&
          !data.brands?.length &&
          !data.sale &&
          !data.inStock &&
          !Object.keys(data.f ?? {}).length
        ) {
          return getMockShopResult(data, category);
        }
        // Only a bare search counts: with filters, an empty page says nothing about the catalogue.
        // Cached answers are not re-counted, so the figure is a floor.
        if (
          rawQ &&
          total === 0 &&
          page === 1 &&
          !category &&
          data.min == null &&
          data.max == null &&
          !data.brands?.length &&
          !data.sale &&
          !data.inStock &&
          !Object.keys(data.f ?? {}).length
        ) {
          await sb.rpc("log_search_miss", { _q: rawQ });
        }
        return {
          items,
          total,
          page,
          pageSize: shopPageSize(),
          category,
          facets: filterMeta.facets,
          brands: filterMeta.brands,
          smartMeta,
          smartRecovery,
        };
      },
    );
    return { ...result, searchLimited: limited };
  });

export const shopQuery = (input: ShopInput) =>
  queryOptions({
    queryKey: ["public", "shop", input],
    queryFn: () => listShopProducts({ data: input }),
    staleTime: 60_000,
  });

/* ---------------- Brand page ---------------- */


const brandPageInput = z.object({
  slug: z.string().min(1).max(120),
  c: z.string().max(120).optional(),
  sort: z.enum(SHOP_SORTS).optional(),
  page: z.number().int().min(1).max(500).optional(),
  min: z.number().min(0).max(1_000_000).optional(),
  max: z.number().min(0).max(1_000_000).optional(),
  f: z.record(pgUuid(), z.array(pgUuid()).max(30)).optional(),
  sale: z.boolean().optional(),
  inStock: z.boolean().optional(),
  isNew: z.boolean().optional(),
});
export type BrandPageInput = z.input<typeof brandPageInput>;

export type BrandFacetOption = FacetOption & { count: number };
export type BrandFacet = {
  id: string;
  name_fr: string;
  name_ar: string | null;
  type: string;
  options: BrandFacetOption[];
};
export type BrandCategoryCount = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  count: number;
};

export const getBrandPage = createServerFn({ method: "GET" })
  .inputValidator((input: BrandPageInput) => brandPageInput.parse(input))
  .handler(async ({ data }) => {
    await ensureServerAppConfig();
    return withServerCache(
      `brand:page:${JSON.stringify({
        slug: data.slug,
        c: data.c ?? "",
        sort: data.sort ?? "relevance",
        page: data.page ?? 1,
        min: data.min ?? null,
        max: data.max ?? null,
        f: data.f ?? {},
        sale: !!data.sale,
        inStock: !!data.inStock,
        isNew: !!data.isNew,
      })}`,
      { ttlSeconds: 60, swrSeconds: 300, tags: ["catalog", "shop"] },
      async () => {
        const sb = publicClient();
        const activeCategories = await getActiveCategories(sb);
        const catById = new Map(activeCategories.map((c) => [c.id, c]));
        const page = data.page ?? 1;

        const mockMatches = MOCK_PRODUCTS.filter(
          (p) => p.brand && slugifyBrand(p.brand) === data.slug,
        );

        const buildMockBrand = () => {
          const first = mockMatches[0];
          if (!first?.brand) return null;
          const catMap = new Map<string, BrandCategoryCount>();
          for (const p of mockMatches) {
            if (!p.category_slug) continue;
            const mc = MOCK_CATEGORIES.find((c) => c.slug === p.category_slug);
            if (!mc) continue;
            const prev = catMap.get(mc.id);
            catMap.set(mc.id, {
              id: mc.id,
              slug: mc.slug,
              name_fr: mc.name_fr,
              name_ar: mc.name_ar,
              count: (prev?.count ?? 0) + 1,
            });
          }
          let list = [...mockMatches];
          if (data.c) list = list.filter((p) => p.category_slug === data.c);
          if (data.sale)
            list = list.filter((p) => p.promo_price != null && p.promo_price < p.price);
          if (data.inStock) list = list.filter((p) => p.in_stock);
          if (data.min != null) list = list.filter((p) => (p.promo_price ?? p.price) >= data.min!);
          if (data.max != null) list = list.filter((p) => (p.promo_price ?? p.price) <= data.max!);
          if (data.sort === "price_asc")
            list.sort((a, b) => (a.promo_price ?? a.price) - (b.promo_price ?? b.price));
          if (data.sort === "price_desc")
            list.sort((a, b) => (b.promo_price ?? b.price) - (a.promo_price ?? a.price));
          const offset = (page - 1) * brandPageSize();
          return {
            brand: {
              name: first.brand,
              slug: data.slug,
              logo_url: null as string | null,
              description_fr: null as string | null,
              description_ar: null as string | null,
            },
            items: list.slice(offset, offset + brandPageSize()),
            total: list.length,
            page,
            pageSize: brandPageSize(),
            counts: {
              all: mockMatches.length,
              isNew: mockMatches.filter((p) => p.is_new).length,
              onSale: mockMatches.filter((p) => p.promo_price != null && p.promo_price < p.price)
                .length,
              inStock: mockMatches.filter((p) => p.in_stock).length,
            },
            categories: [...catMap.values()].sort((a, b) => b.count - a.count),
            facets: [] as BrandFacet[],
          };
        };

        if (!activeCategories.length) return buildMockBrand();

        const [brandRowRes, allBrandNamesRes] = await Promise.all([
          sb
            .from("brands")
            .select("name, slug, logo_url, description_fr, description_ar")
            .eq("slug", data.slug)
            .eq("is_active", true)
            .maybeSingle(),
          sb
            .from("products")
            .select("brand")
            .eq("status", "published")
            .not("brand", "is", null)
            .limit(5000),
        ]);

        if (brandRowRes.error?.code === "PGRST205" || allBrandNamesRes.error?.code === "PGRST205") {
          return buildMockBrand();
        }

        let brandName = brandRowRes.data?.name ?? null;
        if (!brandName) {
          for (const r of allBrandNamesRes.data ?? []) {
            if (r.brand && slugifyBrand(r.brand) === data.slug) {
              brandName = r.brand;
              break;
            }
          }
        }
        if (!brandName) return buildMockBrand();

        const { data: rawProds, error: prodErr } = await sb
          .from("products")
          .select("id, category_id, price, promo_price, published_at, created_at")
          .eq("status", "published")
          .eq("brand", brandName)
          .in(
            "category_id",
            activeCategories.map((c) => c.id),
          )
          .limit(2000);
        if (prodErr) throw new Error(prodErr.message);

        const brandProds = rawProds ?? [];
        if (!brandProds.length) return buildMockBrand();

        const prodIds = brandProds.map((p) => p.id);
        const [availRes, vavRes, pavRes] = await Promise.all([
          sb.rpc("get_variant_availability", { _product_ids: prodIds }),
          sb
            .from("variant_attribute_values")
            .select("attribute_id, option_id, product_variants!inner(product_id, is_active)")
            .in("product_variants.product_id", prodIds)
            .eq("product_variants.is_active", true),
          sb
            .from("product_attribute_values")
            .select("product_id, attribute_id, option_id")
            .in("product_id", prodIds)
            .not("option_id", "is", null),
        ]);

        const inStockIds = new Set<string>();
        for (const a of availRes.data ?? []) {
          if (a.available > 0) inStockIds.add(a.product_id);
        }

        const catCountMap = new Map<string, number>();
        let newCount = 0;
        let saleCount = 0;
        let stockCount = 0;
        const newCutoff = Date.now() - 30 * 86_400_000;

        for (const p of brandProds) {
          catCountMap.set(p.category_id, (catCountMap.get(p.category_id) ?? 0) + 1);
          if (p.published_at && new Date(p.published_at).getTime() >= newCutoff) newCount++;
          if (p.promo_price != null && p.promo_price < p.price) saleCount++;
          if (inStockIds.has(p.id)) stockCount++;
        }

        const categoriesFacet: BrandCategoryCount[] = [...catCountMap.entries()]
          .map(([cid, count]) => {
            const c = catById.get(cid);
            return c
              ? { id: c.id, slug: c.slug, name_fr: c.name_fr, name_ar: c.name_ar, count }
              : null;
          })
          .filter((x): x is BrandCategoryCount => !!x)
          .sort((a, b) => b.count - a.count);

        // Build option counts across product_attribute_values + variant_attribute_values
        const optProdSets = new Map<string, Set<string>>();
        const attrIds = new Set<string>();
        const optIds = new Set<string>();
        const recordOpt = (attrId: string, optId: string, pid: string) => {
          attrIds.add(attrId);
          optIds.add(optId);
          const key = `${attrId}:${optId}`;
          let set = optProdSets.get(key);
          if (!set) {
            set = new Set();
            optProdSets.set(key, set);
          }
          set.add(pid);
        };
        for (const row of pavRes.data ?? []) {
          if (row.option_id) recordOpt(row.attribute_id, row.option_id, row.product_id);
        }
        for (const row of vavRes.data ?? []) {
          const pv = row.product_variants as unknown as { product_id: string };
          if (pv?.product_id) recordOpt(row.attribute_id, row.option_id, pv.product_id);
        }

        let facets: BrandFacet[] = [];
        if (attrIds.size > 0 && optIds.size > 0) {
          const [attrsRes, optsRes] = await Promise.all([
            sb
              .from("category_attributes")
              .select("id, name_fr, name_ar, type, is_filterable, display_order")
              .in("id", [...attrIds])
              .eq("is_filterable", true)
              .order("display_order"),
            sb
              .from("category_attribute_options")
              .select("id, attribute_id, value, label_fr, label_ar, color_hex, display_order")
              .in("id", [...optIds])
              .order("display_order"),
          ]);
          facets = (attrsRes.data ?? [])
            .map((a) => ({
              id: a.id,
              name_fr: a.name_fr,
              name_ar: a.name_ar,
              type: a.type,
              options: (optsRes.data ?? [])
                .filter((o) => o.attribute_id === a.id)
                .map((o) => ({
                  id: o.id,
                  value: o.value,
                  label_fr: o.label_fr,
                  label_ar: o.label_ar,
                  color_hex: o.color_hex,
                  count: optProdSets.get(`${a.id}:${o.id}`)?.size ?? 0,
                }))
                .filter((o) => o.count > 0)
                .sort((x, y) => y.count - x.count),
            }))
            .filter((f) => f.options.length > 0);
        }

        // Run search_products for sorting + filtering
        const catFilter = data.c
          ? (activeCategories.find((c) => c.slug === data.c)?.id ?? null)
          : null;
        const args: Database["public"]["Functions"]["search_products"]["Args"] = {
          _filters: (data.f ?? {}) as Json,
          _sort: data.isNew ? "new" : (data.sort ?? "relevance"),
          _limit: brandPageSize(),
          _offset: (page - 1) * brandPageSize(),
        };
        if (catFilter) args._category_id = catFilter;
        if (data.min != null) args._min_price = data.min;
        if (data.max != null) args._max_price = data.max;
        const extra = args as Record<string, unknown>;
        extra["_brands"] = [brandName];
        if (data.sale) extra["_on_sale"] = true;
        if (data.inStock || (await hidesSoldOut(sb))) extra["_in_stock"] = true;

        const { data: rows, error: searchErr } = await sb.rpc("search_products", args);
        if (searchErr) throw new Error(searchErr.message);

        let items = await loadCards(
          sb,
          (rows ?? []).map((r) => r.product_id),
          activeCategories.map((c) => c.id),
        );
        let total = Number(rows?.[0]?.total ?? 0);
        if (data.isNew) {
          items = items.filter((it) => it.is_new);
          total = items.length;
        }

        return {
          brand: {
            name: brandName,
            slug: brandRowRes.data?.slug ?? data.slug,
            logo_url: brandRowRes.data?.logo_url ?? null,
            description_fr: brandRowRes.data?.description_fr ?? null,
            description_ar: brandRowRes.data?.description_ar ?? null,
          },
          items,
          total,
          page,
          pageSize: brandPageSize(),
          counts: {
            all: brandProds.length,
            isNew: newCount,
            onSale: saleCount,
            inStock: stockCount,
          },
          categories: categoriesFacet,
          facets,
        };
      },
    );
  });

export const brandPageQuery = (input: BrandPageInput) =>
  queryOptions({
    queryKey: ["public", "brand", input],
    queryFn: () => getBrandPage({ data: input }),
    staleTime: 60_000,
  });

/* ---------------- Product page ---------------- */

export type Review = {
  id: string;
  author_name: string | null;
  rating: number;
  title?: string | null;
  comment: string | null;
  is_verified: boolean;
  created_at: string;
  size_label?: string | null;
  fit?: -1 | 0 | 1 | null;
};

export type ProductImage = { id: string; url: string; alt: string | null };

export type ProductDetailProduct = {
  id: string;
  category_id: string;
  name_fr: string;
  name_ar: string | null;
  slug: string;
  sku: string;
  description_fr: string | null;
  description_ar: string | null;
  brand: string | null;
  model: string | null;
  warranty: string | null;
  video_url?: string | null;
  price: number;
  promo_price: number | null;
  rating_avg: number;
  rating_count: number;
  seo_title_fr?: string | null;
  seo_description_fr?: string | null;
};

function getMockProductDetail(slug: string): {
  product: ProductDetailProduct;
  images: ProductImage[];
  specs: Spec[];
  axes: VariantAxis[];
  variants: PublicVariant[];
  reviews: Review[];
  related: ProductCardData[];
} | null {
  const card = MOCK_PRODUCTS.find((p) => p.slug === slug);
  if (!card) return null;

  type MockDetailEntry = {
    sizes?: readonly string[];
    stock: number;
    warranty?: string | null;
    colors: readonly { value: string; fr: string; ar: string; hex: string }[];
    specs: readonly Spec[];
  };
  const details: Record<string, MockDetailEntry> = {
    "tshirt-coton-bio": {
      sizes: ["S", "M", "L", "XL"],
      stock: 14,
      colors: [
        { value: "ecru", fr: "Écru", ar: "عاجي", hex: "#E9E0D2" },
        { value: "noir", fr: "Noir", ar: "أسود", hex: "#252321" },
      ],
      specs: [
        {
          name_fr: "Matière",
          name_ar: "الخامة",
          value_fr: "100 % coton peigné",
          value_ar: "قطن ممشط 100٪",
        },
        {
          name_fr: "Entretien",
          name_ar: "العناية",
          value_fr: "Lavage en machine à 30 °C",
          value_ar: "غسيل آلي عند 30 درجة",
        },
      ],
    },
    "sweat-capuche-molleton": {
      sizes: ["M", "L", "XL"],
      stock: 8,
      colors: [
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
        { value: "noir", fr: "Noir", ar: "أسود", hex: "#252321" },
      ],
      specs: [
        {
          name_fr: "Matière",
          name_ar: "الخامة",
          value_fr: "80 % coton, 20 % polyester recyclé",
          value_ar: "80٪ قطن و20٪ بوليستر معاد تدويره",
        },
        {
          name_fr: "Entretien",
          name_ar: "العناية",
          value_fr: "Lavage en machine à 30 °C, sur l’envers",
          value_ar: "غسيل آلي عند 30 درجة من الداخل",
        },
      ],
    },
    "chemise-lin": {
      sizes: ["S", "M", "L", "XL"],
      stock: 10,
      colors: [
        { value: "sable", fr: "Sable", ar: "رملي", hex: "#C9B89F" },
        { value: "bleu-ciel", fr: "Bleu ciel", ar: "أزرق سماوي", hex: "#A9C6D8" },
      ],
      specs: [
        {
          name_fr: "Matière",
          name_ar: "الخامة",
          value_fr: "100 % lin lavé",
          value_ar: "كتان مغسول 100٪",
        },
        {
          name_fr: "Entretien",
          name_ar: "العناية",
          value_fr: "Lavage délicat à 30 °C",
          value_ar: "غسيل لطيف عند 30 درجة",
        },
      ],
    },
    "robe-ete-fleurie": {
      sizes: ["XS", "S", "M", "L"],
      stock: 7,
      colors: [
        { value: "terracotta", fr: "Terracotta", ar: "طوبي", hex: "#B66B54" },
        { value: "olive", fr: "Olive", ar: "زيتوني", hex: "#737A55" },
      ],
      specs: [
        {
          name_fr: "Matière",
          name_ar: "الخامة",
          value_fr: "100 % viscose",
          value_ar: "فسكوز 100٪",
        },
        {
          name_fr: "Entretien",
          name_ar: "العناية",
          value_fr: "Lavage délicat à 30 °C",
          value_ar: "غسيل لطيف عند 30 درجة",
        },
      ],
    },
    "casque-aura-anc": {
      stock: 12,
      warranty: "2 ans",
      colors: [
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
        { value: "ecru", fr: "Écru", ar: "عاجي", hex: "#E9E0D2" },
        { value: "noir", fr: "Noir mat", ar: "أسود مطفي", hex: "#252321" },
      ],
      specs: [
        {
          name_fr: "Autonomie",
          name_ar: "عمر البطارية",
          value_fr: "Jusqu’à 40 h",
          value_ar: "حتى 40 ساعة",
        },
        {
          name_fr: "Connectivité",
          name_ar: "الاتصال",
          value_fr: "Bluetooth 5.3 & USB-C",
          value_ar: "بلوتوث 5.3 و USB-C",
        },
      ],
    },
    "ecouteurs-nuage-buds": {
      stock: 18,
      warranty: "2 ans",
      colors: [
        { value: "ecru", fr: "Écru", ar: "عاجي", hex: "#E9E0D2" },
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
        { value: "noir", fr: "Noir mat", ar: "أسود مطفي", hex: "#252321" },
      ],
      specs: [
        {
          name_fr: "Autonomie",
          name_ar: "عمر البطارية",
          value_fr: "30 h avec boîtier",
          value_ar: "30 ساعة مع العلبة",
        },
        {
          name_fr: "Connectivité",
          name_ar: "الاتصال",
          value_fr: "Bluetooth 5.3 & USB-C",
          value_ar: "بلوتوث 5.3 و USB-C",
        },
      ],
    },
    "enceinte-brise-mini": {
      stock: 10,
      warranty: "2 ans",
      colors: [
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
        { value: "sable", fr: "Sable", ar: "رملي", hex: "#C9B89F" },
      ],
      specs: [
        {
          name_fr: "Autonomie",
          name_ar: "عمر البطارية",
          value_fr: "18 heures",
          value_ar: "18 ساعة",
        },
        {
          name_fr: "Connectivité",
          name_ar: "الاتصال",
          value_fr: "Bluetooth 5.3, IP67",
          value_ar: "بلوتوث 5.3، IP67",
        },
      ],
    },
    "machine-espresso-barista": {
      stock: 6,
      warranty: "2 ans",
      colors: [
        { value: "ecru", fr: "Écru", ar: "عاجي", hex: "#E9E0D2" },
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
        { value: "noir", fr: "Noir mat", ar: "أسود مطفي", hex: "#252321" },
      ],
      specs: [
        {
          name_fr: "Puissance",
          name_ar: "القدرة",
          value_fr: "1350 W — 15 bars",
          value_ar: "1350 واط — 15 بار",
        },
        {
          name_fr: "Capacité",
          name_ar: "السعة",
          value_fr: "Réservoir 1,5 L",
          value_ar: "خزان 1.5 لتر",
        },
      ],
    },
    "bouilloire-atelier": {
      stock: 11,
      warranty: "2 ans",
      colors: [
        { value: "ecru", fr: "Écru", ar: "عاجي", hex: "#E9E0D2" },
        { value: "noir", fr: "Noir mat", ar: "أسود مطفي", hex: "#252321" },
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
      ],
      specs: [
        { name_fr: "Puissance", name_ar: "القدرة", value_fr: "1200 W", value_ar: "1200 واط" },
        {
          name_fr: "Capacité",
          name_ar: "السعة",
          value_fr: "0,9 L — Col de cygne",
          value_ar: "0.9 لتر",
        },
      ],
    },
    "friteuse-airpure": {
      stock: 9,
      warranty: "2 ans",
      colors: [
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
        { value: "ecru", fr: "Écru", ar: "عاجي", hex: "#E9E0D2" },
        { value: "noir", fr: "Noir mat", ar: "أسود مطفي", hex: "#252321" },
      ],
      specs: [
        { name_fr: "Puissance", name_ar: "القدرة", value_fr: "1500 W", value_ar: "1500 واط" },
        { name_fr: "Capacité", name_ar: "السعة", value_fr: "4,5 L", value_ar: "4.5 لتر" },
      ],
    },
    "lampe-table-halo": {
      stock: 14,
      warranty: "1 an",
      colors: [
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
        { value: "ecru", fr: "Écru", ar: "عاجي", hex: "#E9E0D2" },
        { value: "sable", fr: "Sable", ar: "رملي", hex: "#C9B89F" },
      ],
      specs: [
        {
          name_fr: "Matière",
          name_ar: "الخامة",
          value_fr: "Aluminium thermolaqué mat",
          value_ar: "ألمنيوم مطلي مطفي",
        },
        {
          name_fr: "Dimensions",
          name_ar: "الأبعاد",
          value_fr: "Ø 16 × H 28 cm",
          value_ar: "16 × 28 سم",
        },
      ],
    },
    "duo-mugs-gres": {
      stock: 20,
      colors: [
        { value: "sauge", fr: "Vert sauge", ar: "أخضر مريمي", hex: "#9BA58D" },
        { value: "ecru", fr: "Écru", ar: "عاجي", hex: "#E9E0D2" },
        { value: "terracotta", fr: "Terracotta", ar: "طوبي", hex: "#B66B54" },
      ],
      specs: [
        {
          name_fr: "Matière",
          name_ar: "الخامة",
          value_fr: "Grès émaillé mat",
          value_ar: "خزف مطفي",
        },
        {
          name_fr: "Dimensions",
          name_ar: "الأبعاد",
          value_fr: "Lot de 2 × 320 ml",
          value_ar: "قطعتان × 320 مل",
        },
      ],
    },
  };
  const detail = details[slug];
  if (!detail) return null;

  const colorOptions: FacetOption[] = detail.colors.map((color) => ({
    id: `opt-${color.value}`,
    value: color.value,
    label_fr: color.fr,
    label_ar: color.ar,
    color_hex: color.hex,
  }));
  const axes: VariantAxis[] = [];
  if (detail.sizes?.length) {
    axes.push({
      id: "axis-size",
      name_fr: "Taille",
      name_ar: "المقاس",
      type: "dropdown",
      options: detail.sizes.map((size) => ({
        id: `opt-${size.toLowerCase()}`,
        value: size,
        label_fr: size,
        label_ar: size,
        color_hex: null,
      })),
    });
  }
  axes.push({
    id: "axis-color",
    name_fr: "Couleur",
    name_ar: "اللون",
    type: "color",
    options: colorOptions,
  });

  const variants: PublicVariant[] = detail.sizes?.length
    ? detail.sizes.flatMap((size) =>
        detail.colors.map((color) => ({
          id: `var-${card.id}-${size.toLowerCase()}-${color.value}`,
          sku: `${card.slug.toUpperCase()}-${size}-${color.value.toUpperCase()}`,
          price: card.price,
          promo_price: card.promo_price,
          available: detail.stock,
          options: {
            "axis-size": `opt-${size.toLowerCase()}`,
            "axis-color": `opt-${color.value}`,
          },
          label_fr: `${size} / ${color.fr}`,
          label_ar: `${size} / ${color.ar}`,
        })),
      )
    : detail.colors.map((color) => ({
        id: `var-${card.id}-${color.value}`,
        sku: `${card.slug.toUpperCase()}-${color.value.toUpperCase()}`,
        price: card.price,
        promo_price: card.promo_price,
        available: detail.stock,
        options: { "axis-color": `opt-${color.value}` },
        label_fr: color.fr,
        label_ar: color.ar,
      }));
  const specs: Spec[] = [...detail.specs];

  return {
    product: {
      id: card.id,
      category_id:
        MOCK_CATEGORIES.find((c) => c.slug === card.category_slug)?.id ?? "cat-essentiels",
      name_fr: card.name_fr,
      name_ar: card.name_ar,
      slug: card.slug,
      sku: card.slug.toUpperCase(),
      description_fr: `${card.name_fr}, sélectionné par Maison Noura. Livraison partout en Tunisie, paiement à la livraison.`,
      description_ar: card.name_ar
        ? `${card.name_ar} من Maison Noura. توصيل إلى جميع أنحاء تونس والدفع عند الاستلام.`
        : null,
      brand: card.brand,
      model: null,
      warranty: detail.warranty ?? null,
      price: card.price,
      promo_price: card.promo_price,
      rating_avg: card.rating_avg,
      rating_count: card.rating_count,
    },
    images: card.image ? [{ id: `img-${card.id}`, url: card.image, alt: card.name_fr }] : [],
    specs,
    axes,
    variants,
    reviews: [],
    related: MOCK_PRODUCTS.filter((p) => p.id !== card.id).slice(0, 4),
  };
}

export type VariantAxis = {
  id: string;
  name_fr: string;
  name_ar: string | null;
  type: string;
  options: FacetOption[];
};
export type PublicVariant = {
  id: string;
  sku: string;
  price: number;
  promo_price: number | null;
  available: number;
  options: Record<string, string>;
  label_fr: string;
  label_ar: string;
};
export type Spec = { name_fr: string; name_ar: string | null; value_fr: string; value_ar: string };

/** Falls back to the pre-0089 columns so product pages keep working until it is applied. */
async function readReviews(sb: unknown, productId: string) {
  const read = (columns: string) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (sb as any)
      .from("reviews")
      .select(columns)
      .eq("product_id", productId)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(20);
  const base = "id, author_name, rating, title, comment, is_verified, created_at";
  const full = await read(`${base}, size_label, fit`);
  return full.error ? read(base) : full;
}

export const getProductBySlug = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) =>
    z.object({ slug: z.string().min(1).max(200) }).parse(input),
  )
  .handler(async ({ data }) =>
    withServerCache(
      `shop:product:${data.slug}`,
      { ttlSeconds: 90, swrSeconds: 300, tags: ["catalog", "product", `product:${data.slug}`] },
      async () => {
        const sb = publicClient();
        const activeCategories = await getActiveCategories(sb);
        const activeCategoryIds = activeCategories.map((c) => c.id);
        if (!activeCategoryIds.length) return getMockProductDetail(data.slug);
        const { data: p, error } = await sb
          .from("products")
          .select(
            "id, category_id, name_fr, name_ar, slug, sku, description_fr, description_ar, seo_title_fr, seo_description_fr, brand, model, price, promo_price, warranty, video_url, has_variants, rating_avg, rating_count, published_at, product_images(id, url, alt, position)",
          )
          .in("category_id", activeCategoryIds)
          .eq("slug", data.slug)
          .eq("status", "published")
          .maybeSingle();
        if (error) {
          if (
            error.message?.includes("schema cache") ||
            error.message?.includes("does not exist") ||
            error.code === "PGRST205"
          ) {
            return getMockProductDetail(data.slug);
          }
          throw new Error(error.message);
        }
        if (!p) return getMockProductDetail(data.slug);

        const [attrsRes, valuesRes, variantsRes, availRes, reviewsRes, relatedRes] =
          await Promise.all([
            sb.rpc("get_category_attributes", { _category_id: p.category_id }),
            sb
              .from("product_attribute_values")
              .select(
                "attribute_id, option_id, value_text, value_number, value_boolean, value_date",
              )
              .eq("product_id", p.id),
            sb
              .from("product_variants")
              .select(
                "id, sku, price, promo_price, position, is_active, variant_attribute_values(attribute_id, option_id)",
              )
              .eq("product_id", p.id)
              .eq("is_active", true)
              .order("position"),
            sb.rpc("get_variant_availability", { _product_ids: [p.id] }),
            readReviews(sb, p.id),
            sb
              .from("products")
              .select("id")
              .eq("status", "published")
              .eq("category_id", p.category_id)
              .neq("id", p.id)
              .order("published_at", { ascending: false })
              .limit(4),
          ]);
        for (const r of [attrsRes, valuesRes, variantsRes, availRes, reviewsRes, relatedRes])
          if (r.error) {
            if (
              r.error.message?.includes("schema cache") ||
              r.error.message?.includes("does not exist") ||
              r.error.code === "PGRST205"
            ) {
              return getMockProductDetail(data.slug);
            }
            throw new Error(r.error.message);
          }
        const attrs = attrsRes.data ?? [];
        const optionIds = new Set<string>();
        for (const v of valuesRes.data ?? []) if (v.option_id) optionIds.add(v.option_id);
        for (const v of variantsRes.data ?? [])
          for (const o of v.variant_attribute_values ?? []) optionIds.add(o.option_id);
        const optsRes = optionIds.size
          ? await sb
              .from("category_attribute_options")
              .select("id, attribute_id, value, label_fr, label_ar, color_hex, display_order")
              .in("id", [...optionIds])
              .order("display_order")
          : { data: [], error: null };
        if (optsRes.error) throw new Error(optsRes.error.message);
        const optById = new Map((optsRes.data ?? []).map((o) => [o.id, o]));
        const label = (id: string, ar: boolean) => {
          const o = optById.get(id);
          return (ar ? o?.label_ar : null) || o?.label_fr || o?.value || "";
        };

        const specs: Spec[] = [];
        for (const a of [...attrs].sort(
          (x, y) => y.depth - x.depth || x.display_order - y.display_order,
        )) {
          if (a.is_variant) continue;
          // Avoid duplicating "Garantie" when products.warranty is already rendered on the product page
          if (p.warranty && a.code.toLowerCase() === "garantie") continue;
          const vals = (valuesRes.data ?? []).filter((v) => v.attribute_id === a.id);
          if (!vals.length) continue;
          const fmt = (ar: boolean) =>
            vals
              .map((v) => {
                if (v.option_id) return label(v.option_id, ar);
                if (v.value_boolean != null)
                  return v.value_boolean ? (ar ? "نعم" : "Oui") : ar ? "لا" : "Non";
                if (v.value_number != null)
                  return `${Number(v.value_number).toLocaleString(ar ? "ar-TN" : "fr-TN")}${a.unit ? ` ${a.unit}` : ""}`;
                if (v.value_date) return v.value_date;
                return v.value_text ?? "";
              })
              .filter(Boolean)
              .join(", ");
          specs.push({
            name_fr: a.name_fr,
            name_ar: a.name_ar,
            value_fr: fmt(false),
            value_ar: fmt(true),
          });
        }

        const avail = new Map((availRes.data ?? []).map((a) => [a.variant_id, a.available]));
        const variantAttrs = attrs
          .filter((a) => a.is_variant)
          .sort((x, y) => y.depth - x.depth || x.display_order - y.display_order);
        const variants: PublicVariant[] = (variantsRes.data ?? []).map((v) => {
          const options: Record<string, string> = {};
          for (const o of v.variant_attribute_values ?? []) options[o.attribute_id] = o.option_id;
          const ordered = variantAttrs.filter((a) => options[a.id]).map((a) => options[a.id]!);
          return {
            id: v.id,
            sku: v.sku,
            price: Number(v.price),
            promo_price: v.promo_price == null ? null : Number(v.promo_price),
            available: Math.max(avail.get(v.id) ?? 0, 0),
            options,
            label_fr: ordered.map((id) => label(id, false)).join(" / "),
            label_ar: ordered.map((id) => label(id, true)).join(" / "),
          };
        });
        const axes: VariantAxis[] = variantAttrs
          .map((a) => {
            const used = new Set(variants.map((v) => v.options[a.id]).filter(Boolean));
            const options = (optsRes.data ?? [])
              .filter((o) => o.attribute_id === a.id && used.has(o.id))
              .map((o) => ({
                id: o.id,
                value: o.value,
                label_fr: o.label_fr,
                label_ar: o.label_ar,
                color_hex: o.color_hex,
              }));
            return { id: a.id, name_fr: a.name_fr, name_ar: a.name_ar, type: a.type, options };
          })
          .filter((a) => a.options.length > 0);

        const relatedIds = (relatedRes.data ?? []).map((r) => r.id);
        if (relatedIds.length < 4) {
          const { data: extraRelated } = await sb
            .from("products")
            .select("id")
            .eq("status", "published")
            .neq("id", p.id)
            .order("is_featured", { ascending: false })
            .order("published_at", { ascending: false })
            .limit(8);
          for (const r of extraRelated ?? []) {
            if (relatedIds.length >= 4) break;
            if (!relatedIds.includes(r.id)) relatedIds.push(r.id);
          }
        }
        const related = await loadCards(sb, relatedIds, activeCategoryIds);
        const images = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
        return {
          product: {
            id: p.id,
            category_id: p.category_id,
            name_fr: p.name_fr,
            name_ar: p.name_ar,
            slug: p.slug,
            sku: p.sku,
            description_fr: p.description_fr,
            description_ar: p.description_ar,
            seo_title_fr: p.seo_title_fr,
            seo_description_fr: p.seo_description_fr,
            brand: p.brand,
            model: p.model,
            warranty: p.warranty,
            video_url: p.video_url,
            price: Number(p.price),
            promo_price: p.promo_price == null ? null : Number(p.promo_price),
            rating_avg: Number(p.rating_avg),
            rating_count: p.rating_count,
          },
          images: images.map((i) => ({ id: i.id, url: i.url, alt: i.alt })),
          specs,
          axes,
          variants,
          reviews: reviewsRes.data ?? [],
          related,
        };
      },
    ),
  );

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProductBySlug>>>;

export const productQuery = (slug: string) =>
  queryOptions({
    queryKey: ["public", "product", slug],
    queryFn: () => getProductBySlug({ data: { slug } }),
    staleTime: 60_000,
  });

/* ---------------- Cart revalidation ---------------- */

export type CartLineInfo = {
  variant_id: string;
  product_id: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  image: string | null;
  price: number;
  promo_price: number | null;
  available: number;
  label_fr: string;
  label_ar: string;
};

export const getCartLines = createServerFn({ method: "POST" })
  .inputValidator((input: { variantIds: string[] }) =>
    z.object({ variantIds: z.array(z.string().min(1).max(100)).max(50) }).parse(input),
  )
  .handler(async ({ data }): Promise<CartLineInfo[]> => {
    if (!data.variantIds.length) return [];
    try {
      const sb = publicClient();
      const { data: vars, error } = await sb
        .from("product_variants")
        .select(
          "id, product_id, price, promo_price, is_active, variant_attribute_values(attribute_id, option_id), products!inner(slug, name_fr, name_ar, status, product_images(url, position))",
        )
        .in("id", data.variantIds)
        .eq("is_active", true);

      if (!error && vars && vars.length > 0) {
        const productIds = [...new Set(vars.map((v) => v.product_id))];
        const optionIds = [
          ...new Set(
            vars.flatMap((v) => (v.variant_attribute_values ?? []).map((o) => o.option_id)),
          ),
        ];
        const [avail, opts] = await Promise.all([
          productIds.length
            ? sb.rpc("get_variant_availability", { _product_ids: productIds })
            : Promise.resolve({ data: [], error: null }),
          optionIds.length
            ? sb
                .from("category_attribute_options")
                .select("id, value, label_fr, label_ar")
                .in("id", optionIds)
            : Promise.resolve({ data: [], error: null }),
        ]);
        const a = new Map((avail.data ?? []).map((x) => [x.variant_id, x.available]));
        const o = new Map((opts.data ?? []).map((x) => [x.id, x]));
        return vars.map((v) => {
          const prod = v.products as unknown as {
            slug: string;
            name_fr: string;
            name_ar: string | null;
            product_images: { url: string; position: number }[];
          };
          const imgs = [...(prod.product_images ?? [])].sort((x, y) => x.position - y.position);
          const ids = (v.variant_attribute_values ?? []).map((x) => x.option_id);
          return {
            variant_id: v.id,
            product_id: v.product_id,
            slug: prod.slug,
            name_fr: prod.name_fr,
            name_ar: prod.name_ar,
            image: imgs[0]?.url ?? null,
            price: Number(v.price),
            promo_price: v.promo_price == null ? null : Number(v.promo_price),
            available: Math.max(a.get(v.id) ?? 0, 0),
            label_fr: ids.map((id) => o.get(id)?.label_fr || o.get(id)?.value || "").join(" / "),
            label_ar: ids
              .map((id) => o.get(id)?.label_ar || o.get(id)?.label_fr || o.get(id)?.value || "")
              .join(" / "),
          };
        });
      }
    } catch {
      // Fall through to mock lines if database is not available
    }

    // Graceful fallback for mock items or offline database
    return data.variantIds.map((vid) => {
      const match =
        MOCK_PRODUCTS.find((p) => vid.includes(p.slug) || vid.includes(p.id)) ?? MOCK_PRODUCTS[0]!;
      const variant = getMockProductDetail(match.slug)?.variants.find((item) => item.id === vid);

      return {
        variant_id: vid,
        product_id: match.id,
        slug: match.slug,
        name_fr: match.name_fr,
        name_ar: match.name_ar,
        image: match.image,
        price: match.price,
        promo_price: match.promo_price,
        available: variant?.available ?? 15,
        label_fr: variant?.label_fr ?? "Standard",
        label_ar: variant?.label_ar ?? "افتراضي",
      };
    });
  });

/** Owner's choice (migration 0092); anything unreadable keeps sold-out products visible. */
// ponytail: listings only; home page sections still show them, the product page stays reachable.
async function hidesSoldOut(sb: ReturnType<typeof publicClient>): Promise<boolean> {
  const { data } = await sb.from("store_settings").select("*").maybeSingle();
  return data?.out_of_stock_mode === "hide";
}

const checkPromoInput = z.object({
  code: z.string().trim().min(1).max(80),
  subtotal: z.number().min(0).max(1_000_000),
  items: z
    .array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(100) }))
    .max(100)
    .optional(),
});

const promoResult = z.union([
  z.object({ valid: z.literal(true), code: z.string(), discount: z.number() }),
  z.object({ valid: z.literal(false), error: z.string(), min: z.number().optional() }),
]);

export const checkPromoCode = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof checkPromoInput>) => checkPromoInput.parse(input))
  .handler(async ({ data }) => {
    const sb = publicClient();
    // Coupons limited to some products need the lines (migration 0093).
    const scoped = data.items?.length
      ? await sb.rpc("check_promo_items", {
          _code: data.code,
          _items: data.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
        })
      : null;
    const { data: result, error } =
      scoped && scoped.error?.code !== "PGRST202"
        ? scoped
        : await sb.rpc("check_promo", { _code: data.code, _subtotal: data.subtotal });
    if (error) throw new Error(error.message);
    return promoResult.parse(result);
  });

const createOrderInput = z.object({
  customerName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(1).max(40),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().min(5).max(500),
  instructions: z.string().max(500).default(""),
  email: z.string().email().or(z.literal("")).default(""),
  items: z
    .array(
      z.object({
        variantId: z.string().min(1).max(100),
        quantity: z.number().int().min(1).max(20),
        bundleId: pgUuid().nullable().optional(),
      }),
    )
    .min(1)
    .max(50),
  promoCode: z.string().trim().max(80).nullable().default(null),
  pickupWarehouseId: pgUuid().nullable().default(null),
  // Only methods the shopper can actually pay with: the other gateways have no payment flow yet.
  paymentMethod: z.enum(["cod", "b2b_terms", ...ONLINE_METHODS]).default("cod"),
  delegation: z.string().trim().max(80).nullable().default(null),
  idempotencyKey: z.string().uuid().nullable().default(null),
  experiment: z.object({ id: z.string().uuid(), visitor: z.string().uuid() }).optional(),
  visitor: z.string().uuid().optional(),
  attribution: z
    .object({
      source: z.string().min(1).max(100),
      medium: z.string().max(100).optional(),
      campaign: z.string().max(100).optional(),
    })
    .optional(),
  loyaltyPoints: z.number().int().min(0).max(100000).default(0),
  giftCardCode: z.string().trim().max(60).nullable().default(null),
  otpToken: z.string().uuid().nullable().default(null),
  locale: z.enum(["fr", "ar"]).default("fr"),
  deliveryMode: z.enum(["standard", "express"]).default("standard"),
});

const otpRequestInput = z.object({ phone: z.string().trim().min(8).max(40) });
const otpVerifyInput = z.object({
  phone: z.string().trim().min(8).max(40),
  code: z.string().regex(/^[0-9]{6}$/),
});

/** Sends a 6-digit code by SMS (3 requests / 10 min / IP). Only meaningful when store_settings.require_phone_otp is on. */
export const requestPhoneOtp = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof otpRequestInput>) => otpRequestInput.parse(input))
  .handler(async ({ data }) => {
    await enforceRateLimit(publicClient(), "otp", 3, 600);
    const res = await issuePhoneOtp(data.phone);
    return { ok: true as const, simulated: res.simulated };
  });

/** Checks the code (5 attempts max, 5 min) and returns a single-use proof token for createStoreOrder. */
export const verifyPhoneOtp = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof otpVerifyInput>) => otpVerifyInput.parse(input))
  .handler(async ({ data }) => {
    await enforceRateLimit(publicClient(), "otp", 30, 600);
    const { data: out, error } = await (
      publicClient().rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
    )("otp_verify", { _phone: data.phone, _code: data.code });
    if (error) throw new Error(error.message);
    return out as { ok: boolean; token?: string; error?: string; attempts_left?: number };
  });

const deliveryQuoteInput = z.object({
  city: z.string().trim().min(2).max(80),
  subtotal: z.number().min(0).max(1_000_000),
  delegation: z.string().trim().max(80).nullable().default(null),
  items: z
    .array(z.object({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(100) }))
    .max(100)
    .optional(),
});

export type DeliveryQuote = {
  zone_id: string | null;
  fee: number;
  base_fee: number;
  free_threshold: number | null;
  is_free: boolean;
  eta_min_days: number | null;
  eta_max_days: number | null;
};

/** Authoritative delivery quote (zone fee, ETA, free-shipping threshold). Display only: create_order recomputes it. */
export const getDeliveryQuote = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof deliveryQuoteInput>) => deliveryQuoteInput.parse(input))
  .handler(async ({ data }): Promise<DeliveryQuote> => {
    const sb = publicClient();
    const { data: quote, error } = await sb.rpc("quote_delivery", {
      _city: data.city,
      _subtotal: data.subtotal,
      ...(data.delegation ? { _delegation: data.delegation } : {}),
      ...(data.items
        ? { _items: data.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })) }
        : {}),
    });
    if (error) throw new Error(error.message);
    // Attach per-zone express surcharge if configured (F-53)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: dz } = await (sb as any)
      .from("delivery_zones")
      .select("*")
      .eq("is_active", true)
      .ilike("governorate", data.city.trim())
      .limit(20);
    let expressSurcharge: number | null = null;
    if (Array.isArray(dz) && dz.length > 0) {
      const del = (data.delegation ?? "").trim().toLowerCase();
      const exact = del
        ? dz.find((r: { delegation?: string | null }) => (r.delegation ?? "").toLowerCase() === del)
        : null;
      const fallback = dz.find((r: { delegation?: string | null }) => !r.delegation);
      const chosen = exact ?? fallback;
      if (chosen && chosen.express_surcharge_tnd != null) {
        expressSurcharge = Number(chosen.express_surcharge_tnd);
      }
    }
    return {
      ...(quote as DeliveryQuote),
      express_surcharge_tnd: expressSurcharge,
    } as DeliveryQuote & { express_surcharge_tnd?: number | null };
  });

const createOrderResult = z.object({
  order_id: pgUuid(),
  reference: z.string().min(1),
  subtotal: z.number().optional(),
  discount_total: z.number().optional(),
  delivery_fee: z.number().optional(),
  stamp_duty: z.number().optional(),
  delivery_mode: z.enum(["standard", "express"]).optional(),
  promised_dispatch_date: z.string().nullable().optional(),
  total: z.number(),
  locale: z.enum(["fr", "ar"]).optional(),
  has_seller_items: z.boolean().optional(),
  pickup_warehouse_id: pgUuid().nullable().optional(),
  payment_method: z.string().optional(),
  items: z
    .array(
      z.object({
        name: z.string(),
        variant_label: z.string().nullable().optional(),
        quantity: z.number(),
        unit_price: z.number(),
        line_total: z.number(),
      }),
    )
    .optional(),
});

/** Never blocks an order; silent before migration 0094. A replayed checkout keeps the first tag. */
async function recordAttribution(
  orderId: string,
  a: { source: string; medium?: string | undefined; campaign?: string | undefined },
) {
  try {
    await serviceClient()
      ?.from("order_attribution")
      .upsert(
        {
          order_id: orderId,
          source: a.source,
          medium: a.medium ?? null,
          campaign: a.campaign ?? null,
        },
        { onConflict: "order_id", ignoreDuplicates: true },
      );
  } catch {
    // Server key not configured.
  }
}

/** Marks today's visit as converted, for the conversion rate. Never blocks an order. */
async function recordVisitOrder(orderId: string, visitor: string) {
  try {
    await serviceClient()
      ?.from("site_visits")
      .update({ order_id: orderId })
      .eq("visitor", visitor)
      .eq("day", new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Tunis" }))
      .is("order_id", null);
  } catch {
    // Server key not configured.
  }
}

/** Credits the visitor's first order to the running test. Never blocks an order. */
async function recordExperimentOrder(orderId: string, e: { id: string; visitor: string }) {
  try {
    await serviceClient()
      ?.from("experiment_visits")
      .update({ order_id: orderId })
      .eq("experiment_id", e.id)
      .eq("visitor", e.visitor)
      .is("order_id", null);
  } catch {
    // Server key not configured.
  }
}

export const createStoreOrder = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof createOrderInput>) => createOrderInput.parse(input))
  .handler(async ({ data }) => {
    const sb = optionalAuthClient();
    await enforceRateLimit(sb, "order", 10, 600);
    const { data: result, error } = await (
      sb.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
    )("create_order", {
      _customer_name: data.customerName,
      _phone: data.phone,
      _city: data.city,
      _address: data.address,
      _instructions: data.instructions,
      _email: data.email,
      _items: data.items.map(({ variantId, quantity, bundleId }) => ({
        variant_id: variantId,
        quantity,
        ...(bundleId ? { bundle_id: bundleId } : {}),
      })),
      ...(data.promoCode ? { _promo_code: data.promoCode } : {}),
      _save_address: false,
      _pickup_warehouse_id: data.pickupWarehouseId ?? null,
      _payment_method: data.paymentMethod,
      _delegation: data.delegation ?? null,
      _idempotency_key: data.idempotencyKey ?? null,
      _loyalty_points: data.loyaltyPoints ?? 0,
      _gift_card_code: data.giftCardCode ?? null,
      _otp_token: data.otpToken ?? null,
      _locale: data.locale ?? "fr",
      _delivery_mode: data.deliveryMode ?? "standard",
    });
    if (error) throw new Error(error.message);
    const parsed = createOrderResult.parse(result);
    if (data.attribution) await recordAttribution(parsed.order_id, data.attribution);
    if (data.experiment) await recordExperimentOrder(parsed.order_id, data.experiment);
    if (data.visitor) await recordVisitOrder(parsed.order_id, data.visitor);
    // Confirmation e-mail / SMS / WhatsApp are queued by the database (notification_outbox) in the same
    // transaction as the order; flush opportunistically, the cron retries anything left.
    void processOutbox(serviceClient(), 10).catch(() => {});
    const paymentUrl = isOnlineMethod(data.paymentMethod)
      ? await startOnlinePayment(data.paymentMethod, serviceClient(), parsed)
      : null;
    return { ...parsed, paymentUrl };
  });

const trackOrderInput = z.object({
  reference: z.string().trim().min(4).max(40),
  phone: z.string().trim().min(1).max(40),
});

const trackedOrderSchema = z.object({
  id: pgUuid(),
  reference: z.string(),
  status: z.string(),
  payment_status: z.string(),
  created_at: z.string(),
  customer_name: z.string(),
  city: z.string(),
  address: z.string(),
  subtotal: z.number(),
  discount_total: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  items: z.array(
    z.object({
      product_name: z.string(),
      variant_label: z.string().nullable().optional(),
      quantity: z.number(),
      unit_price: z.number(),
      line_total: z.number(),
      image_url: z.string().nullable().optional(),
    }),
  ),
  history: z.array(
    z.object({
      to_status: z.string(),
      created_at: z.string(),
    }),
  ),
  shipment: z
    .object({
      carrier_name: z.string(),
      carrier_code: z.string(),
      tracking_number: z.string().nullable(),
      status: z.string(),
      notes: z.string().nullable(),
      updated_at: z.string(),
      tracking_url: z.string().nullable().optional(),
      tracking_url_template: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export type TrackedOrder = z.infer<typeof trackedOrderSchema> & { pay_online?: boolean };

/** The order when it can still be paid online. Call only after track_order has matched the phone. */
async function payableOnline(reference: string) {
  const admin = serviceClient();
  if (!admin) return null;
  const { data } = await admin
    .from("orders")
    .select("reference, total, status, payment_status, payment_method, archived_at, created_at")
    .eq("reference", reference)
    .maybeSingle();
  if (!data || data.archived_at || data.status !== "pending" || data.payment_status !== "unpaid") {
    return null;
  }
  // Orders expire after 120 min (migration 0088) and a gateway session lasts up to 30: past 90 min a
  // new payment could land on a cancelled order.
  if (Date.now() - Date.parse(data.created_at) > 90 * 60_000) return null;
  const method = data.payment_method;
  return isOnlineMethod(method)
    ? { admin, method, order: { reference: data.reference, total: Number(data.total) } }
    : null;
}

/** "Pay again" from the tracking page, for a payment that failed or was abandoned. */
export const retryOnlinePayment = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof trackOrderInput>) => trackOrderInput.parse(input))
  .handler(async ({ data }) => {
    const sb = publicClient();
    await enforceRateLimit(sb, "track", 15, 600);
    const { data: tracked, error } = await sb.rpc("track_order", {
      _reference: data.reference,
      _phone: data.phone,
    });
    if (error) throw new Error(error.message);
    const payable =
      tracked == null ? null : await payableOnline(data.reference.trim().toUpperCase());
    return {
      paymentUrl: payable
        ? await startOnlinePayment(payable.method, payable.admin, payable.order)
        : null,
    };
  });

export const trackStoreOrder = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof trackOrderInput>) => trackOrderInput.parse(input))
  .handler(async ({ data }) => {
    const sb = publicClient();
    await enforceRateLimit(sb, "track", 15, 600);
    const { data: result, error } = await sb.rpc("track_order", {
      _reference: data.reference,
      _phone: data.phone,
    });
    if (error) throw new Error(error.message);
    if (result == null) return null;
    const parsed = trackedOrderSchema.parse(result);

    if (parsed.shipment) {
      parsed.shipment = {
        carrier_name: parsed.shipment.carrier_name,
        carrier_code: parsed.shipment.carrier_code,
        tracking_number: parsed.shipment.tracking_number,
        status: parsed.shipment.status,
        notes: parsed.shipment.notes,
        updated_at: parsed.shipment.updated_at,
        tracking_url:
          parsed.shipment.tracking_url ??
          buildCarrierTrackingUrl({
            providerCode: parsed.shipment.carrier_code,
            trackingNumber: parsed.shipment.tracking_number,
            template: parsed.shipment.tracking_url_template ?? null,
          }),
      };
    }

    return { ...parsed, pay_online: (await payableOnline(parsed.reference)) !== null };
  });

const backInStockInput = z
  .object({
    productId: pgUuid(),
    variantId: pgUuid().nullable().default(null),
    phone: z.string().trim().max(40).optional().default(""),
    email: z.string().trim().email().or(z.literal("")).optional().default(""),
    locale: z.enum(["fr", "ar"]).default("fr"),
  })
  .refine((v) => v.phone.length >= 8 || v.email.length > 0, {
    message: "Téléphone ou e-mail requis",
  });

export const subscribeBackInStock = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof backInStockInput>) => backInStockInput.parse(input))
  .handler(async ({ data }) => {
    const sb = optionalAuthClient();
    await enforceRateLimit(sb, "form", 15, 600);
    const { data: res, error } = await (
      sb.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
    )("subscribe_back_in_stock", {
      _product_id: data.productId,
      _variant_id: data.variantId,
      _phone: data.phone || null,
      _email: data.email || null,
      _locale: data.locale,
    });
    if (error) throw new Error(error.message);
    return res as { id: string; already_subscribed: boolean };
  });
