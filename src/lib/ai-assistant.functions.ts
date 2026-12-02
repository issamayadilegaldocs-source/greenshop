import { enforceRateLimit } from "./rate-limit.server";
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { checkAiFeatureGate, recordAiUsage } from "./ai/runtime.server";
import {
  runShoppingAssistant,
  type AssistantCatalogProduct,
  type AssistantDeliveryQuote,
  type AssistantToolsAdapter,
} from "./ai/assistant.server";
import { parseSmartSearchQuery, scoreCatalogItem } from "./ai/tunisian-search";
import { withServerCache } from "./cache/server-cache.server";
import {
  assistantRequestSchema,
  type AssistantOrderCard,
  type AssistantReplyResponse,
  type AssistantRequestRaw,
  type AssistantVariantOption,
} from "./ai-assistant.schema";

const optionalAuthClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  const authHeader = getRequest()?.headers?.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const hasValidJwt = token.split(".").length === 3;
  return {
    hasValidJwt,
    sb: createClient<Database>(supabaseUrl(), key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      global: {
        fetch: createSupabaseFetch(key),
        ...(hasValidJwt ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      },
    }),
  };
});

type RawProductRow = {
  id: string;
  slug: string;
  sku: string;
  name_fr: string;
  name_ar: string | null;
  brand: string | null;
  price: number;
  promo_price: number | null;
  category_id: string | null;
  description_fr: string | null;
  description_ar: string | null;
  is_featured: boolean;
  rating_avg: number;
  rating_count: number;
  product_images: { url: string; position: number }[] | null;
  product_variants:
    | {
        id: string;
        sku: string;
        price: number;
        promo_price: number | null;
        is_active: boolean;
        variant_attribute_values: { attribute_id: string; option_id: string }[] | null;
      }[]
    | null;
};

async function hydrateAssistantProducts(
  sb: SupabaseClient<Database>,
  rows: RawProductRow[],
  catById: Map<string, { fr: string; ar: string | null }>,
): Promise<AssistantCatalogProduct[]> {
  if (!rows.length) return [];

  const productIds = rows.map((p) => p.id);
  const optionIds = new Set<string>();
  for (const p of rows) {
    for (const v of p.product_variants ?? []) {
      if (!v.is_active) continue;
      for (const av of v.variant_attribute_values ?? []) {
        if (av.option_id) optionIds.add(av.option_id);
      }
    }
  }

  const [availRes, optsRes] = await Promise.all([
    sb.rpc("get_variant_availability", { _product_ids: productIds }),
    optionIds.size > 0
      ? sb
          .from("category_attribute_options")
          .select("id, value, label_fr, label_ar")
          .in("id", [...optionIds])
      : Promise.resolve({ data: [], error: null }),
  ]);

  const availByVariant = new Map<string, number>();
  for (const a of availRes.data ?? []) {
    availByVariant.set(a.variant_id, Math.max(0, Number(a.available ?? 0)));
  }

  const optById = new Map(
    (optsRes.data ?? []).map((o) => [
      o.id,
      {
        fr: o.label_fr || o.value,
        ar: o.label_ar || o.label_fr || o.value,
      },
    ]),
  );

  return rows.map((p) => {
    const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
    const activeVars = (p.product_variants ?? []).filter((v) => v.is_active);

    const variants: AssistantVariantOption[] = activeVars.map((v) => {
      const optList = (v.variant_attribute_values ?? [])
        .map((x) => optById.get(x.option_id))
        .filter((x): x is { fr: string; ar: string } => Boolean(x));
      return {
        id: v.id,
        sku: v.sku,
        labelFr: optList.length ? optList.map((o) => o.fr).join(" / ") : "Standard",
        labelAr: optList.length ? optList.map((o) => o.ar).join(" / ") : "قياسي",
        price: Number(v.price),
        promo_price: v.promo_price != null ? Number(v.promo_price) : null,
        available: availByVariant.get(v.id) ?? 0,
      };
    });

    const defaultVar = variants.find((v) => v.available > 0) ?? variants[0] ?? null;
    const inStock = variants.some((v) => v.available > 0);
    const cat = p.category_id ? catById.get(p.category_id) : undefined;

    return {
      id: p.id,
      slug: p.slug,
      sku: p.sku,
      name_fr: p.name_fr,
      name_ar: p.name_ar,
      brand: p.brand,
      category_fr: cat?.fr ?? null,
      category_ar: cat?.ar ?? null,
      description_fr: p.description_fr,
      description_ar: p.description_ar,
      rating_avg: Number(p.rating_avg ?? 0),
      rating_count: Number(p.rating_count ?? 0),
      price: defaultVar ? defaultVar.price : Number(p.price),
      promo_price:
        defaultVar && defaultVar.promo_price != null
          ? defaultVar.promo_price
          : p.promo_price != null
            ? Number(p.promo_price)
            : null,
      image: imgs[0]?.url ?? null,
      in_stock: inStock,
      defaultVariantId: defaultVar?.id ?? null,
      variantLabelFr: defaultVar?.labelFr ?? "Standard",
      variantLabelAr: defaultVar?.labelAr ?? "قياسي",
      variants: variants.slice(0, 8),
    };
  });
}

const PRODUCT_SELECT =
  "id, slug, sku, name_fr, name_ar, brand, price, promo_price, category_id, description_fr, description_ar, is_featured, rating_avg, rating_count, product_images(url, position), product_variants(id, sku, price, promo_price, is_active, variant_attribute_values(attribute_id, option_id))";

/** Safe public check: whether the storefront AI assistant bubble should be shown. */
export const getAssistantStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ enabled: boolean }> =>
    withServerCache(
      "assistant:public-status",
      { ttlSeconds: 300, swrSeconds: 900, tags: ["settings", "assistant"] },
      async () => {
        const key = supabasePublishableKey();
        const sb = createClient<Database>(supabaseUrl(), key, {
          auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
          global: { fetch: createSupabaseFetch(key) },
        });
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { data, error } = await (sb as any).rpc("get_assistant_public_status");
          if (!error && typeof data === "boolean") return { enabled: data };
        } catch {
          // Migration not applied yet — default to enabled.
        }
        return { enabled: true };
      },
    ),
);

/** Public/authenticated storefront AI shopping assistant v2 with context & live tools. */
export const sendAssistantMessage = createServerFn({ method: "POST" })
  .inputValidator((input: AssistantRequestRaw) => assistantRequestSchema.parse(input))
  .handler(async ({ data }): Promise<AssistantReplyResponse> => {
    const startedAt = performance.now();
    const { sb, hasValidJwt } = optionalAuthClient();
    await enforceRateLimit(sb, "ai", 30, 600);

    const activeSlugMatch = /^\/product\/([^/?#]+)/i.exec(data.currentPath ?? "");
    const activeSlug = activeSlugMatch ? decodeURIComponent(activeSlugMatch[1]!) : null;

    const [settingsRes, categoriesRes, previewRes, activeProdRes, paymentsRes, pickupRes] =
      await Promise.all([
        sb
          .from("store_settings")
          .select(
            "delivery_fee, free_delivery_threshold, return_window_days, delivery_cities, support_phone",
          )
          .eq("id", true)
          .maybeSingle(),
        sb.from("categories").select("id, name_fr, name_ar").eq("is_active", true),
        sb
          .from("products")
          .select(PRODUCT_SELECT)
          .eq("status", "published")
          .order("is_featured", { ascending: false })
          .order("published_at", { ascending: false })
          .limit(18),
        activeSlug
          ? sb
              .from("products")
              .select(PRODUCT_SELECT)
              .eq("status", "published")
              .eq("slug", activeSlug)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (sb as any)
          .from("payment_providers")
          .select("name, is_active")
          .eq("is_active", true)
          .then(
            (r: { data?: { name?: string }[] | null }) => r.data ?? [],
            () => [],
          ),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (sb as any)
          .from("warehouses")
          .select("name_fr, city")
          .eq("is_active", true)
          .eq("is_pickup_enabled", true)
          .then(
            (r: { data?: { name_fr?: string; city?: string }[] | null }) => r.data ?? [],
            () => [],
          ),
      ]);

    const catById = new Map(
      (categoriesRes.data ?? []).map((c) => [c.id, { fr: c.name_fr, ar: c.name_ar }]),
    );

    const [catalogPreview, activeHydrated] = await Promise.all([
      hydrateAssistantProducts(sb, (previewRes.data ?? []) as unknown as RawProductRow[], catById),
      activeProdRes.data
        ? hydrateAssistantProducts(sb, [activeProdRes.data as unknown as RawProductRow], catById)
        : Promise.resolve([]),
    ]);
    const activeProduct = activeHydrated[0] ?? null;

    // Signed-in customer's recent orders (RLS-scoped)
    let userOrders: AssistantOrderCard[] = [];
    if (hasValidJwt) {
      const { data: ordRows } = await sb
        .from("orders")
        .select("reference, status, total, city, created_at, order_items(product_name, quantity)")
        .order("created_at", { ascending: false })
        .limit(5);
      if (ordRows?.length) {
        userOrders = ordRows.map((o) => ({
          order_number: o.reference,
          status: o.status,
          total: Number(o.total),
          city: o.city,
          created_at: o.created_at,
          items_summary:
            (o.order_items ?? [])
              .map((i) => `${i.quantity}× ${i.product_name}`)
              .slice(0, 3)
              .join(", ") || null,
          source: "my_orders",
        }));
      }
    }

    const trackOrderImpl = async (
      orderRef: string,
      phoneDigits: string,
    ): Promise<AssistantOrderCard | null> => {
      const ownMatch = userOrders.find(
        (o) => o.order_number.toUpperCase() === orderRef.toUpperCase(),
      );
      if (ownMatch) return ownMatch;
      const digits = phoneDigits.replace(/\D/g, "");
      if (digits.length < 8) return null;
      const { data: tracked } = await sb.rpc("track_order", {
        _reference: orderRef.toUpperCase(),
        _phone: digits,
      });
      if (tracked && typeof tracked === "object" && !Array.isArray(tracked)) {
        const t = tracked as {
          reference?: string;
          status?: string;
          total?: number;
          city?: string;
          created_at?: string;
          items?: { product_name?: string; quantity?: number }[];
        };
        if (t.reference && t.status) {
          return {
            order_number: t.reference,
            status: t.status,
            total: Number(t.total ?? 0),
            city: t.city ?? null,
            created_at: t.created_at ?? new Date().toISOString(),
            items_summary:
              (t.items ?? [])
                .map((i) => `${i.quantity ?? 1}× ${i.product_name ?? ""}`)
                .slice(0, 3)
                .join(", ") || null,
            source: "tracked",
          };
        }
      }
      return null;
    };

    // Detect explicit order reference mentioned in the last 2 user messages
    let trackedOrder: AssistantOrderCard | null = null;
    let trackAttemptedWithoutPhone: string | null = null;
    const recentUserText = data.messages
      .filter((m) => m.role === "user")
      .slice(-2)
      .map((m) => m.content)
      .join(" ");
    const refMatch = /\b(WS\d{4}-\d{4,8})\b/i.exec(recentUserText);
    if (refMatch) {
      const orderRef = refMatch[1]!.toUpperCase();
      const ownMatch = userOrders.find((o) => o.order_number.toUpperCase() === orderRef);
      if (ownMatch) {
        trackedOrder = ownMatch;
      } else {
        const withoutRef = recentUserText.replace(orderRef, " ");
        const phoneMatch = /(\+?\d[\d\s-]{6,14}\d)/.exec(withoutRef);
        if (phoneMatch) {
          trackedOrder = await trackOrderImpl(orderRef, phoneMatch[1]!);
        }
        if (!trackedOrder) {
          trackAttemptedWithoutPhone = orderRef;
        }
      }
    }

    const settings = settingsRes.data;
    const defaultFee = Number(settings?.delivery_fee ?? 7);
    const defaultThreshold =
      settings?.free_delivery_threshold != null ? Number(settings.free_delivery_threshold) : null;

    // Live Tool Adapter — searches the FULL published catalog, hydrates real variants, quotes live delivery zones
    const toolsAdapter: AssistantToolsAdapter = {
      searchCatalog: async ({
        query,
        maxPrice,
        minPrice,
        onSale,
        inStockOnly = true,
        limit = 6,
      }) => {
        const intent = parseSmartSearchQuery(query);
        const effMax = maxPrice ?? intent.maxPrice;
        const effMin = minPrice ?? intent.minPrice;
        const effSale = Boolean(onSale || intent.onSale);

        const { data: candidates } = await sb
          .from("products")
          .select(
            "id, slug, sku, name_fr, name_ar, brand, category_id, description_fr, description_ar, price, promo_price, is_featured",
          )
          .eq("status", "published")
          .limit(400);

        if (!candidates?.length) return [];

        const scored = candidates
          .map((c) => {
            const cat = c.category_id ? catById.get(c.category_id) : undefined;
            const price = Number(c.price);
            const promo = c.promo_price != null ? Number(c.promo_price) : null;
            const effPrice = promo != null && promo < price ? promo : price;
            const score = scoreCatalogItem(intent, {
              id: c.id,
              name_fr: c.name_fr,
              name_ar: c.name_ar,
              sku: c.sku,
              brand: c.brand,
              category_fr: cat?.fr ?? null,
              category_ar: cat?.ar ?? null,
              description_fr: c.description_fr,
              description_ar: c.description_ar,
              price,
              promo_price: promo,
              in_stock: true,
              is_featured: c.is_featured,
            });
            return { id: c.id, score, effPrice, price, promo };
          })
          .filter((x) => {
            if (effMax != null && x.effPrice > effMax) return false;
            if (effMin != null && x.effPrice < effMin) return false;
            if (effSale && !(x.promo != null && x.promo < x.price)) return false;
            return intent.tokens.length === 0 ? x.score >= 0 : x.score > 1;
          })
          .sort((a, b) => b.score - a.score || a.effPrice - b.effPrice)
          .slice(0, Math.min(18, Math.max(limit * 2, 10)));

        if (!scored.length) return [];

        const { data: fullRows } = await sb
          .from("products")
          .select(PRODUCT_SELECT)
          .in(
            "id",
            scored.map((s) => s.id),
          );

        const hydrated = await hydrateAssistantProducts(
          sb,
          (fullRows ?? []) as unknown as RawProductRow[],
          catById,
        );
        const byId = new Map(hydrated.map((h) => [h.id, h]));
        const ordered = scored
          .map((s) => byId.get(s.id))
          .filter((p): p is AssistantCatalogProduct => Boolean(p))
          .filter((p) => (inStockOnly ? p.in_stock : true));

        return ordered.slice(0, limit);
      },

      getProductBySlug: async (slug: string) => {
        if (activeProduct && activeProduct.slug === slug) return activeProduct;
        const { data: row } = await sb
          .from("products")
          .select(PRODUCT_SELECT)
          .eq("status", "published")
          .eq("slug", slug)
          .maybeSingle();
        if (!row) return null;
        const hydrated = await hydrateAssistantProducts(
          sb,
          [row as unknown as RawProductRow],
          catById,
        );
        return hydrated[0] ?? null;
      },

      quoteDelivery: async (city: string, subtotal: number): Promise<AssistantDeliveryQuote> => {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const { data: q, error } = await (sb as any).rpc("quote_delivery", {
            _city: city,
            _subtotal: Math.max(0, subtotal),
          });
          if (!error && q && typeof q === "object") {
            return {
              city,
              fee: Number(q.fee ?? defaultFee),
              free_threshold:
                q.free_threshold != null ? Number(q.free_threshold) : defaultThreshold,
              eta_days_min: q.eta_days_min != null ? Number(q.eta_days_min) : 1,
              eta_days_max: q.eta_days_max != null ? Number(q.eta_days_max) : 3,
            };
          }
        } catch {
          // Fallback to flat store settings
        }
        const fee = defaultThreshold != null && subtotal >= defaultThreshold ? 0 : defaultFee;
        return {
          city,
          fee,
          free_threshold: defaultThreshold,
          eta_days_min: 1,
          eta_days_max: 3,
        };
      },

      trackOrder: trackOrderImpl,
    };

    const onlineNames = (paymentsRes as { name?: string }[])
      .map((p) => p.name?.trim())
      .filter((x): x is string => Boolean(x));
    const paymentMethodsFr = ["Paiement à la livraison (COD)", ...onlineNames];
    const paymentMethodsAr = ["الدفع عند الاستلام (COD)", ...onlineNames];
    const pickupLocations = (pickupRes as { name_fr?: string; city?: string }[])
      .map((w) => [w.name_fr, w.city].filter(Boolean).join(" — "))
      .filter(Boolean);

    const gate = await checkAiFeatureGate("assistant", hasValidJwt ? sb : undefined);
    const lastUserPrompt =
      [...data.messages].reverse().find((m) => m.role === "user")?.content ?? "";

    const runResult = await runShoppingAssistant(
      data.messages,
      {
        locale: data.locale,
        currentPath: data.currentPath ?? null,
        deliveryFee: defaultFee,
        freeDeliveryThreshold: defaultThreshold,
        returnWindowDays: settings?.return_window_days ?? 14,
        citiesCount: settings?.delivery_cities?.length ?? 24,
        citiesList: settings?.delivery_cities ?? [
          "Tunis",
          "Ariana",
          "Ben Arous",
          "Manouba",
          "Sousse",
          "Sfax",
          "Nabeul",
          "Bizerte",
          "Monastir",
          "Mahdia",
          "Kairouan",
          "Gabès",
          "Médenine",
          "Gafsa",
        ],
        supportPhone: settings?.support_phone ?? null,
        paymentMethodsFr,
        paymentMethodsAr,
        pickupLocations,
        isSignedIn: hasValidJwt,
        cartSummary: data.cartSummary ?? null,
        activeProduct,
        catalogPreview,
        userOrders,
        trackedOrder,
        trackAttemptedWithoutPhone,
        toolsAdapter,
      },
      gate.config,
      gate.allowed,
    );

    const mode = runResult.response.ok ? runResult.response.mode : "smart_catalog";
    await recordAiUsage({
      authClient: hasValidJwt ? sb : undefined,
      feature: "shopping_assistant",
      provider: mode === "openai" ? "openai" : "smart_catalog",
      model: mode === "openai" ? gate.config.aiModel : "tunisian-search-v2",
      promptSummary: lastUserPrompt.slice(0, 140),
      inputTokens: runResult.usage.inputTokens,
      outputTokens: runResult.usage.outputTokens,
      latencyMs: performance.now() - startedAt,
      outcome: mode === "openai" ? "success" : gate.allowed ? "fallback" : "blocked",
      surface: "storefront",
    });

    return runResult.response;
  });
