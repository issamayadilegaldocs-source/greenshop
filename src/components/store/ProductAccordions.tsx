import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { slugifyBrand } from "@/lib/brand-slug";
import { parseMeasures } from "@/lib/fit";
import type { Review } from "@/lib/shop.functions";
import { ReviewFit } from "./ReviewFit";
import { useI18n } from "@/lib/i18n";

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
    <Tabs defaultValue="desc" className="border-t border-[#e5e5e5] pt-3">
      <TabsList className="grid w-full grid-cols-3">
        <TabsTrigger value="desc" className="text-xs font-semibold">
          {tr("Descriptif", "الوصف")}
        </TabsTrigger>
        <TabsTrigger value="specs" className="text-xs font-semibold">
          {tr("Fiche technique", "البطاقة التقنية")}
        </TabsTrigger>
        <TabsTrigger value="reviews" className="text-xs font-semibold">
          {tr(`Avis (${reviewCount})`, `التقييمات (${reviewCount})`)}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="desc" className="pt-3 text-sm leading-relaxed text-[#444444]">
        <p className="whitespace-pre-line">{description}</p>
        {brand && (
          <Link
            to="/brands/$slug"
            params={{ slug: slugifyBrand(brand) }}
            className="mt-3 inline-block text-xs font-semibold uppercase underline underline-offset-4"
          >
            {tr(`Voir toute la collection ${brand}`, `عرض كل تشكيلة ${brand}`)}
          </Link>
        )}
      </TabsContent>

      <TabsContent value="specs" className="pt-3 text-sm leading-relaxed text-[#444444]">
        <dl className="divide-y border-y text-sm">{specsRows}</dl>
        {(onSizeGuide || measures) && (
          <div className="mt-3 space-y-2">
            {measures && (
              <dl className="divide-y border-y">
                {parseMeasures(measures).map((r) => (
                  <div key={`${r.size}${r.text}`} className="flex gap-4 py-2">
                    <dt className="w-14 shrink-0 font-bold">{r.size}</dt>
                    <dd>{r.text}</dd>
                  </div>
                ))}
              </dl>
            )}
            {onSizeGuide && (
              <button type="button" onClick={onSizeGuide} className="min-h-11 text-xs underline">
                {tr("Ouvrir le guide des tailles", "فتح دليل المقاسات")}
              </button>
            )}
          </div>
        )}
      </TabsContent>

      <TabsContent value="reviews" className="pt-3 text-sm leading-relaxed text-[#444444]">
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
      </TabsContent>
    </Tabs>
  );
}
