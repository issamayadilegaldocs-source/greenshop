import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { supabasePublishableKey, supabaseUrl } from "@/integrations/supabase/env";
import { createSupabaseFetch } from "@/integrations/supabase/fetch";
import { enforceRateLimit } from "@/lib/rate-limit.server";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/orders";
import { detectTunisianGovernorateFromText } from "./checkout-coach";
import { normalizeMultilingualText } from "./tunisian-search";

const publicClient = createServerOnlyFn(() => {
  const key = supabasePublishableKey();
  return createClient<Database>(supabaseUrl(), key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: createSupabaseFetch(key) },
  });
});

const supportHelpInputSchema = z.object({
  subject: z.string().trim().max(200).default(""),
  message: z.string().trim().max(1200).default(""),
  orderRef: z.string().trim().max(60).default(""),
  phone: z.string().trim().max(40).default(""),
  locale: z.enum(["fr", "ar"]).default("fr"),
});

export type InstantSupportHelp = {
  kind: "order_status" | "delivery" | "returns" | "payment";
  titleFr: string;
  titleAr: string;
  bodyFr: string;
  bodyAr: string;
  ctaLabelFr?: string;
  ctaLabelAr?: string;
  ctaTo?: "/track-order" | "/my-orders" | "/my-returns" | "/shop";
  ctaSearch?: Record<string, string>;
};

const ORDER_REF_RE = /\b((?:WS|MN|EX|POS)-?[A-Z0-9-]{4,20})\b/i;
const DELIVERY_RE =
  /\b(livraison|livreur|frais|delai|d[eé]lai|expedition|exp[eé]dition|colis|quand|combien.*livraison|gratuit)\b|(توصيل|شحن|مصاريف|وقت|متى|مجاني)/i;
const RETURN_RE =
  /\b(retour|retourner|echange|[eé]change|[eé]changer|remboursement|rembourser|taille.*petit|taille.*grand|trop\s+petit|trop\s+grand|chang(er|ement))\b|(إرجاع|استرجاع|استبدال|تبديل|مقاس|رد)/i;
const PAYMENT_RE =
  /\b(paiement|payer|cod|especes|esp[eè]ces|carte|bancaire|edinar|konnect|flouci|retrait|boutique|showroom|click)\b|(دفع|خلاص|كاش|نقدا|بطاقة|سحب|المتجر)/i;

/**
 * Tier-0 pre-ticket instant help for /contact.
 * Always grounded in live Supabase tables/RPCs; returns null if no high-confidence answer applies.
 */
export const getInstantSupportHelp = createServerFn({ method: "POST" })
  .inputValidator((input: z.input<typeof supportHelpInputSchema>) =>
    supportHelpInputSchema.parse(input),
  )
  .handler(async ({ data }): Promise<InstantSupportHelp | null> => {
    const combined = `${data.subject} ${data.message}`.trim();
    const candidateRef = (data.orderRef || combined.match(ORDER_REF_RE)?.[1] || "")
      .trim()
      .toUpperCase();
    const digitsPhone = data.phone.replace(/\D/g, "");
    const sb = publicClient();

    // 1. Live order lookup when both reference and phone are provided
    if (candidateRef.length >= 5 && digitsPhone.length >= 8) {
      try {
        await enforceRateLimit(sb, "track", 15, 600);
        const { data: tracked, error } = await sb.rpc("track_order", {
          _reference: candidateRef,
          _phone: data.phone.trim(),
        });
        if (!error && tracked && typeof tracked === "object") {
          const rec = tracked as {
            reference?: string;
            status?: OrderStatus;
            city?: string;
            total?: number;
            shipment?: { carrier_name?: string | null; tracking_number?: string | null } | null;
          };
          const st = rec.status ?? "pending";
          const labels = ORDER_STATUS_LABELS[st] ?? [st, st];
          const carrierInfoFr = rec.shipment?.tracking_number
            ? ` · Colis ${rec.shipment.carrier_name ?? ""} #${rec.shipment.tracking_number}`
            : "";
          const carrierInfoAr = rec.shipment?.tracking_number
            ? ` · الشحنة ${rec.shipment.carrier_name ?? ""} #${rec.shipment.tracking_number}`
            : "";
          return {
            kind: "order_status",
            titleFr: `Commande ${rec.reference ?? candidateRef} : ${labels[0]}`,
            titleAr: `الطلب ${rec.reference ?? candidateRef}: ${labels[1]}`,
            bodyFr: `Ville : ${rec.city ?? "—"} · Total : ${Number(rec.total ?? 0).toFixed(3)} DT${carrierInfoFr}. Vous pouvez consulter l'historique détaillé en direct.`,
            bodyAr: `الولاية: ${rec.city ?? "—"} · المجموع: ${Number(rec.total ?? 0).toFixed(3)} د.ت${carrierInfoAr}. يمكنك متابعة التفاصيل مباشرة.`,
            ctaLabelFr: "Ouvrir le suivi en direct",
            ctaLabelAr: "فتح التتبع المباشر",
            ctaTo: "/track-order",
            ctaSearch: { ref: rec.reference ?? candidateRef, phone: data.phone.trim() },
          };
        }
      } catch {
        // Fall through to FAQ/policy checks without breaking /contact
      }
    }

    if (combined.length < 6) return null;

    // 2. Return / exchange question
    if (RETURN_RE.test(combined)) {
      const { data: st } = await sb
        .from("store_settings")
        .select("return_window_days")
        .eq("id", true)
        .maybeSingle();
      const days = Number(st?.return_window_days ?? 14);
      return {
        kind: "returns",
        titleFr: `Échange & retour simplifiés sous ${days} jours`,
        titleAr: `إرجاع واستبدال بكل سهولة خلال ${days} يوماً`,
        bodyFr: `Vous disposez de ${days} jours après livraison pour demander un échange de taille/couleur ou un remboursement directement depuis « Mes commandes ».`,
        bodyAr: `لديك ${days} يوماً بعد الاستلام لطلب استبدال المقاس أو اللون أو استرجاع المبلغ مباشرة من «طلباتي».`,
        ctaLabelFr: "Demander un échange / retour",
        ctaLabelAr: "طلب استبدال أو إرجاع",
        ctaTo: "/my-orders",
      };
    }

    // 3. Delivery fee / ETA question
    if (DELIVERY_RE.test(combined)) {
      const detectedCity = detectTunisianGovernorateFromText(combined);
      const city = detectedCity?.governorate ?? "Tunis";
      const [{ data: quote }, { data: st }] = await Promise.all([
        sb.rpc("quote_delivery", { _city: city, _subtotal: 0 }),
        sb
          .from("store_settings")
          .select("delivery_fee, free_delivery_threshold")
          .eq("id", true)
          .maybeSingle(),
      ]);
      const qRow = (Array.isArray(quote) ? quote[0] : quote) as {
        fee?: number | null;
        free_threshold?: number | null;
        eta_min_days?: number | null;
        eta_max_days?: number | null;
      } | null;
      const fee = Number(qRow?.fee ?? st?.delivery_fee ?? 7);
      const threshold =
        qRow?.free_threshold != null
          ? Number(qRow.free_threshold)
          : st?.free_delivery_threshold != null
            ? Number(st.free_delivery_threshold)
            : null;
      const etaFr =
        qRow?.eta_min_days != null
          ? `${qRow.eta_min_days}${qRow.eta_max_days && qRow.eta_max_days !== qRow.eta_min_days ? `–${qRow.eta_max_days}` : ""} jours ouvrés`
          : "24–48h Grand Tunis · 48–72h Régions";
      const etaAr =
        qRow?.eta_min_days != null
          ? `${qRow.eta_min_days} إلى ${qRow.eta_max_days ?? qRow.eta_min_days} أيام عمل`
          : "24–48 ساعة تونس الكبرى · 48–72 ساعة باقي الولايات";
      const freeFr = threshold != null ? ` · Offerte dès ${threshold.toFixed(0)} DT d'achats` : "";
      const freeAr = threshold != null ? ` · مجاني ابتداءً من ${threshold.toFixed(0)} د.ت` : "";

      return {
        kind: "delivery",
        titleFr: detectedCity
          ? `Livraison vers ${city} : ${fee.toFixed(3)} DT`
          : `Livraison partout en Tunisie (24 gouvernorats)`,
        titleAr: detectedCity
          ? `التوصيل إلى ${city}: ${fee.toFixed(3)} د.ت`
          : `التوصيل لكامل تراب الجمهورية (24 ولاية)`,
        bodyFr: `Frais standards : ${fee.toFixed(3)} DT · Délai estimé : ${etaFr}${freeFr}.`,
        bodyAr: `تكلفة التوصيل: ${fee.toFixed(3)} د.ت · المدة التقديرية: ${etaAr}${freeAr}.`,
        ctaLabelFr: "Suivre une commande",
        ctaLabelAr: "تتبع طلبية",
        ctaTo: "/track-order",
      };
    }

    // 4. Payment / Click & Collect question
    if (PAYMENT_RE.test(combined)) {
      const [{ data: warehouses }, { data: providers }] = await Promise.all([
        sb
          .from("warehouses")
          .select("name_fr, city")
          .eq("is_active", true)
          .eq("allow_click_collect", true)
          .limit(4),
        sb.rpc("get_public_payment_methods"),
      ]);
      const pickupNoteFr =
        warehouses && warehouses.length > 0
          ? ` Retrait Click & Collect gratuit disponible (${warehouses.map((w) => `${w.name_fr} - ${w.city}`).join(", ")}).`
          : "";
      const pickupNoteAr =
        warehouses && warehouses.length > 0
          ? ` السحب المجاني من المتجر متاح أيضاً (${warehouses.map((w) => w.city).join("، ")}).`
          : "";
      const onlineNoteFr =
        providers && providers.length > 0
          ? ` Moyens en ligne configurés : ${providers.map((p) => p.display_name).join(", ")}.`
          : "";

      return {
        kind: "payment",
        titleFr: "Paiement à la livraison (COD) sans carte bancaire",
        titleAr: "الدفع نقداً عند الاستلام بدون بطاقة بنكية",
        bodyFr: `Vous réglez directement en espèces au livreur à la réception de votre colis.${onlineNoteFr}${pickupNoteFr}`,
        bodyAr: `يمكنك الدفع نقداً مباشرة لعامل التوصيل عند استلام الطرد.${pickupNoteAr}`,
      };
    }

    // Also handle bare order reference mentioned without phone -> nudge to add phone for live lookup
    if (
      candidateRef.length >= 5 &&
      digitsPhone.length < 8 &&
      normalizeMultilingualText(combined).length >= 6
    ) {
      return {
        kind: "order_status",
        titleFr: `Commande ${candidateRef} détectée`,
        titleAr: `تم رصد الطلب ${candidateRef}`,
        bodyFr:
          "Ajoutez le numéro de téléphone utilisé lors de la commande pour voir immédiatement son statut en direct ici.",
        bodyAr: "أضف رقم الهاتف المستعمل عند الطلب للاطلاع فوراً على حالة طلبيتك هنا.",
        ctaLabelFr: "Page Suivi commande",
        ctaLabelAr: "صفحة تتبع الطلب",
        ctaTo: "/track-order",
        ctaSearch: { ref: candidateRef },
      };
    }

    return null;
  });

const exchangeVariantsInputSchema = z.object({
  productIds: z.array(z.string().uuid()).min(1).max(10),
  excludeVariantIds: z.array(z.string().uuid()).max(20).default([]),
});

export type ExchangeVariantOption = {
  variantId: string;
  productId: string;
  productNameFr: string;
  productNameAr: string | null;
  sku: string;
  labelFr: string;
  labelAr: string;
  available: number;
};

/**
 * Fetches other in-stock variants of products being returned so the customer can pick
 * a 1-click exchange size/color before falling back to a refund.
 */
export const getExchangeVariantOptions = createServerFn({ method: "GET" })
  .inputValidator((input: z.input<typeof exchangeVariantsInputSchema>) =>
    exchangeVariantsInputSchema.parse(input),
  )
  .handler(async ({ data }): Promise<ExchangeVariantOption[]> => {
    const sb = publicClient();
    const excluded = new Set(data.excludeVariantIds);
    const { data: rows, error } = await sb
      .from("product_variants")
      .select(
        "id, product_id, sku, is_active, products(name_fr, name_ar), inventory(available), variant_attribute_values(category_attribute_options(value, label_fr, label_ar))",
      )
      .in("product_id", data.productIds)
      .eq("is_active", true)
      .limit(40);

    if (error || !rows) return [];

    const options: ExchangeVariantOption[] = [];
    for (const r of rows) {
      if (excluded.has(r.id)) continue;
      const inv = Array.isArray(r.inventory) ? r.inventory[0] : r.inventory;
      const available = Number(inv?.available ?? 0);
      if (available <= 0) continue;

      const prod = Array.isArray(r.products) ? r.products[0] : r.products;
      const vavs = (r.variant_attribute_values ?? []) as unknown as {
        category_attribute_options:
          | { value: string; label_fr: string | null; label_ar: string | null }
          | { value: string; label_fr: string | null; label_ar: string | null }[]
          | null;
      }[];

      const frParts: string[] = [];
      const arParts: string[] = [];
      for (const vav of vavs) {
        const opt = Array.isArray(vav.category_attribute_options)
          ? vav.category_attribute_options[0]
          : vav.category_attribute_options;
        if (!opt) continue;
        frParts.push(opt.label_fr || opt.value);
        arParts.push(opt.label_ar || opt.label_fr || opt.value);
      }

      options.push({
        variantId: r.id,
        productId: r.product_id,
        productNameFr: prod?.name_fr ?? r.sku,
        productNameAr: prod?.name_ar ?? null,
        sku: r.sku,
        labelFr: frParts.join(" · ") || r.sku,
        labelAr: arParts.join(" · ") || r.sku,
        available,
      });
    }

    return options.slice(0, 12);
  });
