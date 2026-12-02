import { createServerFn } from "@tanstack/react-start";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { extractCartItemsSummaryText } from "./crm-ai";
import { checkAiFeatureGate, recordAiUsage, sanitizeUntrustedPromptData } from "./runtime.server";

const blogDraftInputSchema = z.object({
  topic: z.string().trim().min(3).max(200),
  category: z.string().trim().max(60).default("guides"),
  keywords: z.string().trim().max(200).optional().default(""),
});

export type SeoBlogDraftResult = {
  source: "openai" | "local_template";
  title_fr: string;
  title_ar: string;
  slug: string;
  excerpt_fr: string;
  content_fr: string;
  content_ar: string;
  seo_title_fr: string;
  seo_description_fr: string;
  seo_keywords: string[];
  linkedProductsCount: number;
};

const llmBlogSchema = z.object({
  title_fr: z.string().min(5).max(120),
  title_ar: z.string().min(4).max(120),
  slug: z.string().min(3).max(100),
  excerpt_fr: z.string().min(20).max(220),
  content_fr: z.string().min(120).max(5000),
  content_ar: z.string().min(60).max(3000),
  seo_title_fr: z.string().min(10).max(65),
  seo_description_fr: z.string().min(50).max(160),
  seo_keywords: z.array(z.string().max(40)).min(3).max(8),
});

function slugify(str: string) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Staff-gated Bilingual SEO Blog Co-Writer connected to live published in-stock catalog products.
 */
export const generateSeoBlogPostDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof blogDraftInputSchema>) =>
    blogDraftInputSchema.parse(input),
  )
  .handler(async ({ data, context }): Promise<SeoBlogDraftResult> => {
    const startedAt = Date.now();
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    const { data: prods } = await sb
      .from("products")
      .select("name_fr, name_ar, slug, price, promo_price, product_variants(inventory(available))")
      .eq("status", "published")
      .order("is_featured", { ascending: false })
      .limit(30);

    const topicWords = data.topic
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    const matchedProducts = (prods ?? [])
      .filter((p) => {
        const vars = (p.product_variants ?? []) as unknown as {
          inventory: { available: number } | { available: number }[] | null;
        }[];
        return vars.some((v) => {
          const inv = Array.isArray(v.inventory) ? v.inventory[0] : v.inventory;
          return Number(inv?.available ?? 0) > 0;
        });
      })
      .sort((a, b) => {
        const aHit = topicWords.some((w) => a.name_fr.toLowerCase().includes(w)) ? 1 : 0;
        const bHit = topicWords.some((w) => b.name_fr.toLowerCase().includes(w)) ? 1 : 0;
        return bHit - aHit;
      })
      .slice(0, 4);

    const productLinksMd = matchedProducts
      .map(
        (p) =>
          `- [${p.name_fr}](/product/${p.slug}) (${Number(p.promo_price ?? p.price).toFixed(3)} DT)`,
      )
      .join("\n");

    const baseSlug = slugify(data.topic) || "guide-maison-noura";
    const kwList = data.keywords
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    const finalKeywords =
      kwList.length > 0 ? kwList : [data.topic.toLowerCase(), "tunisie", "maison noura"];

    const localResult: SeoBlogDraftResult = {
      source: "local_template",
      title_fr: `${data.topic} — Guide complet Tunisie`,
      title_ar: `${data.topic} — دليل شامل في تونس`,
      slug: baseSlug,
      excerpt_fr: `Découvrez nos conseils pratiques sur ${data.topic} en Tunisie et notre sélection disponible avec paiement à la livraison.`,
      content_fr: `## ${data.topic} : l'essentiel à savoir\n\nChez Maison Noura, nous sélectionnons des articles adaptés à votre quotidien en Tunisie avec livraison rapide partout dans les 24 gouvernorats.\n\n## Nos recommandations en stock\n\n${productLinksMd || "- Découvrez toute notre collection sur la boutique."}\n\n## Livraison & paiement à la livraison\n\nCommandez sereinement sans carte bancaire : vous réglez en espèces à la réception et bénéficiez d'un échange simplifié.`,
      content_ar: `## ${data.topic}\n\nنقدّم لكم في Maison Noura أفضل النصائح والمنتجات المتوفرة مع التوصيل السريع والدفع عند الاستلام في كامل تونس.`,
      seo_title_fr: `${data.topic} | Maison Noura Tunisie`.slice(0, 65),
      seo_description_fr: `Guide pratique sur ${data.topic} en Tunisie. Conseils, sélection en stock et paiement à la livraison chez Maison Noura.`,
      seo_keywords: finalKeywords,
      linkedProductsCount: matchedProducts.length,
    };

    const gate = await checkAiFeatureGate("creative_studio", sb);
    if (!gate.allowed || !gate.config.openaiApiKey) {
      void recordAiUsage({
        authClient: sb,
        feature: "blog_seo_cowriter",
        provider: "local_engine",
        model: "local_template",
        promptSummary: `blog:${data.topic.slice(0, 100)}`,
        latencyMs: Date.now() - startedAt,
        outcome: gate.allowed ? "fallback" : "blocked",
        surface: "admin",
      });
      return localResult;
    }

    try {
      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      const result = await generateText({
        model: openai(gate.config.aiModel),
        temperature: 0.45,
        output: Output.object({ schema: llmBlogSchema }),
        system: `Tu es rédacteur SEO bilingue FR/AR pour Maison Noura (e-commerce Tunisie, paiement COD).
- Produis un article utile structuré en Markdown (## titres, puces -).
- Intègre naturellement les liens produits exacts fournis ci-dessous sans modifier les slugs ni les prix.
- Respecte strictement seo_title_fr <= 65 caractères et seo_description_fr entre 100 et 155 caractères.`,
        prompt: `Sujet: ${sanitizeUntrustedPromptData(data.topic, 180)}
Catégorie: ${sanitizeUntrustedPromptData(data.category, 60)}
Mots-clés souhaités: ${sanitizeUntrustedPromptData(finalKeywords.join(", "), 180)}
Produits réels en stock à mailler:
${productLinksMd || "(aucun produit spécifique)"}`,
      });

      const out = result.output;
      const usage = result.totalUsage ?? result.usage;
      void recordAiUsage({
        authClient: sb,
        feature: "blog_seo_cowriter",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: `blog:${data.topic.slice(0, 100)}`,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });

      return {
        source: "openai",
        title_fr: out.title_fr,
        title_ar: out.title_ar,
        slug: slugify(out.slug) || baseSlug,
        excerpt_fr: out.excerpt_fr,
        content_fr: out.content_fr,
        content_ar: out.content_ar,
        seo_title_fr: out.seo_title_fr.slice(0, 65),
        seo_description_fr: out.seo_description_fr.slice(0, 160),
        seo_keywords: out.seo_keywords,
        linkedProductsCount: matchedProducts.length,
      };
    } catch {
      return localResult;
    }
  });

const cartRecoveryInputSchema = z.object({
  cartId: z.string().uuid(),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export type CartRecoveryDraftResult = {
  source: "openai" | "local_template";
  message: string;
  itemsSummary: string;
  phone: string | null;
};

/**
 * Staff-gated smart abandoned cart recovery message generator grounded in cart items.
 */
export const draftAbandonedCartRecovery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof cartRecoveryInputSchema>) =>
    cartRecoveryInputSchema.parse(input),
  )
  .handler(async ({ data, context }): Promise<CartRecoveryDraftResult> => {
    const startedAt = Date.now();
    const sb = context.supabase;
    const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
    if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

    const [{ data: cart, error }, { data: settings }] = await Promise.all([
      sb
        .from("abandoned_carts")
        .select("id, customer_name, customer_phone, subtotal_tnd, items")
        .eq("id", data.cartId)
        .single(),
      sb
        .from("store_settings")
        .select("store_name, free_delivery_threshold")
        .eq("id", true)
        .maybeSingle(),
    ]);

    if (error || !cart) throw new Error("Panier abandonné introuvable.");

    const storeName = settings?.store_name?.trim() || "Maison Noura";
    const itemsSummary = extractCartItemsSummaryText(cart.items);
    const firstName = (cart.customer_name || "Client").trim().split(/\s+/)[0] || "Client";
    const totalStr = `${Number(cart.subtotal_tnd || 0).toFixed(3)} DT`;
    const freeThreshold = settings?.free_delivery_threshold
      ? Number(settings.free_delivery_threshold)
      : null;
    const freeHintFr =
      freeThreshold && Number(cart.subtotal_tnd || 0) >= freeThreshold
        ? "Bonne nouvelle : votre livraison est déjà offerte ! "
        : "";

    const localMsg =
      data.locale === "ar"
        ? `مرحباً ${firstName} 🌿\nلا تزال سلتك لدى ${storeName} (${itemsSummary} — ${totalStr}) متوفرة حالياً.\nيمكنك إتمام الطلب في ثوانٍ والدفع نقداً عند الاستلام.`
        : `Bonjour ${firstName} 🌿\nVotre sélection chez ${storeName} (${itemsSummary} — ${totalStr}) vous attend toujours !\n${freeHintFr}Répondez simplement « OK » si vous souhaitez finaliser la commande avec paiement à la livraison.`;

    const gate = await checkAiFeatureGate("ops_copilot", sb);
    if (!gate.allowed || !gate.config.openaiApiKey) {
      void recordAiUsage({
        authClient: sb,
        feature: "abandoned_cart_recovery",
        provider: "local_engine",
        model: "local_template",
        promptSummary: `cart-recovery:${cart.id}`,
        latencyMs: Date.now() - startedAt,
        outcome: gate.allowed ? "fallback" : "blocked",
        surface: "admin",
      });
      return {
        source: "local_template",
        message: localMsg,
        itemsSummary,
        phone: cart.customer_phone,
      };
    }

    try {
      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      const result = await generateText({
        model: openai(gate.config.aiModel),
        temperature: 0.35,
        system: `Tu rédiges un message WhatsApp de relance panier bienveillant pour ${sanitizeUntrustedPromptData(storeName, 80)} (Tunisie, COD).
Ne promets aucun code promo non autorisé. 3 à 4 lignes max. ${data.locale === "ar" ? "En arabe clair." : "En français chaleureux."}`,
        prompt: `Client: ${sanitizeUntrustedPromptData(firstName, 60)}
Articles: ${sanitizeUntrustedPromptData(itemsSummary, 200)}
Total: ${totalStr}`,
      });
      const message = result.text.trim() || localMsg;
      const usage = result.totalUsage ?? result.usage;
      void recordAiUsage({
        authClient: sb,
        feature: "abandoned_cart_recovery",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: `cart-recovery:${cart.id}`,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });
      return { source: "openai", message, itemsSummary, phone: cart.customer_phone };
    } catch {
      return {
        source: "local_template",
        message: localMsg,
        itemsSummary,
        phone: cart.customer_phone,
      };
    }
  });

const normalizeImportSchema = z.object({
  rawText: z.string().trim().min(5).max(15000),
});

const llmNormalizedImportSchema = z.object({
  rows: z
    .array(
      z.object({
        name_fr: z.string().min(2).max(140),
        name_ar: z.string().min(2).max(140),
        sku: z.string().min(2).max(40),
        price_tnd: z.number().positive(),
        cost_tnd: z.number().nonnegative(),
        stock: z.number().int().nonnegative(),
      }),
    )
    .max(50),
});

/**
 * Staff-gated AI adapter that converts messy supplier CSV / Excel paste (EN/CN/FR)
 * into clean `name_fr;name_ar;sku;price_tnd;cost_tnd;stock` rows ready for preview.
 */
export const normalizeSupplierProductsWithAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: z.input<typeof normalizeImportSchema>) =>
    normalizeImportSchema.parse(input),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ csvText: string; count: number; source: "openai" | "local" }> => {
      const startedAt = Date.now();
      const sb = context.supabase;
      const { data: isStaff, error: roleErr } = await sb.rpc("is_staff");
      if (roleErr || !isStaff) throw new Error("Accès réservé à l'équipe.");

      const gate = await checkAiFeatureGate("ops_copilot", sb);
      if (!gate.allowed || !gate.config.openaiApiKey) {
        return { csvText: data.rawText, count: 0, source: "local" };
      }

      const openai = createOpenAI({ apiKey: gate.config.openaiApiKey });
      const result = await generateText({
        model: openai(gate.config.aiModel),
        temperature: 0.2,
        output: Output.object({ schema: llmNormalizedImportSchema }),
        system: `Tu convertis des lignes brutes d'un catalogue fournisseur (anglais, chinois ou français) vers le format e-commerce tunisien Maison Noura (TND).
Pour chaque ligne: traduis/adapte un nom produit propre en français (name_fr) et en arabe (name_ar), garde ou génère un SKU court sans espaces, convertis ou estime cost_tnd et price_tnd (si un prix manque, applique une marge raisonnable sans inventer de faux champs).`,
        prompt: sanitizeUntrustedPromptData(data.rawText, 10000),
      });

      const rows = result.output.rows;
      const header = "name_fr;name_ar;sku;price_tnd;cost_tnd;stock";
      const body = rows.map(
        (r) =>
          `${r.name_fr.replace(/;/g, ",")};${r.name_ar.replace(/;/g, ",")};${r.sku.replace(/;/g, "-")};${r.price_tnd.toFixed(3)};${r.cost_tnd.toFixed(3)};${r.stock}`,
      );

      const usage = result.totalUsage ?? result.usage;
      void recordAiUsage({
        authClient: sb,
        feature: "supplier_excel_ai_normalize",
        provider: "openai",
        model: gate.config.aiModel,
        promptSummary: `excel-ai:${rows.length} rows`,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        latencyMs: Date.now() - startedAt,
        outcome: "success",
        surface: "admin",
      });

      return {
        csvText: [header, ...body].join("\n"),
        count: rows.length,
        source: "openai",
      };
    },
  );
