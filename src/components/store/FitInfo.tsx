import { readFit } from "@/lib/fit";
import type { Spec } from "@/lib/shop.functions";
import { pickLocale, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function FitInfo({ specs }: { specs: Spec[] }) {
  const { tr, locale } = useI18n();
  const { cut, model } = readFit(specs);
  if (!cut && !model) return null;
  const value = (s: Spec) => (locale === "ar" && s.value_ar) || s.value_fr;
  return (
    <div className="flex flex-col gap-2 bg-[#f8f8f8] p-3.5 text-[13px]">
      {cut && (
        <>
          <strong>
            {pickLocale(cut.spec, "name", locale)} : {value(cut.spec)}
          </strong>
          <span aria-hidden className="grid grid-cols-5 gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className={cn("h-1", i === cut.level ? "bg-black" : "bg-[#dddddd]")} />
            ))}
          </span>
          <span className="flex justify-between text-xs text-[#666666]">
            <span>{tr("Petit", "صغير")}</span>
            <span>{tr("Grand", "كبير")}</span>
          </span>
        </>
      )}
      {model && (
        <span className="text-[#444444]">
          {pickLocale(model, "name", locale)} : {value(model)}
        </span>
      )}
    </div>
  );
}
