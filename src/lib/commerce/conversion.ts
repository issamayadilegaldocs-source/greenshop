import { roundTnd } from "@/lib/erp/landed-cost";
import { getAppConfig } from "@/lib/config-center";

/** Defaults: 1 loyalty point per 1 TND of delivered order value. 100 points = 10.000 TND voucher. */
export const LOYALTY_POINTS_PER_TND = 1;
export const LOYALTY_REDEEM_STEP_POINTS = 100;
export const LOYALTY_REDEEM_VALUE_TND = 10;

export function computeEarnedPoints(deliveredTotalTnd: number): number {
  const rules = getAppConfig("loyalty.rules");
  const rate = Math.max(0, Number(rules.points_per_tnd) || LOYALTY_POINTS_PER_TND);
  return Math.max(0, Math.floor(Number(deliveredTotalTnd || 0) * rate));
}

export function computeRedeemValueTnd(points: number): number {
  const rules = getAppConfig("loyalty.rules");
  const step = Math.max(1, Number(rules.redeem_step_points) || LOYALTY_REDEEM_STEP_POINTS);
  const val = Math.max(0, Number(rules.redeem_value_tnd) || LOYALTY_REDEEM_VALUE_TND);
  const blocks = Math.floor(Math.max(0, points) / step);
  return roundTnd(blocks * val);
}

export function computeBundleSavings(
  comparePriceTnd: number,
  bundlePriceTnd: number,
): {
  savingsTnd: number;
  savingsPct: number;
} {
  const compare = Math.max(0, roundTnd(comparePriceTnd));
  const bundle = Math.max(0, roundTnd(bundlePriceTnd));
  const savingsTnd = roundTnd(Math.max(0, compare - bundle));
  const savingsPct = compare > 0 ? Math.round((savingsTnd / compare) * 100) : 0;
  return { savingsTnd, savingsPct };
}

export function buildWhatsappDirectUrl(input: {
  supportPhone: string;
  message?: string | undefined;
  locale: "fr" | "ar";
}): string {
  const digits = input.supportPhone.replace(/\D/g, "");
  const tnPhone = digits.startsWith("216") ? digits : `216${digits || "20000000"}`;
  const text =
    input.message?.trim() ||
    (input.locale === "ar"
      ? "مرحباً دار نورة، لدي استفسار حول منتجاتكم وطلباتي."
      : "Bonjour Maison Noura, j'ai une question concernant vos produits / ma commande.");
  return `https://wa.me/${tnPhone}?text=${encodeURIComponent(text)}`;
}

export function buildWhatsappExpressUrl(input: {
  supportPhone: string;
  productName: string;
  variantLabel?: string | null;
  qty: number;
  unitPriceTnd: number;
  productUrl: string;
  locale: "fr" | "ar";
}): string {
  const digits = input.supportPhone.replace(/\D/g, "");
  const tnPhone = digits.startsWith("216") ? digits : `216${digits || "20000000"}`;
  const total = roundTnd(input.unitPriceTnd * input.qty).toFixed(3);
  const variantPart = input.variantLabel ? ` (${input.variantLabel})` : "";
  const msg =
    input.locale === "ar"
      ? `مرحباً، أريد طلب المنتج التالي عبر الدفع عند الاستلام:\n• المنتج: ${input.productName}${variantPart}\n• الكمية: ${input.qty}\n• المجموع: ${total} د.ت\n• الرابط: ${input.productUrl}`
      : `Bonjour, je souhaite commander en paiement à la livraison :\n• Produit : ${input.productName}${variantPart}\n• Quantité : ${input.qty}\n• Total : ${total} DT\n• Lien : ${input.productUrl}`;
  return `https://wa.me/${tnPhone}?text=${encodeURIComponent(msg)}`;
}
