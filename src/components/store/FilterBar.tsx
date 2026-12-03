import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Facet, FacetOption } from "@/lib/shop.functions";
import { pickLocale, useI18n } from "@/lib/i18n";
import { isSizeAxis, readSizes, writeSizes } from "@/lib/size-memory";
import { cn } from "@/lib/utils";

const trigger = (on: boolean) =>
  cn(
    "inline-flex h-11 shrink-0 items-center gap-1.5 border px-4 text-xs font-semibold transition",
    on
      ? "border-black bg-black text-white"
      : "border-[#cccccc] bg-white text-black hover:border-black",
  );

const chip = (on: boolean) =>
  cn(
    "h-11 min-w-14 border px-3 text-sm font-semibold",
    on
      ? "border-black bg-black text-white"
      : "border-[#cccccc] bg-white text-black hover:border-black",
  );

function Drop({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger className={trigger(count > 0)}>
        {label}
        {count > 0 && ` (${count})`}
        <ChevronDown className="h-3.5 w-3.5" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[60vh] w-80 overflow-y-auto rounded-none p-3">
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** One button per filter, above the grid. The URL stays the source of truth (callbacks only). */
export function FilterBar({
  facets,
  filters,
  brands,
  selectedBrands,
  min,
  max,
  onFacet,
  onBrands,
  onPrice,
}: {
  facets: Facet[];
  filters: Record<string, string[]>;
  brands: { name: string; count: number }[];
  selectedBrands: string[];
  min: number | undefined;
  max: number | undefined;
  onFacet: (facetId: string, optionIds: string[]) => void;
  onBrands: (brands: string[]) => void;
  onPrice: (min: number | undefined, max: number | undefined) => void;
}) {
  const { tr, locale } = useI18n();
  const [mine, setMine] = useState<string[]>([]);
  const [remember, setRemember] = useState(true);
  useEffect(() => setMine(readSizes()), []);

  const label = (o: FacetOption) => (locale === "ar" && o.label_ar) || o.label_fr || o.value;
  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  function pickSize(facet: Facet, option: FacetOption) {
    const next = toggle(filters[facet.id] ?? [], option.id);
    if (remember) {
      const values = facet.options.filter((o) => next.includes(o.id)).map((o) => o.value);
      writeSizes(values);
      setMine(values);
    }
    onFacet(facet.id, next);
  }

  return (
    <>
      {facets.map((f) => {
        const selected = filters[f.id] ?? [];
        const size = isSizeAxis(f);
        const savedIds = size
          ? f.options.filter((o) => mine.includes(o.value)).map((o) => o.id)
          : [];
        return (
          <Drop key={f.id} label={pickLocale(f, "name", locale)} count={selected.length}>
            <div className="flex flex-wrap gap-2">
              {f.options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={selected.includes(o.id)}
                  onClick={() => (size ? pickSize(f, o) : onFacet(f.id, toggle(selected, o.id)))}
                  className={cn(
                    chip(selected.includes(o.id)),
                    "inline-flex items-center justify-center gap-2",
                  )}
                >
                  {o.color_hex && (
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-[#bbbbbb]"
                      style={{ backgroundColor: o.color_hex }}
                    />
                  )}
                  {label(o)}
                </button>
              ))}
            </div>
            {size && (
              <div className="mt-3 space-y-2 border-t pt-3 text-xs">
                {savedIds.length > 0 && savedIds.some((id) => !selected.includes(id)) && (
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => onFacet(f.id, savedIds)}
                  >
                    {tr("Appliquer mes tailles", "تطبيق مقاساتي")}
                  </button>
                )}
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 accent-black"
                  />
                  {tr("Mémoriser mes tailles", "تذكر مقاساتي")}
                </label>
              </div>
            )}
          </Drop>
        );
      })}
      {brands.length > 0 && (
        <Drop label={tr("Marque", "العلامة")} count={selectedBrands.length}>
          {brands.map(({ name: b, count }) => (
            <label key={b} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selectedBrands.includes(b)}
                onChange={() => onBrands(toggle(selectedBrands, b))}
                className="h-4 w-4 accent-black"
              />
              {b} <span className="text-xs text-[#666666]">({count})</span>
            </label>
          ))}
        </Drop>
      )}
      <Drop
        label={tr("Prix", "السعر")}
        count={Number(min !== undefined) + Number(max !== undefined)}
      >
        <form
          key={`${min}-${max}`}
          className="flex items-end gap-2 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const num = (k: string) => (f.get(k) ? Math.max(0, Number(f.get(k))) : undefined);
            onPrice(num("min"), num("max"));
          }}
        >
          {(["min", "max"] as const).map((k) => (
            <label key={k} className="flex-1">
              {k === "min" ? "Min (DT)" : "Max (DT)"}
              <input
                name={k}
                type="number"
                min={0}
                defaultValue={k === "min" ? min : max}
                className="mt-1 h-11 w-full border border-[#cccccc] px-2 text-sm"
              />
            </label>
          ))}
          <button type="submit" className="h-11 bg-black px-4 font-semibold text-white">
            OK
          </button>
        </form>
      </Drop>
    </>
  );
}
