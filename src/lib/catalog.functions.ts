import type { Json } from "@/integrations/supabase/types";
import { enforceRateLimit } from "./rate-limit.server";
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { withServerCache } from "./cache/server-cache.server";
import { parseSmartSearchQuery, scoreCatalogItem } from "./ai/tunisian-search";
import type { ProductCardData } from "./shop.functions";

/** Read-only client with the publishable key; RLS limits it to public rows. */
const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

export type PublicCategory = {
  id: string;
  parent_id: string | null;
  name_fr: string;
  name_ar: string | null;
  slug: string;
  description_fr: string | null;
  description_ar: string | null;
  image_url: string | null;
  display_order: number;
  show_in_menu?: boolean;
};

export const MOCK_CATEGORIES: PublicCategory[] = [
  {
    id: "cat-femme",
    parent_id: null,
    name_fr: "Femme",
    name_ar: "المرأة",
    slug: "femme",
    description_fr:
      "Des silhouettes lumineuses, des matières naturelles et des coupes faciles à vivre.",
    description_ar: "إطلالات مشرقة وخامات طبيعية وقصات مريحة لكل يوم.",
    image_url: "/demo/robe-ete-fleurie.jpg",
    display_order: 1,
  },
  {
    id: "cat-homme",
    parent_id: null,
    name_fr: "Homme",
    name_ar: "الرجل",
    slug: "homme",
    description_fr: "Des essentiels bien coupés pour une allure simple et affirmée.",
    description_ar: "قطع أساسية بقصات متقنة وأناقة بسيطة وواثقة.",
    image_url: "/demo/chemise-lin.jpg",
    display_order: 2,
  },
  {
    id: "cat-essentiels",
    parent_id: null,
    name_fr: "Essentiels",
    name_ar: "الأساسيات",
    slug: "essentiels",
    description_fr:
      "Les pièces indispensables du quotidien, choisies pour leur confort et leur tenue.",
    description_ar: "قطع لا غنى عنها لكل يوم، مختارة لراحتها وجودتها.",
    image_url: "/demo/tshirt-coton-bio.jpg",
    display_order: 3,
  },
  {
    id: "cat-audio-son",
    parent_id: null,
    name_fr: "Audio & Son",
    name_ar: "الصوت والسماعات",
    slug: "audio-son",
    description_fr:
      "Casques sans fil, écouteurs et enceintes nomades au son pur et au design épuré.",
    description_ar: "سماعات رأس وأذن ومكبرات صوت لاسلكية بصوت نقي وتصميم أنيق.",
    image_url: "/demo/casque-audio.jpg",
    display_order: 4,
  },
  {
    id: "cat-electromenager",
    parent_id: null,
    name_fr: "Électroménager",
    name_ar: "الأجهزة المنزلية",
    slug: "electromenager",
    description_fr:
      "Petit électroménager de cuisine et café, pensé pour allier performance et esthétique.",
    description_ar: "أجهزة مطبخ وقهوة صغيرة تجمع بين الأداء العالي والتصميم الهادئ.",
    image_url: "/demo/machine-espresso.jpg",
    display_order: 5,
  },
  {
    id: "cat-maison-deco",
    parent_id: null,
    name_fr: "Maison & Déco",
    name_ar: "المنزل والديكور",
    slug: "maison-deco",
    description_fr:
      "Luminaires sans fil et arts de la table aux teintes douces pour un intérieur apaisant.",
    description_ar: "إضاءة لاسلكية وأدوات مائدة بألوان هادئة لمنزل مريح وأنيق.",
    image_url: "/demo/lampe-table.jpg",
    display_order: 6,
  },
  {
    id: "cat-robes",
    parent_id: "cat-femme",
    name_fr: "Robes",
    name_ar: "فساتين",
    slug: "robes",
    description_fr: "Robes fluides et féminines, pensées pour les journées ensoleillées.",
    description_ar: "فساتين انسيابية وأنثوية لأيام مشمسة.",
    image_url: "/demo/robe-ete-fleurie.jpg",
    display_order: 1,
  },
  {
    id: "cat-chemises-femme",
    parent_id: "cat-femme",
    name_fr: "Chemises & blouses",
    name_ar: "قمصان وبلوزات",
    slug: "chemises-femme",
    description_fr: "Des chemises légères et des blouses aux détails délicats.",
    description_ar: "قمصان خفيفة وبلوزات بتفاصيل أنيقة.",
    image_url: "/demo/chemise-lin.jpg",
    display_order: 2,
  },
  {
    id: "cat-vestes-femme",
    parent_id: "cat-femme",
    name_fr: "Vestes & superpositions",
    name_ar: "سترات وقطع متعددة الطبقات",
    slug: "vestes-femme",
    description_fr: "Des couches faciles à porter du matin au soir.",
    description_ar: "قطع عملية يمكن ارتداؤها طوال اليوم.",
    image_url: "/demo/sweat-capuche.jpg",
    display_order: 3,
  },
  {
    id: "cat-chemises-homme",
    parent_id: "cat-homme",
    name_fr: "Chemises",
    name_ar: "قمصان",
    slug: "chemises-homme",
    description_fr: "Des chemises respirantes aux lignes épurées.",
    description_ar: "قمصان خفيفة بتصاميم أنيقة.",
    image_url: "/demo/chemise-lin.jpg",
    display_order: 1,
  },
  {
    id: "cat-vestes-homme",
    parent_id: "cat-homme",
    name_fr: "Vestes & molleton",
    name_ar: "سترات وملابس قطنية",
    slug: "vestes-homme",
    description_fr: "Des pièces confortables pour les journées plus fraîches.",
    description_ar: "قطع مريحة للأيام الباردة.",
    image_url: "/demo/sweat-capuche.jpg",
    display_order: 2,
  },
  {
    id: "cat-tshirts",
    parent_id: "cat-essentiels",
    name_fr: "T-shirts & sweats",
    name_ar: "تي شيرت وسويت شيرت",
    slug: "t-shirts-sweats",
    description_fr: "Des essentiels en coton doux et des sweats confortables.",
    description_ar: "قطع قطنية أساسية وسويت شيرت مريح.",
    image_url: "/demo/tshirt-coton-bio.jpg",
    display_order: 1,
  },
  {
    id: "cat-casques-ecouteurs",
    parent_id: "cat-audio-son",
    name_fr: "Casques & Écouteurs",
    name_ar: "سماعات الرأس والأذن",
    slug: "casques-ecouteurs",
    description_fr: "Réduction de bruit active, confort longue durée et autonomie étendue.",
    description_ar: "عزل نشط للضوضاء وراحة طوال اليوم وبطارية تدوم طويلاً.",
    image_url: "/demo/casque-audio.jpg",
    display_order: 1,
  },
  {
    id: "cat-enceintes-sans-fil",
    parent_id: "cat-audio-son",
    name_fr: "Enceintes sans fil",
    name_ar: "مكبرات صوت لاسلكية",
    slug: "enceintes-sans-fil",
    description_fr: "Enceintes compactes en tissu acoustique pour la maison et vos déplacements.",
    description_ar: "مكبرات صوت مدمجة بقماش صوتي أنيق للمنزل والتنقل.",
    image_url: "/demo/enceinte-bluetooth.jpg",
    display_order: 2,
  },
  {
    id: "cat-cafe-petit-dejeuner",
    parent_id: "cat-electromenager",
    name_fr: "Café & Petit-déjeuner",
    name_ar: "القهوة والفطور",
    slug: "cafe-petit-dejeuner",
    description_fr: "Machines espresso compactes et bouilloires de précision pour vos matins.",
    description_ar: "آلات إسبريسو مدمجة وغلايات دقيقة لصباح مثالي.",
    image_url: "/demo/machine-espresso.jpg",
    display_order: 1,
  },
  {
    id: "cat-cuisine-preparation",
    parent_id: "cat-electromenager",
    name_fr: "Cuisine & Préparation",
    name_ar: "المطبخ والتحضير",
    slug: "cuisine-preparation",
    description_fr: "Appareils malins et cuisson saine au quotidien.",
    description_ar: "أجهزة ذكية لطهي صحي وسريع كل يوم.",
    image_url: "/demo/air-fryer.jpg",
    display_order: 2,
  },
  {
    id: "cat-luminaire-ambiance",
    parent_id: "cat-maison-deco",
    name_fr: "Luminaire & Ambiance",
    name_ar: "الإضاءة والأجواء",
    slug: "luminaire-ambiance",
    description_fr: "Lampes rechargeables à lumière chaude pour le salon ou la table de chevet.",
    description_ar: "مصابيح قابلة للشحن بإضاءة دافئة لغرفة الجلوس أو النوم.",
    image_url: "/demo/lampe-table.jpg",
    display_order: 1,
  },
  {
    id: "cat-arts-de-la-table",
    parent_id: "cat-maison-deco",
    name_fr: "Arts de la table",
    name_ar: "أدوات المائدة",
    slug: "arts-de-la-table",
    description_fr: "Céramiques et grès émaillés façonnés dans des teintes naturelles.",
    description_ar: "أكواب وخزف بألوان طبيعية وملمس أنيق.",
    image_url: "/demo/mugs-ceramique.jpg",
    display_order: 2,
  },
];

export const getPublicCategories = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicCategory[]> =>
    withServerCache(
      "catalog:public-categories",
      { ttlSeconds: 300, swrSeconds: 900, tags: ["catalog", "categories"] },
      async () => {
        const sb = publicClient();
        const { data, error } = await sb
          .from("categories")
          .select(
            "id,parent_id,name_fr,name_ar,slug,description_fr,description_ar,image_url,display_order,show_in_menu",
          )
          .eq("is_active", true)
          .order("display_order")
          .order("name_fr");
        if (error) {
          if (error.message?.includes("schema cache") || error.code === "PGRST205") {
            return MOCK_CATEGORIES;
          }
          throw new Error(error.message);
        }
        const rows = data ?? [];
        if (rows.length === 0) return MOCK_CATEGORIES;
        // Hide children whose parent is inactive (not returned)
        const ids = new Set(rows.map((c) => c.id));
        return rows.filter((c) => !c.parent_id || ids.has(c.parent_id));
      },
    ),
);

const FALLBACK_SETTINGS: Database["public"]["Tables"]["store_settings"]["Row"] = {
  id: true,
  store_name: "Maison Noura",
  enforce_staff_mfa: false,
  enforce_segregation_of_duties: false,
  purchase_approval_threshold_tnd: null,
  currency: "TND",
  price_floor_margin_pct: 0,
  maintenance_mode: false,
  maintenance_message_fr: null,
  maintenance_message_ar: null,
  support_email: "bonjour@maisonnoura.tn",
  support_phone: "+216 70 000 021",
  delivery_fee: 8,
  free_delivery_threshold: 220,
  delivery_cities: [
    "Tunis",
    "Ariana",
    "Ben Arous",
    "Manouba",
    "Nabeul",
    "Zaghouan",
    "Bizerte",
    "Béja",
    "Jendouba",
    "Le Kef",
    "Siliana",
    "Sousse",
    "Monastir",
    "Mahdia",
    "Sfax",
    "Kairouan",
    "Kasserine",
    "Sidi Bouzid",
    "Gabès",
    "Médenine",
    "Tataouine",
    "Gafsa",
    "Tozeur",
    "Kébili",
  ],
  announcement_fr: "Livraison offerte dès 220 DT — paiement à la livraison",
  announcement_ar: "توصيل مجاني ابتداءً من 220 د.ت — الدفع عند الاستلام",
  default_low_stock_threshold: 5,
  unconfirmed_alert_hours: 24,
  seg_vip_orders: 3,
  seg_vip_spent_tnd: 500,
  seg_high_basket_tnd: 200,
  seg_loyal_orders: 2,
  seg_inactive_days: 60,
  loyalty_expiry_enabled: false,
  loyalty_expiry_months: 12,
  customer_retention_years: 3,
  out_of_stock_mode: "alert",
  weight_included_grams: 0,
  weight_fee_per_kg: 0,
  measure_visits: false,
  return_window_days: 14,
  cod_reconcile_alert_days: 7,
  stock_valuation_method: "FIFO",
  commission_fixed_fee: 0,
  condition_options: ["new", "like_new", "good"],
  default_commission_pct: 10,
  notify_channels: ["email"],
  reapprove_seller_edits: true,
  require_phone_otp: false,
  seller_terms_ar: null,
  seller_terms_fr: null,
  sms_provider: "none",
  footer_config: {},
  updated_at: new Date().toISOString(),
};

export const getStoreSettings = createServerFn({ method: "GET" }).handler(async () =>
  withServerCache(
    "catalog:store-settings",
    { ttlSeconds: 300, swrSeconds: 900, tags: ["settings"] },
    async () => {
      const sb = publicClient();
      const [{ data, error }, stampRes] = await Promise.all([
        sb.from("store_settings").select("*").maybeSingle(),
        (
          sb.rpc as unknown as (
            fn: string,
          ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
        )("get_public_stamp_duty"),
      ]);
      const stampDutyTnd =
        !stampRes.error && stampRes.data != null && Number.isFinite(Number(stampRes.data))
          ? Number(stampRes.data)
          : 0;
      if (error) {
        if (error.message?.includes("schema cache") || error.code === "PGRST205") {
          return { ...FALLBACK_SETTINGS, stamp_duty_tnd: stampDutyTnd };
        }
        throw new Error(error.message);
      }
      return { ...(data ?? FALLBACK_SETTINGS), stamp_duty_tnd: stampDutyTnd };
    },
  ),
);

export const getNavLinks = createServerFn({ method: "GET" }).handler(async () =>
  withServerCache(
    "catalog:nav-links",
    { ttlSeconds: 300, swrSeconds: 900, tags: ["settings"] },
    async () => {
      // Extra links only: an unreadable table must never break a page.
      const { data } = await publicClient()
        .from("nav_links")
        .select("id, location, label_fr, label_ar, href")
        .eq("is_active", true)
        .order("display_order")
        .limit(30);
      return data ?? [];
    },
  ),
);

export const navLinksQuery = () =>
  queryOptions({
    queryKey: ["public", "nav-links"],
    queryFn: () => getNavLinks(),
    staleTime: 5 * 60_000,
  });

export const publicCategoriesQuery = () =>
  queryOptions({
    queryKey: ["public", "categories"],
    queryFn: () => getPublicCategories(),
    staleTime: 5 * 60_000,
  });

export const storeSettingsQuery = () =>
  queryOptions({
    queryKey: ["public", "settings"],
    queryFn: () => getStoreSettings(),
    staleTime: 5 * 60_000,
  });

export type PublicHomepageSection = {
  id: string;
  section_key: string;
  title_fr: string;
  title_ar: string;
  subtitle_fr: string | null;
  subtitle_ar: string | null;
  is_enabled: boolean;
  display_order: number;
  config?: Json;
};

export const getHomepageSections = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicHomepageSection[]> =>
    withServerCache(
      "catalog:homepage-sections",
      { ttlSeconds: 180, swrSeconds: 600, tags: ["home", "settings"] },
      async () => {
        const sb = publicClient();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data, error } = await (sb as any)
          .from("homepage_sections")
          .select(
            "id, section_key, title_fr, title_ar, subtitle_fr, subtitle_ar, is_enabled, display_order, config",
          )
          .order("display_order");
        if (error) return [];
        return (data ?? []) as PublicHomepageSection[];
      },
    ),
);

export const homepageSectionsQuery = () =>
  queryOptions({
    queryKey: ["public", "homepage-sections"],
    queryFn: () => getHomepageSections(),
    staleTime: 3 * 60_000,
  });

export type SearchSuggestion = {
  id: string;
  slug: string;
  name_fr: string;
  name_ar: string | null;
  brand: string | null;
  price: number;
  promo_price: number | null;
  image: string | null;
};

const suggestionSchema = z.object({
  q: z.string().trim().min(1).max(120),
});

export const searchCatalogSuggestions = createServerFn({ method: "GET" })
  .inputValidator((input: { q: string }) => suggestionSchema.parse(input))
  .handler(async ({ data }): Promise<SearchSuggestion[]> => {
    const term = data.q.replace(/[%,()]/g, " ").trim();
    if (!term) return [];
    try {
      await enforceRateLimit(publicClient(), "suggest", 120, 60);
    } catch {
      return [];
    }
    return withServerCache(
      `catalog:suggest:v2:${term.toLowerCase()}`,
      { ttlSeconds: 60, swrSeconds: 180, tags: ["catalog"] },
      async () => {
        const sb = publicClient();
        const intent = parseSmartSearchQuery(term);
        // A reference may belong to a variant only.
        const { data: bySku } = await sb
          .from("product_variants")
          .select("product_id")
          .ilike("sku", `%${term}%`)
          .limit(12);
        const skuFilter = bySku?.length
          ? `,id.in.(${bySku.map((v) => v.product_id).join(",")})`
          : "";
        const { data: exactRows } = await sb
          .from("products")
          .select(
            "id, slug, name_fr, name_ar, brand, price, promo_price, product_images(url, position)",
          )
          .eq("status", "published")
          .or(
            `name_fr.ilike.%${term}%,name_ar.ilike.%${term}%,sku.ilike.%${term}%,brand.ilike.%${term}%${skuFilter}`,
          )
          .order("is_featured", { ascending: false })
          .limit(6);

        const mappedExact: SearchSuggestion[] = (exactRows ?? []).map((p) => {
          const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
          return {
            id: p.id,
            slug: p.slug,
            name_fr: p.name_fr,
            name_ar: p.name_ar,
            brand: p.brand,
            price: Number(p.price),
            promo_price: p.promo_price == null ? null : Number(p.promo_price),
            image: imgs[0]?.url ?? null,
          };
        });

        // Tier-0/1 smart Derja/FR/AR/typo expansion when exact search yields few hits or intent signals exist
        if (mappedExact.length >= 4 && !intent.hasIntentSignals) {
          return mappedExact;
        }

        const [prodsRes, catsRes] = await Promise.all([
          sb
            .from("products")
            .select(
              "id, slug, name_fr, name_ar, sku, brand, category_id, description_fr, description_ar, price, promo_price, is_featured, product_images(url, position)",
            )
            .eq("status", "published")
            .limit(250),
          sb.from("categories").select("id, name_fr, name_ar").eq("is_active", true),
        ]);

        const catMap = new Map(
          (catsRes.data ?? []).map((c) => [c.id, { fr: c.name_fr, ar: c.name_ar }]),
        );

        const scored = (prodsRes.data ?? [])
          .map((p) => {
            const cat = p.category_id ? catMap.get(p.category_id) : undefined;
            const score = scoreCatalogItem(intent, {
              id: p.id,
              name_fr: p.name_fr,
              name_ar: p.name_ar,
              sku: p.sku,
              brand: p.brand,
              category_fr: cat?.fr ?? null,
              category_ar: cat?.ar ?? null,
              description_fr: p.description_fr,
              description_ar: p.description_ar,
              price: Number(p.price),
              promo_price: p.promo_price == null ? null : Number(p.promo_price),
              in_stock: true,
              is_featured: p.is_featured,
            });
            return { p, score };
          })
          .filter((x) => x.score > 2)
          .sort((a, b) => b.score - a.score)
          .slice(0, 6);

        if (!scored.length) return mappedExact;

        const seen = new Set<string>();
        const merged: SearchSuggestion[] = [];
        for (const item of intent.hasIntentSignals ? [] : mappedExact) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        for (const { p } of scored) {
          if (merged.length >= 6) break;
          if (seen.has(p.id)) continue;
          seen.add(p.id);
          const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
          merged.push({
            id: p.id,
            slug: p.slug,
            name_fr: p.name_fr,
            name_ar: p.name_ar,
            brand: p.brand,
            price: Number(p.price),
            promo_price: p.promo_price == null ? null : Number(p.promo_price),
            image: imgs[0]?.url ?? null,
          });
        }
        return merged;
      },
    );
  });

const PG_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getProductsByIds = createServerFn({ method: "POST" })
  .inputValidator((input: { ids: string[] }) =>
    z.object({ ids: z.array(z.string().regex(PG_UUID_RE)).max(60) }).parse(input),
  )
  .handler(async ({ data }): Promise<ProductCardData[]> => {
    if (!data.ids.length) return [];
    const sb = publicClient();
    const [{ data: rows, error }, avail] = await Promise.all([
      sb
        .from("products")
        .select(
          "id, slug, name_fr, name_ar, brand, price, promo_price, rating_avg, rating_count, is_featured, product_images(url, position)",
        )
        .in("id", data.ids)
        .eq("status", "published"),
      sb.rpc("get_variant_availability", { _product_ids: data.ids }),
    ]);
    if (error || !rows) return [];
    const stock = new Map<string, number>();
    for (const a of avail.data ?? []) {
      stock.set(a.product_id, (stock.get(a.product_id) ?? 0) + Math.max(a.available, 0));
    }
    const byId = new Map(
      rows.map((p) => {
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
          in_stock: (stock.get(p.id) ?? 0) > 0,
        };
        return [p.id, card] as const;
      }),
    );
    return data.ids.map((id) => byId.get(id)).filter((x): x is ProductCardData => Boolean(x));
  });

export const subscribeNewsletter = createServerFn({ method: "POST" })
  .inputValidator((input: { email: string; locale?: "fr" | "ar" }) =>
    z
      .object({
        email: z.string().trim().email("Adresse e-mail invalide."),
        locale: z.enum(["fr", "ar"]).default("fr"),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const sb = publicClient();
    await enforceRateLimit(sb, "form", 5, 600);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (sb as any).rpc("subscribe_newsletter", {
      _email: data.email,
      _locale: data.locale,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const contactInquirySchema = z.object({
  fullName: z.string().trim().min(2, "Nom requis").max(120),
  phone: z.string().trim().min(8, "Téléphone requis").max(30),
  email: z.string().trim().email().or(z.literal("")).default(""),
  subject: z.string().trim().min(2).max(160),
  orderRef: z.string().trim().max(40).default(""),
  message: z.string().trim().min(5, "Message trop court").max(2000),
});

export type ContactInquiryInput = z.input<typeof contactInquirySchema>;

const contactInquiryResultSchema = z.object({
  ok: z.literal(true),
  reference: z.string().min(1),
  persisted: z.boolean(),
});

/** Saves customer contact inquiries into CRM via SECURITY DEFINER RPC and returns a tracking reference. */
export const submitContactInquiry = createServerFn({ method: "POST" })
  .inputValidator((input: ContactInquiryInput) => contactInquirySchema.parse(input))
  .handler(async ({ data }): Promise<{ ok: true; reference: string; persisted: boolean }> => {
    const contactClient = publicClient();
    await enforceRateLimit(contactClient, "form", 5, 600);
    const { data: result, error } = await contactClient.rpc("submit_contact_inquiry", {
      _full_name: data.fullName,
      _phone: data.phone,
      ...(data.email ? { _email: data.email } : {}),
      _subject: data.subject,
      ...(data.orderRef ? { _order_ref: data.orderRef } : {}),
      _message: data.message,
    });
    if (error) throw new Error(error.message);
    return contactInquiryResultSchema.parse(result);
  });
