import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { slugifyBrand } from "@/lib/brand-slug";
import { parseMeasures } from "@/lib/fit";
import type { Review } from "@/lib/shop.functions";
import { ReviewFit } from "./ReviewFit";
import { useI18n } from "@/lib/i18n";

function Item({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group border-b border-[#e5e5e5]">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between text-sm font-bold [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden className="text-lg font-normal group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="pb-4 text-sm leading-relaxed text-[#444444]">{children}</div>
    </details>
  );
}

export function ProductAccordions({
  description,
  brand,
  specsRows,
  onSizeGuide,
  reviews,
  reviewCount,
  rating,
  measures,
}: {
  description: string | null | undefined;
  brand: string | null | undefined;
  specsRows: ReactNode;
  onSizeGuide: (() => void) | null;
  reviews: Review[];
  reviewCount: number;
  rating: number;
  measures: string | null;
}) {
  const { tr } = useI18n();
  return (
    <div className="border-t border-[#e5e5e5]">
      <Item title={tr("Détails et matière", "التفاصيل والخامة")} open>
        <p className="whitespace-pre-line">{description}</p>
        <dl className="mt-3 divide-y border-y text-sm">{specsRows}</dl>
        {brand && (
          <Link
            to="/brands/$slug"
            params={{ slug: slugifyBrand(brand) }}
            className="mt-3 inline-block text-xs font-semibold uppercase underline underline-offset-4"
          >
            {tr(`Voir toute la collection ${brand}`, `عرض كل تشكيلة ${brand}`)}
          </Link>
        )}
      </Item>
      {(onSizeGuide || measures) && (
        <Item title={tr("Taille et coupe", "المقاس والقصة")}>
          {measures && (
            <dl className="mb-2 divide-y border-y">
              {parseMeasures(measures).map((r) => (
                <div key={`${r.size}${r.text}`} className="flex gap-4 py-2">
                  <dt className="w-14 shrink-0 font-bold">{r.size}</dt>
                  <dd>{r.text}</dd>
                </div>
              ))}
            </dl>
          )}
          {onSizeGuide && (
            <button type="button" onClick={onSizeGuide} className="min-h-11 underline">
              {tr("Ouvrir le guide des tailles", "فتح دليل المقاسات")}
            </button>
          )}
        </Item>
      )}
      <Item title={tr(`Avis (${reviewCount})`, `التقييمات (${reviewCount})`)}>
        {reviewCount > 0 && <p>{tr(`Note moyenne : ${rating}/5`, `المعدل: ${rating}/5`)}</p>}
        <ul className="mt-2 space-y-3">
          {reviews.slice(0, 3).map((r) => (
            <li key={r.id}>
              <strong>{r.rating}/5</strong> {r.comment}
              <ReviewFit review={r} />
            </li>
          ))}
        </ul>
        <a href="#avis" className="inline-flex min-h-11 items-center underline">
          {tr("Voir les avis", "عرض التقييمات")}
        </a>
      </Item>
    </div>
  );
}
