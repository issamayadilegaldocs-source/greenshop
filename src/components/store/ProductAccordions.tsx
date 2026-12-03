import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { slugifyBrand } from "@/lib/brand-slug";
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
  reviewCount,
  rating,
}: {
  description: string | null | undefined;
  brand: string | null | undefined;
  specsRows: ReactNode;
  onSizeGuide: (() => void) | null;
  reviewCount: number;
  rating: number;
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
      {onSizeGuide && (
        <Item title={tr("Taille et coupe", "المقاس والقصة")}>
          <button type="button" onClick={onSizeGuide} className="min-h-11 underline">
            {tr("Ouvrir le guide des tailles", "فتح دليل المقاسات")}
          </button>
        </Item>
      )}
      <Item title={tr(`Avis (${reviewCount})`, `التقييمات (${reviewCount})`)}>
        {reviewCount > 0 && <p>{tr(`Note moyenne : ${rating}/5`, `المعدل: ${rating}/5`)}</p>}
        <a href="#avis" className="inline-flex min-h-11 items-center underline">
          {tr("Voir les avis", "عرض التقييمات")}
        </a>
      </Item>
    </div>
  );
}
