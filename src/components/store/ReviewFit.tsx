import { FIT_LABELS } from "@/lib/fit";
import type { Review } from "@/lib/shop.functions";
import { useI18n } from "@/lib/i18n";

/** "Taille achetée : 38 · Taille normalement", shown only for what the review actually has. */
export function ReviewFit({ review }: { review: Review }) {
  const { tr } = useI18n();
  const parts = [
    review.size_label &&
      tr(`Taille achetée : ${review.size_label}`, `المقاس: ${review.size_label}`),
    review.fit != null && tr(FIT_LABELS[review.fit][0], FIT_LABELS[review.fit][1]),
  ].filter(Boolean);
  if (!parts.length) return null;
  return <p className="mt-1 text-xs text-[#666666]">{parts.join(" · ")}</p>;
}
